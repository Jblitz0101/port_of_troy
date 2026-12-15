import express from 'express';
import { randomUUID } from 'node:crypto';
import { getUser } from './auth.js';

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

async function expireUnpaid(db) {
  await db.query(`
    UPDATE bookings b
    SET status = 'expired'
    WHERE b.status = 'pending'
      AND b.created_at < now() - interval '30 minutes'
      AND NOT EXISTS (
        SELECT 1 FROM payments p
        WHERE p.booking_id = b.id AND p.status = 'paid'
      )
  `);
}

export default function createBookingsRouter(pool) {
  const router = express.Router();

  router.use(express.json({ limit: '16kb' }));

  router.get('/accommodations', async (req, res, next) => {
    try {
      const result = await pool.query(`
        SELECT
          a.id,
          a.name,
          a.unit_number,
          a.max_guests,
          a.base_price_per_night,
          p.id AS park_id,
          p.name AS park_name,
          t.name AS type_name,
          t.luxury_level_id,
          l.name AS luxury_name,
          l.sort_order AS luxury_order
        FROM accommodations a
        JOIN parks p ON p.id = a.park_id
        JOIN accommodation_types t ON t.id = a.accommodation_type_id
        JOIN luxury_levels l ON l.id = t.luxury_level_id
        WHERE a.is_active = TRUE
          AND p.is_active = TRUE
        ORDER BY p.name, a.name, a.unit_number
      `);

      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  });

  router.get('/services', async (req, res, next) => {
    try {
      const result = await pool.query(`
        SELECT
          s.id,
          s.park_id,
          s.category,
          s.name,
          s.description,
          s.contact_phone,
          p.name AS park_name
        FROM park_services s
        JOIN parks p ON p.id = s.park_id
        WHERE s.is_active = TRUE
          AND p.is_active = TRUE
        ORDER BY p.name, s.name
      `);

      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  });

  router.get('/unavailable', async (req, res, next) => {
    try {
      const { arrival, departure } = req.query;

      if (!validDate(arrival) || !validDate(departure) || departure <= arrival) {
        return res.json([]);
      }

      await expireUnpaid(pool);

      const result = await pool.query(
        `
        SELECT DISTINCT accommodation_id
        FROM bookings
        WHERE status IN ('pending', 'confirmed', 'checked_in')
          AND daterange(arrival_date, departure_date, '[)')
              && daterange($1::date, $2::date, '[)')
        `,
        [arrival, departure]
      );

      res.json(result.rows.map((r) => String(r.accommodation_id)));
    } catch (error) {
      next(error);
    }
  });

  router.get('/blocked', async (req, res, next) => {
    try {
      const id = String(req.query.accommodation ?? '');

      if (!/^[1-9]\d{0,18}$/.test(id)) {
        return res.json([]);
      }

      await expireUnpaid(pool);

      const result = await pool.query(
        `
        SELECT
          arrival_date::text AS arrival,
          departure_date::text AS departure
        FROM bookings
        WHERE accommodation_id = $1
          AND status IN ('pending', 'confirmed', 'checked_in')
          AND departure_date >= CURRENT_DATE
        `,
        [id]
      );

      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    let client;
    let inTransaction = false;

    try {
      const body = req.body ?? {};
      const user = await getUser(pool, req);

      const accommodationId = String(body.accommodation_id ?? '');

      if (!/^[1-9]\d{0,18}$/.test(accommodationId)) {
        throw fail(400, 'Selecteer een geldige accommodatie.');
      }

      const firstName = String(body.contact_first_name ?? '').trim();
      const lastName = String(body.contact_last_name ?? '').trim();
      const email = String(body.contact_email ?? '').trim();
      const phone = String(body.contact_phone ?? '').trim();

      if (!firstName || firstName.length > 100) {
        throw fail(400, 'Vul een geldige voornaam in.');
      }

      if (!lastName || lastName.length > 100) {
        throw fail(400, 'Vul een geldige achternaam in.');
      }

      if (
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ) {
        throw fail(400, 'Vul een geldig e-mailadres in.');
      }

      if (phone.length > 30) {
        throw fail(400, 'Het telefoonnummer is te lang.');
      }

      const arrival = body.arrival_date;
      const departure = body.departure_date;

      if (!validDate(arrival) || !validDate(departure)) {
        throw fail(400, 'Vul geldige aankomst- en vertrekdatums in.');
      }

      const nights =
        (Date.parse(departure) - Date.parse(arrival)) / 86400000;

      if (nights < 1 || nights > 365) {
        throw fail(400, 'Kies een verblijf van 1 tot 365 nachten.');
      }

      const adults = body.adults;
      const children = body.children ?? 0;
      const infants = body.infants ?? 0;

      for (const [name, value, minimum] of [
        ['volwassenen', adults, 1],
        ['kinderen', children, 0],
        ['baby’s', infants, 0],
      ]) {
        if (!Number.isInteger(value) || value < minimum || value > 100) {
          throw fail(400, `Ongeldig aantal ${name}.`);
        }
      }

      const pets = body.pets ?? 0;

      if (!Number.isInteger(pets) || pets < 0 || pets > 4) {
        throw fail(400, 'Kies 0 tot 4 huisdieren.');
      }

      const needsCareTeam = body.needs_care_team === true;
      const accessibilityNotes = String(
        body.accessibility_notes ?? ''
      ).trim();

      if (accessibilityNotes.length > 1000) {
        throw fail(400, 'De toelichting is te lang (maximaal 1000 tekens).');
      }

      const paymentPlan = body.payment_plan === 'deposit' ? 'deposit' : 'full';

      const requestedExtras = Array.isArray(body.extras) ? body.extras : [];

      if (requestedExtras.length > 20) {
        throw fail(400, 'Te veel extra’s gekozen.');
      }

      const extraQuantities = new Map();

      for (const item of requestedExtras) {
        const extraId = String(item?.extra_id ?? '');
        const quantity = item?.quantity;

        if (
          !/^[1-9]\d{0,18}$/.test(extraId) ||
          !Number.isInteger(quantity) ||
          quantity < 1 ||
          quantity > 20
        ) {
          throw fail(400, 'Ongeldige extra gekozen.');
        }

        extraQuantities.set(
          extraId,
          (extraQuantities.get(extraId) || 0) + quantity
        );
      }

      client = await pool.connect();

      await client.query('BEGIN');
      inTransaction = true;

      await expireUnpaid(client);

      const dateCheck = await client.query(
        'SELECT $1::date >= CURRENT_DATE AS valid',
        [arrival]
      );

      if (!dateCheck.rows[0].valid) {
        throw fail(400, 'De aankomst mag niet in het verleden liggen.');
      }

      const accommodationResult = await client.query(
        `
          SELECT a.*
          FROM accommodations a
          JOIN parks p ON p.id = a.park_id
          WHERE a.id = $1
            AND a.is_active = TRUE
            AND p.is_active = TRUE
          FOR UPDATE OF a
        `,
        [accommodationId]
      );

      const accommodation = accommodationResult.rows[0];

      if (!accommodation) {
        throw fail(404, 'Deze accommodatie is niet beschikbaar.');
      }

      if (adults + children + infants > accommodation.max_guests) {
        throw fail(
          400,
          `Deze accommodatie is voor maximaal ${accommodation.max_guests} personen.`
        );
      }

      const conflict = await client.query(
        `
          SELECT id
          FROM bookings
          WHERE accommodation_id = $1
            AND status IN ('pending', 'confirmed', 'checked_in')
            AND daterange(arrival_date, departure_date, '[)')
                && daterange($2::date, $3::date, '[)')
          LIMIT 1
        `,
        [accommodationId, arrival, departure]
      );

      if (conflict.rowCount > 0) {
        throw fail(
          409,
          'Deze accommodatie is al gereserveerd voor deze datums.'
        );
      }

      const priceResult = await client.query(
        `
          SELECT SUM(
            COALESCE(s.price_per_night, a.base_price_per_night)
          )::numeric(12,2) AS accommodation_total
          FROM accommodations a
          CROSS JOIN generate_series(
            0,
            ($3::date - $2::date) - 1
          ) AS nights(offset_days)
          LEFT JOIN seasonal_prices s
            ON s.park_id = a.park_id
            AND s.accommodation_type_id = a.accommodation_type_id
            AND ($2::date + nights.offset_days) >= s.start_date
            AND ($2::date + nights.offset_days) < s.end_date
          WHERE a.id = $1
        `,
        [accommodationId, arrival, departure]
      );

      let extrasCents = 0;
      const extraRows = [];

      if (extraQuantities.size > 0) {
        const found = await client.query(
          `
            SELECT id, name, unit_price
            FROM extras
            WHERE park_id = $1
              AND is_active = TRUE
              AND id = ANY($2::bigint[])
          `,
          [accommodation.park_id, [...extraQuantities.keys()]]
        );

        if (found.rowCount !== extraQuantities.size) {
          throw fail(400, 'Een gekozen extra is niet beschikbaar bij dit park.');
        }

        for (const row of found.rows) {
          const quantity = extraQuantities.get(String(row.id));
          extrasCents += Math.round(Number(row.unit_price) * 100) * quantity;
          extraRows.push({
            id: row.id,
            name: row.name,
            unit_price: row.unit_price,
            quantity,
          });
        }
      }

      const accommodationCents = Math.round(
        Number(priceResult.rows[0].accommodation_total) * 100
      );

      const extrasTotal = (extrasCents / 100).toFixed(2);

      const depositAmount =
        paymentPlan === 'deposit'
          ? (Math.round((accommodationCents + extrasCents) * 0.3) / 100).toFixed(2)
          : '0.00';

      const reference = `POT-${randomUUID()}`;

      const inserted = await client.query(
        `
          INSERT INTO bookings (
            booking_reference,
            accommodation_id,
            contact_first_name,
            contact_last_name,
            contact_email,
            contact_phone,
            arrival_date,
            departure_date,
            adults,
            children,
            infants,
            pets,
            accessibility_notes,
            needs_care_team,
            customer_id,
            status,
            payment_plan,
            accommodation_total,
            extras_total,
            deposit_amount
          )
          VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
            $13, $14, $15, $16,
            'pending', $17, $12, $18, $19
          )
          RETURNING
            id,
            booking_reference,
            status,
            arrival_date::text,
            departure_date::text,
            accommodation_total,
            extras_total,
            total_amount,
            deposit_amount,
            payment_plan,
            currency
        `,
        [
          reference,
          accommodationId,
          firstName,
          lastName,
          email,
          phone || null,
          arrival,
          departure,
          adults,
          children,
          infants,
          priceResult.rows[0].accommodation_total,
          pets,
          accessibilityNotes || null,
          needsCareTeam,
          user?.id ?? null,
          paymentPlan,
          extrasTotal,
          depositAmount,
        ]
      );

      const { id: bookingId, ...publicBooking } = inserted.rows[0];

      for (const extra of extraRows) {
        await client.query(
          `
            INSERT INTO booking_extras (
              booking_id, extra_id, name_snapshot, quantity, unit_price
            )
            VALUES ($1, $2, $3, $4, $5)
          `,
          [bookingId, extra.id, extra.name, extra.quantity, extra.unit_price]
        );
      }

      await client.query('COMMIT');
      inTransaction = false;

      res.status(201).json(publicBooking);
    } catch (error) {
      if (client && inTransaction) {
        await client.query('ROLLBACK').catch(() => {});
      }

      if (error.code === '23P01') {
        return res.status(409).json({
          message:
            'Deze accommodatie is net gereserveerd. ' +
            'Kies andere datums of een andere accommodatie.',
        });
      }

      if (error.status) {
        return res.status(error.status).json({
          message: error.message,
        });
      }

      next(error);
    } finally {
      client?.release();
    }
  });

  return router;
}