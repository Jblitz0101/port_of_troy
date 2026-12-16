import express from 'express';
import { randomUUID } from 'node:crypto';
import { getUser } from './auth.js';

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

export default function createPaymentsRouter(pool) {
  const router = express.Router();

  router.use(express.json({ limit: '8kb' }));

  router.get('/extras', async (req, res, next) => {
    try {
      const park = String(req.query.park ?? '');

      if (!/^[1-9]\d{0,18}$/.test(park)) return res.json([]);

      const result = await pool.query(
        `
        SELECT id, name, unit_price
        FROM extras
        WHERE park_id = $1 AND is_active = TRUE
        ORDER BY name
        `,
        [park]
      );

      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  });

  router.post('/pay', async (req, res, next) => {
    let client;
    let inTransaction = false;

    try {
      const reference = String(req.body?.reference ?? '').trim();
      const email = String(req.body?.email ?? '').trim().toLowerCase();

      if (!/^POT-[0-9a-f-]{36}$/i.test(reference)) {
        throw fail(400, 'Ongeldig boekingsnummer.');
      }

      const user = await getUser(pool, req);

      client = await pool.connect();
      await client.query('BEGIN');
      inTransaction = true;

      const found = await client.query(
        `
        SELECT
          id, status, payment_plan, total_amount, deposit_amount,
          customer_id, LOWER(contact_email) AS email
        FROM bookings
        WHERE booking_reference = $1
        FOR UPDATE
        `,
        [reference]
      );

      const booking = found.rows[0];

      const allowed =
        booking &&
        ((user && String(booking.customer_id) === String(user.id)) ||
          (email && email === booking.email));

      if (!allowed) throw fail(404, 'Boeking niet gevonden.');

      if (!['pending', 'confirmed'].includes(booking.status)) {
        throw fail(409, 'Deze boeking kan niet meer worden betaald.');
      }

      const paid = await client.query(
        `
        SELECT COALESCE(SUM(amount), 0) AS paid
        FROM payments
        WHERE booking_id = $1
          AND status = 'paid'
          AND payment_kind <> 'refund'
        `,
        [booking.id]
      );

      const paidCents = Math.round(Number(paid.rows[0].paid) * 100);
      const totalCents = Math.round(Number(booking.total_amount) * 100);
      const remaining = totalCents - paidCents;

      if (remaining <= 0) {
        throw fail(409, 'Deze boeking is al volledig betaald.');
      }

      let kind;
      let amountCents;

      if (paidCents === 0 && booking.payment_plan === 'deposit') {
        kind = 'deposit';
        amountCents = Math.round(Number(booking.deposit_amount) * 100);
      } else if (paidCents === 0) {
        kind = 'full';
        amountCents = totalCents;
      } else {
        kind = 'balance';
        amountCents = remaining;
      }

      if (amountCents <= 0) throw fail(409, 'Er is geen bedrag om te betalen.');

      await client.query(
        `
        INSERT INTO payments (
          booking_id, provider, provider_reference,
          payment_kind, amount, status, paid_at
        )
        VALUES ($1, 'simulated', $2, $3, $4, 'paid', now())
        `,
        [booking.id, `SIM-${randomUUID()}`, kind, (amountCents / 100).toFixed(2)]
      );

      await client.query(
        `UPDATE bookings SET status = 'confirmed' WHERE id = $1 AND status = 'pending'`,
        [booking.id]
      );

      await client.query('COMMIT');
      inTransaction = false;

      res.json({
        kind,
        amount: (amountCents / 100).toFixed(2),
        paid_total: ((paidCents + amountCents) / 100).toFixed(2),
        remaining: ((remaining - amountCents) / 100).toFixed(2),
      });
    } catch (error) {
      if (client && inTransaction) {
        await client.query('ROLLBACK').catch(() => {});
      }

      if (error.status) {
        return res.status(error.status).json({ message: error.message });
      }

      next(error);
    } finally {
      client?.release();
    }
  });

  return router;
}