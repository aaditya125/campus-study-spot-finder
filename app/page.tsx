"use client";

import { Loader } from "@googlemaps/js-api-loader";
import NextImage from "next/image";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { demoSpots } from "@/lib/demo-data";
import type { Ratings, Review, Spot } from "@/lib/types";

const STORAGE_KEY = "studyspot-community-v1";
const filters = ["All spots", "Quiet", "Fast Wi-Fi", "Outlets", "Not busy"] as const;
type Filter = (typeof filters)[number];
type LocalData = { spots: Spot[]; reviews: Record<string, Review[]> };
const defaultRatings: Ratings = { noise: 3, wifi: 3, outlets: 3, busy: 3 };

function readLocalData(): LocalData {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) as LocalData : { spots: [], reviews: {} };
  } catch {
    return { spots: [], reviews: {} };
  }
}

function withReviews(spots: Spot[], local: LocalData): Spot[] {
  const allSpots = [...spots];
  for (const localSpot of local.spots) {
    if (!allSpots.some((spot) => String(spot.id) === String(localSpot.id))) allSpots.push(localSpot);
  }
  return allSpots.map((spot) => {
    const localReviews = local.reviews[String(spot.id)] ?? [];
    if (!localReviews.length) return spot;
    const reviews = [...(spot.reviews ?? []), ...localReviews];
    const oldCount = spot.reviewCount ?? 0;
    const totalCount = oldCount + localReviews.length;
    const avg = (key: keyof Ratings) => Math.round(
      ((spot.ratings[key] * oldCount) + localReviews.reduce((sum, review) => sum + review[key], 0)) / totalCount,
    );
    return {
      ...spot,
      reviews,
      reviewCount: totalCount,
      rating: Number(((spot.rating * oldCount + localReviews.reduce(
        (sum, review) => sum + (review.noise + review.wifi + review.outlets + review.busy) / 4,
        0,
      )) / totalCount).toFixed(1)),
      ratings: {
        noise: Math.round(avg("noise")),
        wifi: Math.round(avg("wifi")),
        outlets: Math.round(avg("outlets")),
        busy: Math.round(avg("busy")),
      },
    };
  });
}

function RatingStars({ value, size = "small" }: { value: number; size?: "small" | "large" }) {
  return (
    <span className={`stars stars-${size}`} aria-label={`${value.toFixed(1)} out of 5 stars`}>
      <span aria-hidden="true">★</span> {value ? value.toFixed(1) : "New"}
    </span>
  );
}

function ScoreBar({ label, score, icon }: { label: string; score: number; icon: string }) {
  return (
    <div className="score-row">
      <span className="score-icon" aria-hidden="true">{icon}</span>
      <span className="score-label">{label}</span>
      <span className="score-track"><span style={{ width: `${score * 20}%` }} /></span>
      <span className="score-number">{score.toFixed(1)}</span>
    </div>
  );
}

function MapPanel({
  spots,
  activeId,
  onSelect,
}: {
  spots: Spot[];
  activeId: string | number | null;
  onSelect: (id: Spot["id"]) => void;
}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<google.maps.Map | null>(null);
  const markers = useRef<google.maps.Marker[]>([]);
  const [mapFailed, setMapFailed] = useState(false);
  const activeSpot = spots.find((spot) => String(spot.id) === String(activeId)) ?? spots[0];
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  useEffect(() => {
    if (!apiKey || !mapRef.current) return;
    let cancelled = false;
    const loader = new Loader({ apiKey, version: "weekly" });
    loader.load().then((google) => {
      if (cancelled || !mapRef.current) return;
      if (!mapInstance.current) {
        mapInstance.current = new google.maps.Map(mapRef.current, {
          center: { lat: 37.8715, lng: -122.259 },
          zoom: 15,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
          clickableIcons: false,
        });
      }
      markers.current.forEach((marker) => marker.setMap(null));
      markers.current = spots.map((spot, index) => {
        const marker = new google.maps.Marker({
          position: { lat: spot.lat, lng: spot.lng },
          map: mapInstance.current!,
          title: spot.name,
          label: { text: `${index + 1}`, color: "#fff", fontWeight: "700" },
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 15,
            fillColor: String(spot.id) === String(activeId) ? "#284f43" : "#df855b",
            fillOpacity: 1,
            strokeColor: "#fff",
            strokeWeight: 3,
          },
        });
        marker.addListener("click", () => onSelect(spot.id));
        return marker;
      });
      if (activeSpot) mapInstance.current.setCenter({ lat: activeSpot.lat, lng: activeSpot.lng });
    }).catch((error: unknown) => {
      console.error("Could not load Google Maps:", error);
      setMapFailed(true);
    });
    return () => { cancelled = true; };
  }, [apiKey, spots, activeId, onSelect, activeSpot]);

  if (!activeSpot) return <div className="map-empty">No spots match these filters.</div>;
  if (!apiKey || mapFailed) {
    const pad = 0.008;
    const box = `${activeSpot.lng - pad}%2C${activeSpot.lat - pad}%2C${activeSpot.lng + pad}%2C${activeSpot.lat + pad}`;
    return (
      <div className="fallback-map">
        <iframe
          title="Map of study spots"
          src={`https://www.openstreetmap.org/export/embed.html?bbox=${box}&layer=mapnik&marker=${activeSpot.lat}%2C${activeSpot.lng}`}
          loading="lazy"
        />
        <div className="map-attribution">Map data © OpenStreetMap</div>
        <div className="map-caption"><span className="map-pin-dot" /> Selected spot <strong>{activeSpot.name}</strong></div>
      </div>
    );
  }
  return <div className="google-map" ref={mapRef} aria-label="Map of study spots" />;
}

