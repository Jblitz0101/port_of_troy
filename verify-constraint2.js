import { Pool } from 'pg';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve('./server/.env') });

const pool = new Pool({
  host: process.env.PGHOST,
  port: process.env.PGPORT,
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
});

async function run() {
  try {
    const res = await pool.query(`
      SELECT conname, pg_get_constraintdef(oid) as definition
      FROM pg_constraint
      WHERE conrelid = 'bookings'::regclass AND contype = 'x';
    `);
    console.log("EXCLUDE constraints details:", res.rows);

    const allBookings = await pool.query(`
      SELECT id, accommodation_id, arrival_date::text, departure_date::text, status, booking_reference FROM bookings ORDER BY arrival_date DESC LIMIT 10;
    `);
    console.log("\nLatest bookings:", allBookings.rows);

    const accs = await pool.query(`SELECT id, park_id, name, unit_number FROM accommodations ORDER BY id;`);
    console.log("\nAccommodations:", accs.rows);

  } catch (err) {
    console.error("Error:", err.message);
  } finally {
    await pool.end();
  }
}

run();