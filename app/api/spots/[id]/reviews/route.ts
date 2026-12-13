import { NextResponse } from "next/server";
import { initializeDatabase, pool } from "@/lib/db";

export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
  if (!pool) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }
  if (!/^\d+$/.test(params.id)) {
    return NextResponse.json({ error: "This spot is only available in demo mode." }, { status: 400 });
  }

  try {
    await initializeDatabase();
    const body = await request.json();
    const author = String(body.author ?? "").trim().slice(0, 60);
    const comment = String(body.comment ?? "").trim().slice(0, 1000);
    const scores = ["noise", "wifi", "outlets", "busy"].map((key) => Number(body[key]));
    const photo = body.photo ? String(body.photo) : null;
    if (!author || scores.some((score) => !Number.isInteger(score) || score < 1 || score > 5)) {
      return NextResponse.json({ error: "Enter your name and valid 1–5 ratings." }, { status: 400 });
    }
    if (photo && (!photo.startsWith("data:image/") || photo.length > 2_500_000)) {
      return NextResponse.json({ error: "Photo must be an image smaller than 2 MB." }, { status: 400 });
    }
    const result = await pool.query(
      `INSERT INTO reviews (spot_id, author, comment, noise, wifi, outlets, busy, photo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, created_at`,
      [params.id, author, comment, ...scores, photo],
    );
    return NextResponse.json(
      { id: result.rows[0].id, createdAt: result.rows[0].created_at },
      { status: 201 },
    );
  } catch (error) {
    console.error("Could not save study spot review:", error);
    return NextResponse.json({ error: "Could not save your review." }, { status: 500 });
  }
}
