import { Pool } from "pg";
import { demoSpots } from "@/lib/demo-data";

declare global {
  // eslint-disable-next-line no-var
  var studySpotPool: Pool | undefined;
  var studySpotSchemaReady: Promise<void> | undefined;
}

export const pool = process.env.DATABASE_URL
  ? global.studySpotPool ??
    (global.studySpotPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL.includes("localhost")
        ? false
        : { rejectUnauthorized: false },
    }))
  : null;

export async function initializeDatabase() {
  if (!pool) throw new Error("DATABASE_URL is not configured");
  if (!global.studySpotSchemaReady) {
    global.studySpotSchemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS spots (
          id BIGSERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          address TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          lat DOUBLE PRECISION NOT NULL,
          lng DOUBLE PRECISION NOT NULL,
          image TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS reviews (
          id BIGSERIAL PRIMARY KEY,
          spot_id BIGINT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
          author TEXT NOT NULL,
          comment TEXT NOT NULL DEFAULT '',
          noise SMALLINT NOT NULL CHECK (noise BETWEEN 1 AND 5),
          wifi SMALLINT NOT NULL CHECK (wifi BETWEEN 1 AND 5),
          outlets SMALLINT NOT NULL CHECK (outlets BETWEEN 1 AND 5),
          busy SMALLINT NOT NULL CHECK (busy BETWEEN 1 AND 5),
          photo TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      const { rows } = await pool.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM spots",
      );
      if (Number(rows[0].count) === 0) {
        for (const spot of demoSpots) {
          await pool.query(
            `INSERT INTO spots (name, address, description, lat, lng, image)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [spot.name, spot.address, spot.description, spot.lat, spot.lng, spot.image],
          );
        }
      }
    })();
  }
  try {
    await global.studySpotSchemaReady;
  } catch (error) {
    global.studySpotSchemaReady = undefined;
    throw error;
  }
}
