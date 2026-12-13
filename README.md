# StudySpot

Find campus study spaces that fit your session. Search and filter by noise, Wi-Fi, outlets, and crowding; compare ratings; add new locations; and leave written reviews with photos.

The starter experience is centered around Berkeley, California. The seed locations are examples, not live occupancy or official campus data. Without PostgreSQL configured, reviews and added spots are saved in the current browser using local storage and marked as sample mode.

## Run locally

Requirements: Node.js 18.17+ and npm.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Without a database or Google Maps key, the app still runs: it uses local browser storage for submissions and OpenStreetMap for the map.

## PostgreSQL

Create a database, set `DATABASE_URL` in `.env.local`, and restart the app. The API creates the `spots` and `reviews` tables and inserts the starter locations on first request. No migration command is required.

```env
DATABASE_URL=postgresql://postgres:your-password@localhost:5432/study_spots
```

`GET /api/spots` lists locations and aggregates ratings. `POST /api/spots` adds a location, and `POST /api/spots/:id/reviews` saves a review and an optional compressed photo.

## Google Maps

Google Maps JavaScript API is used when a browser-restricted Maps API key is configured; otherwise an OpenStreetMap embed is used.

```env
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=your-google-maps-browser-key
```

Enable the Maps JavaScript API for the key and restrict it to the app's domains. Do not commit `.env.local`.

## Checks

```bash
npm run typecheck
npm run build
```