function RatingInputs({
  values,
  onChange,
}: {
  values: Ratings;
  onChange: (key: keyof Ratings, value: number) => void;
}) {
  const labels: { key: keyof Ratings; title: string; low: string; high: string }[] = [
    { key: "noise", title: "Noise level", low: "Too loud", high: "Very quiet" },
    { key: "wifi", title: "Wi-Fi quality", low: "Unreliable", high: "Excellent" },
    { key: "outlets", title: "Power outlets", low: "Hard to find", high: "Plenty" },
    { key: "busy", title: "How busy is it?", low: "Packed", high: "Lots of space" },
  ];
  return (
    <div className="rating-inputs">
      {labels.map(({ key, title, low, high }) => (
        <fieldset className="rating-field" key={key}>
          <legend>{title}</legend>
          <div className="rating-options">
            {[1, 2, 3, 4, 5].map((score) => (
              <button
                type="button"
                key={score}
                className={values[key] === score ? "score-choice selected" : "score-choice"}
                aria-label={`${title}: ${score} out of 5`}
                aria-pressed={values[key] === score}
                onClick={() => onChange(key, score)}
              >
                {score}
              </button>
            ))}
          </div>
          <div className="rating-hints"><span>{low}</span><span>{high}</span></div>
        </fieldset>
      ))}
    </div>
  );
}

