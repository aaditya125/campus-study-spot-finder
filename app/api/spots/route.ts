import { NextResponse } from "next/server";
import { demoSpots } from "@/lib/demo-data";
import { initializeDatabase, pool } from "@/lib/db";
import type { Ratings, Review, Spot } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!pool) {
    return NextResponse.json({ spots: demoSpots, demoMode: true });
  }

  try {
    await initializeDatabase();
    const { rows } = await pool.query(`
      SELECT s.*,
        COALESCE(AVG((r.noise + r.wifi + r.outlets + r.busy) / 4.0), 0)::float AS rating,
        COUNT(r.id)::int AS review_count,
        COALESCE(AVG(r.noise), 3)::float AS noise,
        COALESCE(AVG(r.wifi), 3)::float AS wifi,
        COALESCE(AVG(r.outlets), 3)::float AS outlets,
        COALESCE(AVG(r.busy), 3)::float AS busy
      FROM spots s
      LEFT JOIN reviews r ON r.spot_id = s.id
      GROUP BY s.id
      ORDER BY s.created_at DESC
    `);
    const reviewsResult = await pool.query(`
      SELECT id, spot_id, author, comment, noise, wifi, outlets, busy, photo, created_at
      FROM reviews ORDER BY created_at DESC
    `);
    const reviewsBySpot = new Map<string, Review[]>();
    for (const row of reviewsResult.rows) {
      const review: Review = {
        id: row.id,
        author: row.author,
        comment: row.comment,
        noise: row.noise,
        wifi: row.wifi,
        outlets: row.outlets,
        busy: row.busy,
        photo: row.photo,
        createdAt: row.created_at.toISOString(),
      };
      const key = String(row.spot_id);
      reviewsBySpot.set(key, [...(reviewsBySpot.get(key) ?? []), review]);
    }

    const spots: Spot[] = rows.map((row) => ({
      id: row.id,
      name: row.name,
      address: row.address,
      description: row.description,
      lat: row.lat,
      lng: row.lng,
      image: row.image,
      ratings: {
        noise: Math.round(Number(row.noise)),
        wifi: Math.round(Number(row.wifi)),
        outlets: Math.round(Number(row.outlets)),
        busy: Math.round(Number(row.busy)),
      } satisfies Ratings,
      rating: Number(row.rating) || 0,
      reviewCount: row.review_count,
      reviews: reviewsBySpot.get(String(row.id)) ?? [],
    }));
    return NextResponse.json({ spots, demoMode: false });
  } catch (error) {
    console.error("Could not load study spots:", error);
    return NextResponse.json({ error: "Could not load study spots." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!pool) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }
  try {
    await initializeDatabase();
    const body = await request.json();
    const name = String(body.name ?? "").trim();
    const address = String(body.address ?? "").trim();
    const description = String(body.description ?? "").trim();
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (!name || !address || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ error: "Name, address, and coordinates are required." }, { status: 400 });
    }
    const { rows } = await pool.query(
      `INSERT INTO spots (name, address, description, lat, lng, image)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [name, address, description, lat, lng, String(body.image ?? "")],
    );
    return NextResponse.json({ id: rows[0].id }, { status: 201 });
  } catch (error) {
    console.error("Could not add study spot:", error);
    return NextResponse.json({ error: "Could not add study spot." }, { status: 500 });
  }
}
