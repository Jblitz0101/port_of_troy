import express from 'express';
import { randomUUID } from 'node:crypto';
import { getUser } from './auth.js';

const BOOKABLE = {
  restaurant: { from: '12:00', to: '21:30', autoConfirm: true, needsNotes: false },
  butler: { from: '08:00', to: '22:00', autoConfirm: false, needsNotes: true },
};

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00Z`);

  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function slotsFor(category) {
  const rule = BOOKABLE[category];
  const [fromH, fromM] = rule.from.split(':').map(Number);
  const [toH, toM] = rule.to.split(':').map(Number);
  const out = [];

  for (let m = fromH * 60 + fromM; m <= toH * 60 + toM; m += 30) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }

  return out;
}

export default function createServiceBookingsRouter(pool) {
  const router = express.Router();

  router.use(express.json({ limit: '8kb' }));
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const wrap = (handler) => (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);

  router.get(
    '/slots',
    wrap(async (req, res) => {
      const serviceId = String(req.query.service ?? '');
      const date = String(req.query.date ?? '');

      if (!/^[1-9]\d{0,18}$/.test(serviceId) || !validDate(date)) return res.json([]);

      const found = await pool.query(
        `
        SELECT s.id, s.category, s.slot_capacity
        FROM park_services s
        JOIN parks p ON p.id = s.park_id
        WHERE s.id = $1 AND s.is_active = TRUE AND p.is_active = TRUE
        `,
        [serviceId]
      );

      const service = found.rows[0];

      if (!service || !BOOKABLE[service.category]) return res.json([]);

      const used = await pool.query(
        `
        SELECT TO_CHAR(requested_time, 'HH24:MI') AS time, SUM(party_size)::int AS seats
        FROM service_bookings
        WHERE service_id = $1
          AND requested_date = $2
          AND status IN ('pending', 'confirmed')
        GROUP BY requested_time
        `,
        [serviceId, date]
      );

      const seats = new Map(used.rows.map((row) => [row.time, row.seats]));

      res.json(
        slotsFor(service.category).map((time) => ({
          time,
          remaining:
            service.category === 'restaurant'
              ? Math.max(0, service.slot_capacity - (seats.get(time) || 0))
              : null,
        }))
      );
    })
  );

  router.post(
    '/',
    wrap(async (req, res) => {
      const body = req.body ?? {};
      const user = await getUser(pool, req);

      const serviceId = String(body.service_id ?? '');
      const date = body.requested_date;
      const time = String(body.requested_time ?? '');
      const party = body.party_size;
      const name = String(body.contact_name ?? '').trim();
      const email = String(body.contact_email ?? '').trim();
      const phone = String(body.contact_phone ?? '').trim();
      const notes = String(body.notes ?? '').trim();

      if (!/^[1-9]\d{0,18}$/.test(serviceId)) throw fail(400, 'Kies een geldige service.');
      if (!validDate(date)) throw fail(400, 'Kies een geldige datum.');
      if (!Number.isInteger(party) || party < 1 || party > 12) {
        throw fail(400, 'Kies 1 tot 12 personen.');
      }
      if (!name || name.length > 150) throw fail(400, 'Vul een geldige naam in.');
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw fail(400, 'Vul een geldig e-mailadres in.');
      }
      if (phone.length > 30) throw fail(400, 'Het telefoonnummer is te lang.');
      if (notes.length > 1000) throw fail(400, 'De opmerking is te lang (maximaal 1000 tekens).');

      const client = await pool.connect();
      let inTransaction = false;

      try {
        await client.query('BEGIN');
        inTransaction = true;

        const found = await client.query(
          `
          SELECT s.id, s.name, s.category, s.slot_capacity, p.name AS park_name
          FROM park_services s
          JOIN parks p ON p.id = s.park_id
          WHERE s.id = $1 AND s.is_active = TRUE AND p.is_active = TRUE
          FOR UPDATE OF s
          `,
          [serviceId]
        );

        const service = found.rows[0];

        if (!service) throw fail(404, 'Deze service is niet beschikbaar.');

        const rule = BOOKABLE[service.category];

        if (!rule) throw fail(400, 'Deze service kan niet online worden gereserveerd.');

        if (!slotsFor(service.category).includes(time)) {
          throw fail(400, `Kies een tijd tussen ${rule.from} en ${rule.to}.`);
        }

        if (rule.needsNotes && notes.length < 5) {
          throw fail(400, 'Beschrijf kort waar je butler je mee kan helpen.');
        }

        const dateCheck = await client.query(
          `SELECT ($1::date >= CURRENT_DATE AND $1::date <= CURRENT_DATE + 365) AS valid`,
          [date]
        );

        if (!dateCheck.rows[0].valid) {
          throw fail(400, 'Kies een datum tussen vandaag en een jaar vooruit.');
        }

        if (service.category === 'restaurant') {
          const used = await client.query(
            `
            SELECT COALESCE(SUM(party_size), 0)::int AS seats
            FROM service_bookings
            WHERE service_id = $1
              AND requested_date = $2
              AND requested_time = $3::time
              AND status IN ('pending', 'confirmed')
            `,
            [serviceId, date, time]
          );

          if (used.rows[0].seats + party > service.slot_capacity) {
            throw fail(409, 'Dit tijdslot is vol. Kies een andere tijd.');
          }
        }

        const status = rule.autoConfirm ? 'confirmed' : 'pending';

        const inserted = await client.query(
          `
          INSERT INTO service_bookings (
            service_reference, service_id, customer_id, contact_name,
            contact_email, contact_phone, requested_date, requested_time,
            party_size, notes, status
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8::time, $9, $10, $11)
          RETURNING
            service_reference,
            status,
            requested_date::text AS requested_date,
            TO_CHAR(requested_time, 'HH24:MI') AS requested_time,
            party_size
          `,
          [
            `SB-${randomUUID()}`,
            serviceId,
            user?.id ?? null,
            name,
            email,
            phone || null,
            date,
            time,
            party,
            notes || null,
            status,
          ]
        );

        await client.query('COMMIT');
        inTransaction = false;

        res.status(201).json({
          ...inserted.rows[0],
          service_name: service.name,
          park_name: service.park_name,
          category: service.category,
        });
      } catch (error) {
        if (inTransaction) await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    })
  );

  router.get(
    '/mine',
    wrap(async (req, res) => {
      const user = await getUser(pool, req);

      if (!user) throw fail(401, 'Log in om je servicereserveringen te zien.');

      const result = await pool.query(
        `
        SELECT
          sb.service_reference,
          sb.status,
          sb.requested_date::text AS requested_date,
          TO_CHAR(sb.requested_time, 'HH24:MI') AS requested_time,
          sb.party_size,
          sb.notes,
          s.name AS service_name,
          s.category,
          p.name AS park_name
        FROM service_bookings sb
        JOIN park_services s ON s.id = sb.service_id
        JOIN parks p ON p.id = s.park_id
        WHERE sb.customer_id = $1
        ORDER BY sb.requested_date DESC, sb.requested_time DESC
        `,
        [user.id]
      );

      res.json(result.rows);
    })
  );

  router.post(
    '/:reference/cancel',
    wrap(async (req, res) => {
      const user = await getUser(pool, req);

      if (!user) throw fail(401, 'Log in om te annuleren.');

      const reference = String(req.params.reference);

      if (!/^SB-[0-9a-f-]{36}$/i.test(reference)) throw fail(400, 'Ongeldig nummer.');

      const found = await pool.query(
        `
        SELECT id, status, (requested_date >= CURRENT_DATE) AS upcoming
        FROM service_bookings
        WHERE service_reference = $1 AND customer_id = $2
        `,
        [reference, user.id]
      );

      const row = found.rows[0];

      if (!row) throw fail(404, 'Reservering niet gevonden.');

      if (!['pending', 'confirmed'].includes(row.status) || !row.upcoming) {
        throw fail(409, 'Deze reservering kan niet meer worden geannuleerd.');
      }

      await pool.query(`UPDATE service_bookings SET status = 'cancelled' WHERE id = $1`, [row.id]);

      res.json({ status: 'cancelled' });
    })
  );

  router.use((error, req, res, next) => {
    if (!error.status) console.error('Service-API:', error.message);

    res.status(error.status || 500).json({
      message: error.status ? error.message : 'Er is een onverwachte fout opgetreden.',
    });
  });

  return router;
}