export default function Home() {
  const [spots, setSpots] = useState<Spot[]>(demoSpots);
  const baseSpots = useRef<Spot[]>(demoSpots);
  const [demoMode, setDemoMode] = useState(true);
  const [selectedId, setSelectedId] = useState<Spot["id"] | null>(null);
  const [filter, setFilter] = useState<Filter>("All spots");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState("recommended");
  const [modal, setModal] = useState<"review" | "add" | null>(null);
  const [selectedSpot, setSelectedSpot] = useState<Spot | null>(null);
  const [ratings, setRatings] = useState<Ratings>(defaultRatings);
  const [author, setAuthor] = useState("");
  const [comment, setComment] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const local = readLocalData();
    fetch("/api/spots")
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("Could not load spots")))
      .then((data: { spots?: Spot[]; demoMode?: boolean }) => {
        setDemoMode(Boolean(data.demoMode));
        baseSpots.current = data.spots ?? demoSpots;
        setSpots(withReviews(baseSpots.current, local));
      })
      .catch((error: unknown) => {
        console.error("Could not load spots; showing sample data:", error);
        baseSpots.current = demoSpots;
        setSpots(withReviews(demoSpots, local));
      });
  }, []);

  const visibleSpots = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matched = spots.filter((spot) => {
      const textMatches = !needle || `${spot.name} ${spot.address} ${spot.description}`.toLowerCase().includes(needle);
      const filterMatches =
        filter === "All spots" ||
        (filter === "Quiet" && spot.ratings.noise >= 4) ||
        (filter === "Fast Wi-Fi" && spot.ratings.wifi >= 4) ||
        (filter === "Outlets" && spot.ratings.outlets >= 4) ||
        (filter === "Not busy" && spot.ratings.busy >= 4);
      return textMatches && filterMatches;
    });
    return matched.sort((a, b) => sortBy === "rating"
      ? b.rating - a.rating
      : sortBy === "quiet"
        ? b.ratings.noise - a.ratings.noise
        : b.rating + b.ratings.wifi * 0.15 - a.rating - a.ratings.wifi * 0.15);
  }, [spots, query, filter, sortBy]);

  useEffect(() => {
    if (visibleSpots.length && !visibleSpots.some((spot) => String(spot.id) === String(selectedId))) {
      setSelectedId(visibleSpots[0].id);
    }
  }, [visibleSpots, selectedId]);

  function openReview(spot: Spot) {
    setSelectedSpot(spot);
    setRatings(defaultRatings);
    setAuthor("");
    setComment("");
    setPhoto(null);
    setNotice("");
    setModal("review");
  }

  function addLocalReview(spotId: Spot["id"], review: Review) {
    const local = readLocalData();
    local.reviews[String(spotId)] = [...(local.reviews[String(spotId)] ?? []), review];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(local));
    setSpots(withReviews(baseSpots.current, local));
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSpot) return;
    setBusy(true);
    setNotice("");
    const review: Review = {
      id: `local-${Date.now()}`,
      author: author.trim(),
      comment: comment.trim(),
      ...ratings,
      photo,
      createdAt: new Date().toISOString(),
    };
    try {
      if (demoMode) {
        addLocalReview(selectedSpot.id, review);
      } else {
        const response = await fetch(`/api/spots/${selectedSpot.id}/reviews`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(review),
        });
        const saved: { id: string | number; createdAt: string; error?: string } = await response.json();
        if (!response.ok) throw new Error(saved.error ?? "Could not save your review.");
        review.id = saved.id;
        review.createdAt = saved.createdAt;
        baseSpots.current = baseSpots.current.map((spot) => {
          if (String(spot.id) !== String(selectedSpot.id)) return spot;
          const count = spot.reviewCount + 1;
          return {
            ...spot,
            reviewCount: count,
            rating: Number(((spot.rating * spot.reviewCount + (review.noise + review.wifi + review.outlets + review.busy) / 4) / count).toFixed(1)),
            ratings: {
              noise: Math.round((spot.ratings.noise * spot.reviewCount + review.noise) / count),
              wifi: Math.round((spot.ratings.wifi * spot.reviewCount + review.wifi) / count),
              outlets: Math.round((spot.ratings.outlets * spot.reviewCount + review.outlets) / count),
              busy: Math.round((spot.ratings.busy * spot.reviewCount + review.busy) / count),
            },
            reviews: [review, ...spot.reviews],
          };
        });
        setSpots(withReviews(baseSpots.current, readLocalData()));
      }
      setModal(null);
      setNotice("Thanks! Your review has been added.");
      window.setTimeout(() => setNotice(""), 3500);
    } catch (error) {
      console.error("Could not save study spot review:", error);
      setNotice(demoMode
        ? "Could not save your review in this browser. Try a smaller photo."
        : "Could not save your review. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePhoto(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice("Choose an image file to upload.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
        setPhoto(canvas.toDataURL("image/jpeg", 0.78));
        setNotice("");
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function submitSpot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get("name") ?? "").trim();
    const address = String(formData.get("address") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(address)}`);
      const places = await response.json();
      if (!places.length) {
        setNotice("We couldn't find that address. Try adding the city or a nearby landmark.");
        setBusy(false);
        return;
      }
      const spot: Spot = {
        id: `local-${Date.now()}`,
        name,
        address,
        description,
        lat: Number(places[0].lat),
        lng: Number(places[0].lon),
        image: "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=960&q=85",
        ratings: defaultRatings,
        rating: 0,
        reviewCount: 0,
        reviews: [],
        isLocal: true,
      };
      const local = readLocalData();
      if (demoMode) {
        local.spots.push(spot);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(local));
        setSpots(withReviews(baseSpots.current, local));
      } else {
        const response = await fetch("/api/spots", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(spot),
        });
        const saved: { id: string | number; error?: string } = await response.json();
        if (!response.ok) throw new Error(saved.error ?? "Could not save this spot.");
        spot.id = saved.id;
        spot.isLocal = false;
        baseSpots.current = [spot, ...baseSpots.current.filter((entry) => String(entry.id) !== String(spot.id))];
        setSpots(withReviews(baseSpots.current, local));
      }
      setSelectedId(spot.id);
      setModal(null);
      setNotice("Spot added. Thanks for sharing it!");
      window.setTimeout(() => setNotice(""), 3500);
    } catch (error) {
      console.error("Could not add study spot:", error);
      setNotice("Could not add this spot. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const activeSpot = visibleSpots.find((spot) => String(spot.id) === String(selectedId));

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#" aria-label="StudySpot home">
          <span className="brand-mark"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 8.5 16 4l11 4.5v15L16 28 5 23.5z" /><path d="M5.5 9 16 13.5 26.5 9M16 14v13" /></svg></span>
          <span>study<span>spot</span></span>
        </a>
        <nav className="topnav" aria-label="Main navigation">
          <a className="nav-active" href="#explore">Explore</a>
          <a href="#how-it-works">How it works</a>
        </nav>
        <button className="share-top" onClick={() => { setNotice(""); setModal("add"); }}>＋ <span>Add a spot</span></button>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> MADE FOR YOUR NEXT STUDY SESSION</div>
          <h1>Find your <em>focus.</em></h1>
          <p>From library quiet to café buzz, find the spot that fits the way you study.</p>
        </div>
        <div className="hero-stats">
          <div><strong>{spots.length}</strong><span>study spots</span></div>
          <div className="stat-divider" />
          <div><strong>{spots.reduce((sum, spot) => sum + spot.reviewCount, 0).toLocaleString()}</strong><span>student reviews</span></div>
          <span className="campus-pill"><span /> {demoMode ? "SAMPLE DATA · " : ""}BERKELEY, CA</span>
        </div>
      </section>

      <section className="explore" id="explore">
        <div className="explore-toolbar">
          <label className="searchbox">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></svg>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search spots, buildings, or addresses" aria-label="Search study spots" />
            {query && <button aria-label="Clear search" onClick={() => setQuery("")}>×</button>}
          </label>
          <label className="sort-label">Sort by
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort spots">
              <option value="recommended">Recommended</option>
              <option value="rating">Top rated</option>
              <option value="quiet">Quietest</option>
            </select>
          </label>
        </div>
        <div className="filter-row" role="group" aria-label="Filter study spots">
          {filters.map((item) => (
            <button key={item} className={filter === item ? "filter-chip active" : "filter-chip"} onClick={() => setFilter(item)}>
              {item === "Quiet" && <span>◖</span>}
              {item === "Fast Wi-Fi" && <span>⌁</span>}
              {item === "Outlets" && <span>ϟ</span>}
              {item === "Not busy" && <span>◉</span>}
              {item}
            </button>
          ))}
          <span className="result-count">{visibleSpots.length} {visibleSpots.length === 1 ? "spot" : "spots"}</span>
        </div>
        <div className="content-grid">
          <div className="spot-list" aria-label="Study spots">
            {visibleSpots.length ? visibleSpots.map((spot, index) => (
              <article
                key={spot.id}
                className={`spot-card ${String(spot.id) === String(selectedId) ? "spot-selected" : ""}`}
                onClick={() => setSelectedId(spot.id)}
              >
                <button className="spot-image-button" onClick={() => { setSelectedId(spot.id); openReview(spot); }} aria-label={`Review ${spot.name}`}>
                  <NextImage className="spot-image" src={spot.image} alt="" width={640} height={520} unoptimized />
                  <span className="spot-number">{index + 1}</span>
                  {spot.reviewCount > 0 && <span className="photo-count">★ {spot.rating.toFixed(1)}</span>}
                </button>
                <div className="spot-info">
                  <div className="spot-heading">
                    <div><h2>{spot.name}</h2><p className="spot-address"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 6.7c0 3.2-5 7.3-5 7.3S3 9.9 3 6.7a5 5 0 1 1 10 0Z" /><circle cx="8" cy="6.5" r="1.5" /></svg>{spot.address}</p></div>
                    <RatingStars value={spot.rating} />
                  </div>
                  <p className="spot-description">{spot.description}</p>
                  <div className="spot-scores">
                    <ScoreBar label="Quiet" score={spot.ratings.noise} icon="◖" />
                    <ScoreBar label="Wi-Fi" score={spot.ratings.wifi} icon="⌁" />
                    <ScoreBar label="Outlets" score={spot.ratings.outlets} icon="ϟ" />
                  </div>
                  <div className="spot-footer">
                    <span className="review-total">{spot.reviewCount} {spot.reviewCount === 1 ? "review" : "reviews"}</span>
                    <button className="review-link" onClick={(event) => { event.stopPropagation(); openReview(spot); }}>Write a review <span>→</span></button>
                  </div>
                </div>
              </article>
            )) : (
              <div className="no-results"><span>⌕</span><strong>No spots found</strong><p>Try a different search or remove a filter.</p><button onClick={() => { setQuery(""); setFilter("All spots"); }}>Clear filters</button></div>
            )}
          </div>
          <aside className="map-column">
            <div className="map-heading"><div><span className="map-kicker">AROUND CAMPUS</span><h2>Explore the map</h2></div><span className="map-live"><i /> {visibleSpots.length} spots</span></div>
            <div className="map-frame"><MapPanel spots={visibleSpots} activeId={selectedId} onSelect={setSelectedId} /></div>
            {activeSpot && (
              <button className="map-selected-card" onClick={() => openReview(activeSpot)}>
                <NextImage src={activeSpot.image} alt="" width={98} height={96} unoptimized />
                <span><strong>{activeSpot.name}</strong><small>{activeSpot.address}</small><small><RatingStars value={activeSpot.rating} /> · {activeSpot.reviewCount} reviews</small></span>
                <span className="map-card-arrow">↗</span>
              </button>
            )}
            <div className="map-tip"><span>✦</span> Select a spot to see what students are saying</div>
          </aside>
        </div>
      </section>

      <section className="community" id="how-it-works">
        <div className="community-icon">✳</div>
        <div><p className="community-eyebrow">BETTER STUDYING, TOGETHER</p><h2>Your go-to spot is someone else’s hidden gem.</h2><p>Share what it’s really like — your honest ratings help every student find their focus.</p></div>
        <button onClick={() => { setNotice(""); setModal("add"); }}>Share a study spot <span>→</span></button>
      </section>
      <footer><a className="brand footer-brand" href="#"><span className="brand-mark"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 8.5 16 4l11 4.5v15L16 28 5 23.5z" /><path d="M5.5 9 16 13.5 26.5 9M16 14v13" /></svg></span><span>study<span>spot</span></span></a><span>Made for students, by students. <b>♥</b></span><span>Berkeley, California · Community-powered</span></footer>

      {notice && <div className="toast" role="status">{notice}</div>}
      {modal && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <button className="modal-close" onClick={() => setModal(null)} aria-label="Close dialog">×</button>
            {modal === "review" && selectedSpot ? (
              <>
                <div className="modal-eyebrow">HELP YOUR STUDY COMMUNITY</div>
                <h2 id="modal-title">How was <em>{selectedSpot.name}</em>?</h2>
                <p className="modal-subtitle">A quick, honest review helps someone find their next favorite spot.</p>
                <form onSubmit={submitReview}>
                  <RatingInputs values={ratings} onChange={(key, value) => setRatings((current) => ({ ...current, [key]: value }))} />
                  <label className="form-label">Your name<input required maxLength={60} value={author} onChange={(event) => setAuthor(event.target.value)} placeholder="e.g. Alex" /></label>
                  <label className="form-label">Anything else students should know?<textarea maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Best time to go, where the outlets are, your favorite thing about it..." rows={3} /></label>
                  <label className="upload-field"><span className="upload-icon">＋</span><span><strong>{photo ? "Photo added" : "Add a photo"}</strong><small>Show the community what it looks like (optional)</small></span><input type="file" accept="image/*" onChange={(event) => handlePhoto(event.target.files?.[0])} /></label>
                  {photo && <div className="photo-preview"><NextImage src={photo} alt="Review upload preview" width={116} height={96} unoptimized /><button type="button" onClick={() => setPhoto(null)}>Remove</button></div>}
                  {notice && <p className="form-error">{notice}</p>}
                  <button className="submit-button" type="submit" disabled={busy}>{busy ? "Sharing..." : "Share your review"} <span>→</span></button>
                </form>
              </>
            ) : (
              <>
                <div className="modal-eyebrow">GROW THE STUDY SPOT COMMUNITY</div>
                <h2 id="modal-title">Know a good spot?</h2>
                <p className="modal-subtitle">Add a place worth studying. We’ll find it on the map for you.</p>
                <form onSubmit={submitSpot}>
                  <label className="form-label">Spot name<input name="name" required maxLength={100} placeholder="e.g. The reading room" /></label>
                  <label className="form-label">Street address or landmark<input name="address" required maxLength={240} placeholder="Building, street, city" /></label>
                  <label className="form-label">What makes it a good study spot?<textarea name="description" maxLength={400} rows={3} placeholder="Tell students what to expect..." /></label>
                  {notice && <p className="form-error">{notice}</p>}
                  <button className="submit-button" type="submit" disabled={busy}>{busy ? "Finding the spot..." : "Add this spot"} <span>→</span></button>
                </form>
                <p className="modal-footnote">You can add ratings and photos once it’s listed.</p>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
