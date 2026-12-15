import express from 'express';
import {
  randomBytes,
  createHash,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

const SESSION_DAYS = 14;
const COOKIE = 'pot_session';

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [saltHex, keyHex] = String(stored).split(':');
  if (!saltHex || !keyHex) return false;

  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'), 64);

  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';

  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }

  return '';
}

function setSessionCookie(res, token, maxAgeSeconds) {
  const parts = [
    `${COOKIE}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
  ];

  if (process.env.NODE_ENV === 'production') parts.push('Secure');

  res.setHeader('Set-Cookie', parts.join('; '));
}

export async function getUser(pool, req) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;

  const result = await pool.query(
    `
    SELECT c.id, c.email, c.full_name
    FROM customer_sessions s
    JOIN customer_accounts c ON c.id = s.customer_id
    WHERE s.token_hash = $1
      AND s.expires_at > now()
    `,
    [sha256(token)]
  );

  return result.rows[0] || null;
}

async function startSession(pool, res, customerId) {
  const token = randomBytes(32).toString('hex');

  await pool.query(
    `
    INSERT INTO customer_sessions (token_hash, customer_id, expires_at)
    VALUES ($1, $2, now() + ($3 || ' days')::interval)
    `,
    [sha256(token), customerId, String(SESSION_DAYS)]
  );

  setSessionCookie(res, token, SESSION_DAYS * 86400);
}

const attempts = new Map();

function tooManyAttempts(key) {
  const now = Date.now();
  const recent = (attempts.get(key) || []).filter((t) => now - t < 15 * 60000);
  attempts.set(key, recent);
  return recent.length >= 8;
}

function noteAttempt(key) {
  attempts.set(key, [...(attempts.get(key) || []), Date.now()]);
}

export default function createAuthRouter(pool) {
  const router = express.Router();

  router.use(express.json({ limit: '8kb' }));
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const wrap = (handler) => (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);

  router.post(
    '/register',
    wrap(async (req, res) => {
      const body = req.body ?? {};
      const name = String(body.full_name ?? '').trim();
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');

      if (!name || name.length > 150) {
        throw fail(400, 'Vul een geldige naam in.');
      }

      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw fail(400, 'Vul een geldig e-mailadres in.');
      }

      if (password.length < 10 || password.length > 200) {
        throw fail(400, 'Kies een wachtwoord van minimaal 10 tekens.');
      }

      const exists = await pool.query(
        'SELECT 1 FROM customer_accounts WHERE LOWER(email) = $1',
        [email]
      );

      if (exists.rowCount) {
        throw fail(409, 'Er bestaat al een account met dit e-mailadres.');
      }

      const hash = await hashPassword(password);

      const created = await pool.query(
        `
        INSERT INTO customer_accounts (email, full_name, password_hash)
        VALUES ($1, $2, $3)
        RETURNING id, email, full_name
        `,
        [email, name, hash]
      );

      await startSession(pool, res, created.rows[0].id);

      res.status(201).json(created.rows[0]);
    })
  );

  router.post(
    '/login',
    wrap(async (req, res) => {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      const key = `${req.ip}|${email}`;

      if (tooManyAttempts(key)) {
        throw fail(429, 'Te veel pogingen. Probeer het over 15 minuten opnieuw.');
      }

      const result = await pool.query(
        `
        SELECT id, email, full_name, password_hash
        FROM customer_accounts
        WHERE LOWER(email) = $1
        `,
        [email]
      );

      const row = result.rows[0];
      const ok = row && (await verifyPassword(password, row.password_hash));

      if (!ok) {
        noteAttempt(key);
        throw fail(401, 'E-mailadres of wachtwoord klopt niet.');
      }

      attempts.delete(key);
      await startSession(pool, res, row.id);

      res.json({ id: row.id, email: row.email, full_name: row.full_name });
    })
  );

  router.post(
    '/logout',
    wrap(async (req, res) => {
      const token = readCookie(req, COOKIE);

      if (token) {
        await pool.query(
          'DELETE FROM customer_sessions WHERE token_hash = $1',
          [sha256(token)]
        );
      }

      setSessionCookie(res, '', 0);
      res.json({ ok: true });
    })
  );

  router.get(
    '/me',
    wrap(async (req, res) => {
      res.json(await getUser(pool, req));
    })
  );

  router.get(
    '/bookings',
    wrap(async (req, res) => {
      const user = await getUser(pool, req);

      if (!user) throw fail(401, 'Log in om je boekingen te zien.');

      const result = await pool.query(
        `
        SELECT
          b.booking_reference,
          b.status,
          b.arrival_date::text AS arrival_date,
          b.departure_date::text AS departure_date,
          b.total_amount,
          b.adults,
          b.children,
          b.infants,
          b.pets,
          a.name AS accommodation_name,
          p.name AS park_name
        FROM bookings b
        JOIN accommodations a ON a.id = b.accommodation_id
        JOIN parks p ON p.id = a.park_id
        WHERE b.customer_id = $1
        ORDER BY b.arrival_date DESC
        `,
        [user.id]
      );

      res.json(result.rows);
    })
  );

  router.use((error, req, res, next) => {
    if (!error.status) console.error('Auth API:', error.message);

    res.status(error.status || 500).json({
      message: error.status
        ? error.message
        : 'Er is een onverwachte fout opgetreden.',
    });
  });

  return router;
}