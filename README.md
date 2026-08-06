# Emergency ID

A small web app to store emergency contacts and medical history behind a
login, plus a **public, no-login link** that a trusted person or first
responder can open in case of an accident. It also finds the nearest
hospitals using your device's location.

## Features

- Sign up / log in (passwords hashed with bcrypt, stored in a session cookie)
- Dashboard to manage:
  - Emergency contacts (name, relation, phone — tap-to-call)
  - Medical history (blood type, allergies, conditions, medications, notes)
- A unique **shareable emergency link** (`/emergency.html?token=...`) that
  shows only the contacts + medical info — never your username or password.
  You can regenerate it at any time to revoke the old link.
- **Nearby hospitals**: uses `navigator.geolocation` + the free OpenStreetMap
  Overpass API to list nearby hospitals with distance and turn-by-turn
  directions link, shown on an interactive Leaflet map. No API key required.

## Setup

```bash
npm install
npm start
```

Then open http://localhost:3000 in your browser.

## How it works

- `server.js` — Express server with signup/login/logout, protected profile
  endpoints, and a public `/api/emergency/:token` endpoint.
- `db.js` — a minimal JSON-file data store (`database.json`, auto-created).
  Fine for personal or small-scale use. For production, swap this for a real
  database (Postgres/MySQL/SQLite) — the `loadDB`/`saveDB` functions are the
  only thing you'd need to change.
- `public/` — the frontend: `index.html` (login/signup), `dashboard.html`
  (manage your info), `emergency.html` (the public view opened via the
  shared link).

## Using the emergency link in real life

After logging in, copy your link from the dashboard and:
- Save it as a Favorite / add it to your phone's lock screen
- Generate a QR code from it (any free QR generator) and print it on a
  medical bracelet or wallet card
- Share it directly with family members

Anyone opening that link sees your contacts and medical info immediately —
no account needed — and can tap "Find hospitals near this location" to get
directions to the nearest hospital from wherever they are.

## Security notes for production use

This is a functional starting point, not a hardened production deployment.
Before using it for real, you should at minimum:
- Set a strong, random `SESSION_SECRET` environment variable
- Serve over HTTPS (required for `navigator.geolocation` on most browsers
  anyway)
- Replace the JSON-file store with a real database
- Add rate limiting on `/api/login` and `/api/signup`
- Consider treating the emergency token as sensitive: anyone with the link
  can view that person's data, so only share it with people you trust and
  regenerate it if it's ever exposed publicly
