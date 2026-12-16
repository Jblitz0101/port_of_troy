import express from 'express';
import pg from 'pg';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import createBookingsRouter from './bookings.js';
import {parkImagesDirectory,} from './server-management.js';
import createAdminRouter from './admin.js';
import createAuthRouter from './auth.js';
import createPaymentsRouter from './payments.js';
import createServiceBookingsRouter from './service-bookings.js';
// Load server/.env, regardless of where Node was started.
dotenv.config({
  path: fileURLToPath(new URL('./.env', import.meta.url)),
});

const { Pool } = pg;

const app = express();

app.disable('x-powered-by');

// Uses PGHOST, PGPORT, PGDATABASE, PGUSER and PGPASSWORD
// from server/.env.
const pool = new Pool({
  connectionTimeoutMillis: 5000,
});

pool.on('error', (error) => {
  console.error('Onverwachte databasefout:', error.message);
});

// ---------------------------------------------------------
// BACKEND CHECK
// ---------------------------------------------------------

app.get('/', (req, res) => {
  res.json({
    message: 'Port of Troy backend werkt.',
  });
});

// ---------------------------------------------------------
// DATABASE CONNECTION CHECK
// ---------------------------------------------------------

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');

    res.json({
      ok: true,
      message: 'Verbinding met PostgreSQL werkt.',
    });
  } catch (error) {
    console.error('Databaseverbinding mislukt:', error.message);

    res.status(503).json({
      ok: false,
      message: 'Geen verbinding met PostgreSQL. Bekijk de terminal.',
    });
  }
});

// ---------------------------------------------------------
// PUBLIC PARKS
// ---------------------------------------------------------

app.get('/api/parks', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        p.id,
        p.name,
        p.description,
        p.image_url,
        c.code AS country,
        r.name AS region,
        MIN(a.base_price_per_night) AS price,
        MAX(a.max_guests) AS capacity
      FROM parks p
      JOIN regions r
        ON r.id = p.region_id
      JOIN countries c
        ON c.id = r.country_id
      JOIN accommodations a
        ON a.park_id = p.id
        AND a.is_active = TRUE
      WHERE p.is_active = TRUE
      GROUP BY
        p.id,
        p.name,
        p.description,
        p.image_url,
        c.code,
        r.name
      ORDER BY p.name
    `);

    const tones = {
      NL: 'forest',
      DE: 'lake',
      BE: 'hills',
    };

    const parks = result.rows.map((row) => ({
      id: Number(row.id),
      name: row.name,
      description: row.description ?? '',
      image_url: row.image_url,
      country: row.country,
      region: row.region,
      price: Number(row.price),
      capacity: Number(row.capacity),
      tone: tones[row.country] ?? 'forest',
    }));

    res.json(parks);
  } catch (error) {
    console.error('Parken ophalen mislukt:', error.message);

    res.status(500).json({
      message: 'Parken konden niet worden opgehaald.',
    });
  }
});

// ---------------------------------------------------------
// PROTECTED ADMIN ROUTES
// Authentication and JSON parsing are handled in admin.js.
// ---------------------------------------------------------

app.use('/api/admin', createAdminRouter(pool));
app.use('/api/auth', createAuthRouter(pool));
app.use('/api/service-bookings', createServiceBookingsRouter(pool));
app.use('/api/bookings', createPaymentsRouter(pool));
app.use('/api/bookings', createBookingsRouter(pool));

// ---------------------------------------------------------
// UNKNOWN ROUTES
// ---------------------------------------------------------
app.use(
  '/api/uploads/parks',
  express.static(parkImagesDirectory, {
    dotfiles: 'deny',

    setHeaders(res) {
      res.setHeader(
        'X-Content-Type-Options',
        'nosniff'
      );
    },
  })
);

app.use((req, res) => {
  res.status(404).json({
    message: 'Deze API-route bestaat niet.',
  });
});

// ---------------------------------------------------------
// UNEXPECTED ERRORS
// ---------------------------------------------------------

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  console.error('Backendfout:', error.message);

  res.status(500).json({
    message: 'Er is een onverwachte serverfout opgetreden.',
  });
});

// ---------------------------------------------------------
// START SERVER — LOCAL DEVELOPMENT ONLY
// ---------------------------------------------------------

const port = Number(process.env.PORT) || 3001;

const server = app.listen(port, '127.0.0.1', () => {
  console.log(`Backend draait op http://127.0.0.1:${port}`);
  console.log(`Databasecheck: http://127.0.0.1:${port}/api/health`);
});

server.on('error', (error) => {
  console.error('Backend starten mislukt:', error.message);
  process.exit(1);
});

// ---------------------------------------------------------
// GRACEFUL SHUTDOWN
// ---------------------------------------------------------

let shuttingDown = false;

function shutdown() {
  if (shuttingDown) return;

  shuttingDown = true;

  console.log('\nBackend afsluiten...');

  const timeout = setTimeout(() => {
    console.error('Afsluiten duurde te lang. Proces wordt gestopt.');
    process.exit(1);
  }, 10000);

  timeout.unref();

  server.close(async () => {
    try {
      await pool.end();
      clearTimeout(timeout);
      process.exit(0);
    } catch (error) {
      console.error('Afsluiten mislukt:', error.message);
      process.exit(1);
    }
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);