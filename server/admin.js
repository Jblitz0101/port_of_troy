import express from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import createManagementRouter from './server-management.js';

export default function createAdminRouter(pool) {
  const router = express.Router();

  router.use(express.json({ limit: '32kb' }));

  // Protect every admin endpoint.
  router.use((req, res, next) => {
    const expected = process.env.ADMIN_TOKEN;

    if (!expected || expected.length < 4) {
  return res.status(503).json({
    message:
      'Stel ADMIN_TOKEN in op een willekeurige sleutel van minimaal 4 tekens en herstart de backend.',
  });
}


    const supplied = req.get('authorization') || '';

    const hash = (value) =>
      createHash('sha256').update(value).digest();

    const valid = timingSafeEqual(
      hash(supplied),
      hash(`Bearer ${expected}`)
    );

    if (!valid) {
      return res.status(401).json({
        message: 'Ongeldige beheersleutel.',
      });
    }

    res.set('Cache-Control', 'no-store');

    next();
  });

  // Works with Express versions that don't automatically
  // forward rejected async handlers to error middleware.
  const asyncRoute = (handler) => (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };

  function badRequest(message, status = 400) {
    return Object.assign(new Error(message), { status });
  }

  function validateId(value) {
    const id = Number(value);

    if (!Number.isSafeInteger(id) || id < 1) {
      throw badRequest('Ongeldig ID.');
    }

    return id;
  }

  // -------------------------------------------------------
  // MONTHLY PARK STATISTICS
  // -------------------------------------------------------

  router.get(
    '/stats',
    router.use(createManagementRouter(pool)),
    asyncRoute(async (req, res) => {
      const month = String(req.query.month || '');

      if (
        !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
        month < '2000-01' ||
        month > '2100-12'
      ) {
        throw badRequest('Kies een geldige maand tussen 2000 en 2100.');
      }

      const result = await pool.query(
        `
        WITH period AS (
          SELECT
            $1::date AS first_day,
            ($1::date + INTERVAL '1 month')::date AS last_day
        ),
        inventory AS (
          SELECT
            park_id,
            COUNT(*)::int AS units
          FROM accommodations
          WHERE is_active = TRUE
          GROUP BY park_id
        ),
        occupied AS (
          SELECT
            a.park_id,
            SUM(
              LEAST(b.departure_date, d.last_day)
              - GREATEST(b.arrival_date, d.first_day)
            )::int AS nights
          FROM bookings b
          JOIN accommodations a
            ON a.id = b.accommodation_id
          CROSS JOIN period d
          WHERE a.is_active = TRUE
            AND b.status IN (
              'confirmed', 'checked_in', 'completed'
            )
            AND b.arrival_date < d.last_day
            AND b.departure_date > d.first_day
          GROUP BY a.park_id
        ),
        arrivals AS (
          SELECT
            a.park_id,
            COUNT(*)::int AS total
          FROM bookings b
          JOIN accommodations a
            ON a.id = b.accommodation_id
          CROSS JOIN period d
          WHERE b.status IN (
              'confirmed', 'checked_in', 'completed'
            )
            AND b.arrival_date >= d.first_day
            AND b.arrival_date < d.last_day
          GROUP BY a.park_id
        ),
        receipts AS (
          SELECT
            a.park_id,
            SUM(
              CASE
                WHEN pay.payment_kind = 'refund'
                  THEN -pay.amount
                ELSE pay.amount
              END
            ) AS total
          FROM payments pay
          JOIN bookings b
            ON b.id = pay.booking_id
          JOIN accommodations a
            ON a.id = b.accommodation_id
          CROSS JOIN period d
          WHERE pay.status = 'paid'
            AND pay.currency = 'EUR'
            AND pay.paid_at >= (
              d.first_day::timestamp
              AT TIME ZONE 'Europe/Amsterdam'
            )
            AND pay.paid_at < (
              d.last_day::timestamp
              AT TIME ZONE 'Europe/Amsterdam'
            )
          GROUP BY a.park_id
        )
        SELECT
          p.id,
          p.name,
          COALESCE(i.units, 0) AS units,
          COALESCE(o.nights, 0) AS occupied_nights,
          COALESCE(i.units, 0)
            * (d.last_day - d.first_day) AS available_nights,
          COALESCE(ar.total, 0) AS arrivals,
          COALESCE(r.total, 0) AS net_receipts
        FROM parks p
        CROSS JOIN period d
        LEFT JOIN inventory i ON i.park_id = p.id
        LEFT JOIN occupied o ON o.park_id = p.id
        LEFT JOIN arrivals ar ON ar.park_id = p.id
        LEFT JOIN receipts r ON r.park_id = p.id
        ORDER BY p.name
        `,
        [`${month}-01`]
      );

      res.json(
        result.rows.map((row) => ({
          ...row,
          net_receipts: Number(row.net_receipts),
          occupancy: Number(row.available_nights)
            ? Math.round(
                (100 * Number(row.occupied_nights)) /
                  Number(row.available_nights)
              )
            : 0,
        }))
      );
    })
  );

  // -------------------------------------------------------
  // BOOKINGS — SEARCH AND PAGINATION
  // -------------------------------------------------------

    router.get(
    '/bookings',
    asyncRoute(async (req, res) => {
      const search = String(req.query.q || '').trim().slice(0, 100);

      const page = Math.max(
        1,
        Math.min(100000, Number.parseInt(req.query.page, 10) || 1)
      );

      const result = await pool.query(
        `
        SELECT
          b.id,
          b.booking_reference,
          b.contact_first_name,
          b.contact_last_name,
          b.contact_email,
          TO_CHAR(b.arrival_date, 'YYYY-MM-DD') AS arrival_date,
          TO_CHAR(b.departure_date, 'YYYY-MM-DD') AS departure_date,
          b.status,
          b.total_amount,
          b.needs_care_team,
          b.accessibility_notes,
          b.license_plate,
          b.online_checkin_at,
          COALESCE((
            SELECT SUM(CASE WHEN pay.payment_kind = 'refund' THEN -pay.amount ELSE pay.amount END)
            FROM payments pay
            WHERE pay.booking_id = b.id AND pay.status = 'paid'
          ), 0) AS paid_amount,
          p.name AS park_name,
          a.unit_number
        FROM bookings b
        JOIN accommodations a
          ON a.id = b.accommodation_id
        JOIN parks p
          ON p.id = a.park_id
        WHERE
          STRPOS(LOWER(b.booking_reference), LOWER($1)) > 0
          OR STRPOS(LOWER(b.contact_email), LOWER($1)) > 0
          OR STRPOS(
            LOWER(b.contact_first_name || ' ' || b.contact_last_name),
            LOWER($1)
          ) > 0
        ORDER BY b.created_at DESC, b.id DESC
        LIMIT 26
        OFFSET $2
        `,
        [search, (page - 1) * 25]
      );

      res.json({
        items: result.rows.slice(0, 25),
        hasMore: result.rows.length > 25,
        page,
      });
    })
  );

  // -------------------------------------------------------
  // PARKS
  // -------------------------------------------------------

  router.get(
    '/parks',
    asyncRoute(async (req, res) => {
      const result = await pool.query(`
        SELECT id, name, description, image_url, is_active
        FROM parks
        ORDER BY name
      `);

      res.json(result.rows);
    })
  );

    router.put(
    '/parks/:id',
    asyncRoute(async (req, res) => {
      const id = validateId(req.params.id);

      const { name, description, image_url, is_active } = req.body ?? {};

      if (
        typeof name !== 'string' ||
        !name.trim() ||
        name.trim().length > 150
      ) {
        throw badRequest('De parknaam moet 1–150 tekens bevatten.');
      }

      if (typeof description !== 'string' || description.length > 10000) {
        throw badRequest('De beschrijving is ongeldig.');
      }

      if (typeof is_active !== 'boolean') {
        throw badRequest('De actief-status is ongeldig.');
      }

      const image = typeof image_url === 'string' ? image_url.trim() : '';

      if (image) {
        let url;

        try {
          url = new URL(image);
        } catch {
          throw badRequest('Voer een geldige HTTPS-afbeeldings-URL in.');
        }

        if (url.protocol !== 'https:' || url.username || url.password) {
          throw badRequest('Gebruik een HTTPS-URL zonder inloggegevens.');
        }
      }

      const result = await pool.query(
        `
        UPDATE parks
        SET
          name = $1,
          description = $2,
          image_url = $3,
          is_active = $4
        WHERE id = $5
        RETURNING id, name, description, image_url, is_active
        `,
        [name.trim(), description, image || null, is_active, id]
      );

      if (!result.rowCount) {
        throw badRequest('Park niet gevonden.', 404);
      }

      res.json(result.rows[0]);
    })
  );

  // -------------------------------------------------------
  // ACCOMMODATION PRICES
  // -------------------------------------------------------

  router.get(
    '/accommodations',
    asyncRoute(async (req, res) => {
      const result = await pool.query(`
        SELECT
          a.id,
          a.name,
          a.unit_number,
          a.base_price_per_night,
          a.is_active,
          p.name AS park_name
        FROM accommodations a
        JOIN parks p ON p.id = a.park_id
        ORDER BY p.name, a.unit_number
      `);

      res.json(result.rows);
    })
  );

  router.put(
    '/accommodations/:id',
    asyncRoute(async (req, res) => {
      const id = validateId(req.params.id);

      const price = String(req.body.base_price_per_night ?? '');

      if (!/^\d{1,8}(\.\d{1,2})?$/.test(price)) {
        throw badRequest(
          'Gebruik een prijs van 0 tot 99999999.99 met maximaal twee decimalen.'
        );
      }

      if (typeof req.body.is_active !== 'boolean') {
        throw badRequest('De actief-status is ongeldig.');
      }

      const result = await pool.query(
        `
        UPDATE accommodations
        SET
          base_price_per_night = $1,
          is_active = $2
        WHERE id = $3
        RETURNING id, base_price_per_night, is_active
        `,
        [price, req.body.is_active, id]
      );

      if (!result.rowCount) {
        throw badRequest('Accommodatie niet gevonden.', 404);
      }

      res.json(result.rows[0]);
    })
  );

    router.get(
    '/service-bookings',
    asyncRoute(async (req, res) => {
      const result = await pool.query(`
        SELECT
          sb.id,
          sb.service_reference,
          sb.status,
          sb.contact_name,
          sb.contact_email,
          sb.contact_phone,
          TO_CHAR(sb.requested_date, 'YYYY-MM-DD') AS requested_date,
          TO_CHAR(sb.requested_time, 'HH24:MI') AS requested_time,
          sb.party_size,
          sb.notes,
          s.name AS service_name,
          s.category,
          p.name AS park_name
        FROM service_bookings sb
        JOIN park_services s ON s.id = sb.service_id
        JOIN parks p ON p.id = s.park_id
        ORDER BY sb.requested_date DESC, sb.requested_time DESC
        LIMIT 200
      `);

      res.json(result.rows);
    })
  );

  router.put(
    '/service-bookings/:id',
    asyncRoute(async (req, res) => {
      const id = validateId(req.params.id);
      const status = String(req.body?.status ?? '');

      if (!['pending', 'confirmed', 'rejected', 'cancelled'].includes(status)) {
        throw badRequest('Ongeldige status.');
      }

      const result = await pool.query(
        'UPDATE service_bookings SET status = $1 WHERE id = $2 RETURNING id, status',
        [status, id]
      );

      if (!result.rowCount) throw badRequest('Reservering niet gevonden.', 404);

      res.json(result.rows[0]);
    })
  );

  router.use((error, req, res, next) => {
    console.error('Admin API:', error.message);

    res.status(error.status || 500).json({
      message: error.status
        ? error.message
        : 'Databasebewerking mislukt. Bekijk de backendterminal.',
    });
  });

  return router;
}