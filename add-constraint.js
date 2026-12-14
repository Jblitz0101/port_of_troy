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
    await pool.query(`CREATE EXTENSION IF NOT EXISTS btree_gist;`);
    await pool.query(`ALTER TABLE bookings ADD CONSTRAINT exclude_overlapping_bookings EXCLUDE USING GIST (accommodation_id WITH =, daterange(arrival_date, departure_date, '[)') WITH &&) WHERE (status IN ('pending', 'confirmed', 'checked_in'));`);
    console.log("Added constraint successfully!");
  } catch (err) {
    console.error("Error:", err.message);
  } finally {
    await pool.end();
  }
}

run();