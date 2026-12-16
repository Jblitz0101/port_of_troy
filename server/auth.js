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
const CANCEL_FREE_DAYS = 14;
const CHECKIN_OPEN_DAYS = 7;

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
            (b.arrival_date - CURRENT_DATE) AS days_left,
            b.total_amount,
            b.payment_plan,
            b.deposit_amount,
            COALESCE((
                SELECT SUM(CASE WHEN pay.payment_kind = 'refund' THEN -pay.amount ELSE pay.amount END)
                FROM payments pay
                WHERE pay.booking_id = b.id AND pay.status = 'paid'
            ), 0) AS paid_amount,
            b.license_plate,
            TO_CHAR(b.expected_arrival_time, 'HH24:MI') AS expected_arrival_time,
            b.online_checkin_at,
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

  router.patch(
    '/profile',
    wrap(async (req, res) => {
      const user = await getUser(pool, req);
      if (!user) throw fail(401, 'Log in om je gegevens te wijzigen.');

      const name = String(req.body?.full_name ?? '').trim();
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.current_password ?? '');
      const key = `pw|${user.id}`;

      if (!name || name.length > 150) throw fail(400, 'Vul een geldige naam in.');

      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw fail(400, 'Vul een geldig e-mailadres in.');
      }

      if (tooManyAttempts(key)) {
        throw fail(429, 'Te veel pogingen. Probeer het over 15 minuten opnieuw.');
      }

      const row = (
        await pool.query('SELECT password_hash FROM customer_accounts WHERE id = $1', [user.id])
      ).rows[0];

      if (!(await verifyPassword(password, row.password_hash))) {
        noteAttempt(key);
        throw fail(401, 'Je huidige wachtwoord klopt niet.');
      }

      const clash = await pool.query(
        'SELECT 1 FROM customer_accounts WHERE LOWER(email) = $1 AND id <> $2',
        [email, user.id]
      );

      if (clash.rowCount) throw fail(409, 'Dit e-mailadres is al in gebruik.');

      const updated = await pool.query(
        `UPDATE customer_accounts SET full_name = $1, email = $2
         WHERE id = $3 RETURNING id, email, full_name`,
        [name, email, user.id]
      );

      res.json(updated.rows[0]);
    })
  );

  router.post(
    '/password',
    wrap(async (req, res) => {
      const user = await getUser(pool, req);
      if (!user) throw fail(401, 'Log in om je wachtwoord te wijzigen.');

      const current = String(req.body?.current_password ?? '');
      const next = String(req.body?.new_password ?? '');
      const key = `pw|${user.id}`;

      if (next.length < 10 || next.length > 200) {
        throw fail(400, 'Kies een nieuw wachtwoord van minimaal 10 tekens.');
      }

      if (tooManyAttempts(key)) {
        throw fail(429, 'Te veel pogingen. Probeer het over 15 minuten opnieuw.');
      }

      const row = (
        await pool.query('SELECT password_hash FROM customer_accounts WHERE id = $1', [user.id])
      ).rows[0];

      if (!(await verifyPassword(current, row.password_hash))) {
        noteAttempt(key);
        throw fail(401, 'Je huidige wachtwoord klopt niet.');
      }

      await pool.query('UPDATE customer_accounts SET password_hash = $1 WHERE id = $2', [
        await hashPassword(next),
        user.id,
      ]);

      await pool.query(
        'DELETE FROM customer_sessions WHERE customer_id = $1 AND token_hash <> $2',
        [user.id, sha256(readCookie(req, COOKIE))]
      );

      res.json({ ok: true });
    })
  );

  router.post(
    '/bookings/:reference/cancel',
    wrap(async (req, res) => {
      const user = await getUser(pool, req);
      if (!user) throw fail(401, 'Log in om te annuleren.');

      const reference = String(req.params.reference);

      if (!/^POT-[0-9a-f-]{36}$/i.test(reference)) {
        throw fail(400, 'Ongeldig boekingsnummer.');
      }

      const client = await pool.connect();
      let inTransaction = false;

      try {
        await client.query('BEGIN');
        inTransaction = true;

        const found = await client.query(
          `SELECT id, status, (arrival_date - CURRENT_DATE) AS days_left
           FROM bookings
           WHERE booking_reference = $1 AND customer_id = $2
           FOR UPDATE`,
          [reference, user.id]
        );

        const booking = found.rows[0];

        if (!booking) throw fail(404, 'Boeking niet gevonden.');

        if (!['pending', 'confirmed'].includes(booking.status)) {
          throw fail(409, 'Deze boeking kan niet meer worden geannuleerd.');
        }

        if (booking.days_left < 0) {
          throw fail(409, 'Het verblijf is al begonnen.');
        }

        const net = await client.query(
          `SELECT COALESCE(SUM(CASE WHEN payment_kind = 'refund' THEN -amount ELSE amount END), 0) AS net
           FROM payments WHERE booking_id = $1 AND status = 'paid'`,
          [booking.id]
        );

        const netCents = Math.round(Number(net.rows[0].net) * 100);
        const refundCents = booking.days_left >= CANCEL_FREE_DAYS ? Math.max(netCents, 0) : 0;

        if (refundCents > 0) {
          await client.query(
            `INSERT INTO payments (
               booking_id, provider, provider_reference,
               payment_kind, amount, status, paid_at
             )
             VALUES ($1, 'simulated', $2, 'refund', $3, 'paid', now())`,
            [booking.id, `SIM-REFUND-${randomBytes(8).toString('hex')}`, (refundCents / 100).toFixed(2)]
          );
        }

        await client.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [booking.id]);

        await client.query('COMMIT');
        inTransaction = false;

        res.json({ status: 'cancelled', refund: (refundCents / 100).toFixed(2) });
      } catch (error) {
        if (inTransaction) await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    })
  );

  router.post(
    '/bookings/:reference/checkin',
    wrap(async (req, res) => {
      const user = await getUser(pool, req);
      if (!user) throw fail(401, 'Log in om online in te checken.');

      const reference = String(req.params.reference);

      if (!/^POT-[0-9a-f-]{36}$/i.test(reference)) {
        throw fail(400, 'Ongeldig boekingsnummer.');
      }

      const plate = String(req.body?.license_plate ?? '')
        .toUpperCase()
        .replace(/\s+/g, '');
      const time = String(req.body?.arrival_time ?? '');

      if (!/^[A-Z0-9-]{2,10}$/.test(plate)) {
        throw fail(400, 'Vul een geldig kenteken in (2 tot 10 letters, cijfers of streepjes).');
      }

      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
        throw fail(400, 'Kies een geldige verwachte aankomsttijd.');
      }

      const found = await pool.query(
        `
        SELECT
          b.id,
          b.status,
          b.total_amount,
          (b.arrival_date - CURRENT_DATE) AS days_left,
          COALESCE((
            SELECT SUM(CASE WHEN p.payment_kind = 'refund' THEN -p.amount ELSE p.amount END)
            FROM payments p
            WHERE p.booking_id = b.id AND p.status = 'paid'
          ), 0) AS paid
        FROM bookings b
        WHERE b.booking_reference = $1 AND b.customer_id = $2
        `,
        [reference, user.id]
      );

      const booking = found.rows[0];

      if (!booking) throw fail(404, 'Boeking niet gevonden.');

      if (booking.status !== 'confirmed') {
        throw fail(409, 'Alleen bevestigde boekingen kunnen online inchecken.');
      }

      if (booking.days_left < 0) {
        throw fail(409, 'De aankomstdatum is al voorbij.');
      }

      if (booking.days_left > CHECKIN_OPEN_DAYS) {
        throw fail(409, `Online inchecken kan vanaf ${CHECKIN_OPEN_DAYS} dagen voor aankomst.`);
      }

      if (Math.round(Number(booking.paid) * 100) < Math.round(Number(booking.total_amount) * 100)) {
        throw fail(409, 'Betaal eerst het resterende bedrag om online in te checken.');
      }

      const updated = await pool.query(
        `
        UPDATE bookings
        SET license_plate = $1,
            expected_arrival_time = $2::time,
            online_checkin_at = now()
        WHERE id = $3
        RETURNING
          license_plate,
          TO_CHAR(expected_arrival_time, 'HH24:MI') AS expected_arrival_time,
          online_checkin_at
        `,
        [plate, time, booking.id]
      );

      res.json(updated.rows[0]);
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