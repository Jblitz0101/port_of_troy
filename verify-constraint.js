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
      SELECT conname, contype
      FROM pg_constraint
      WHERE conrelid = 'bookings'::regclass AND contype = 'x';
    `);
    console.log("EXCLUDE constraints:", res.rows);

    const existingBookings = await pool.query(`
      SELECT id, accommodation_id, arrival_date, departure_date, status FROM bookings WHERE accommodation_id = 5 ORDER BY arrival_date;
    `);
    console.log("\nExisting bookings for unit 5:", existingBookings.rows);
  } catch (err) {
    console.error("Error:", err.message);
  } finally {
    await pool.end();
  }
}

run();