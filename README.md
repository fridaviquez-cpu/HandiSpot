# HandiSpot — Smart Accessible Parking System

**Project creator and owner: Frida Viquez.** A working, mobile-friendly proof of concept inspired by the experience of trying to find accessible parking for a family member with a disability.

> **IMPORTANT: Demo / prototype only.** All 12 Chicago-area map points, parking status labels, accessibility features and forecast graphics are *invented sample data*. They are **not verified designated accessible parking spaces**. Never use the demo to decide where accessible parking legally exists or whether it is free.

## What works today

- Responsive web app usable on a phone, laptop, or tablet.
- Interactive Chicago map using Leaflet and OpenStreetMap tiles (internet connection required for tiles); searchable sample locations.
- Filters: marked available, van-accessible in sample, curb access in sample.
- Status: available / occupied / unknown, always marked as demo unless fed by actual sensors.
- Google Maps driving directions to **sample geographic points**; this does not confirm that a parking space exists at that point.
- Save a spot, watch it for a status change, and request browser notifications while the app is open.
- Sensor lab with real dual-verification **logic**, using simulated signals. Two sensors occupied => occupied; two clear => available; disagreement => unknown.
- Backend APIs for reading spots, receiving an authenticated sensor report, and broadcasting changes to connected screens with Server-Sent Events.
- Installable Progressive Web App (PWA) manifest, icons, limited offline shell.
- Illustrative occupancy chart, explicitly labeled demo data; **no trained predictive model yet**.

**Not yet implemented:** actual sensor drivers, IoT connectivity, legally authorized camera processing, placard verification, accessibility-audited spot inventory, certified accuracy, real historical prediction, background push notifications, reservations, or an App Store / Play Store release.

## 1) Run it on a Mac or Windows laptop

**Prerequisite:** install Node.js version 20 or newer from https://nodejs.org/. You do not need React, npm packages, or a paid API key.

1. Unzip `HandiSpot.zip`.
2. Open Terminal (Mac) or PowerShell/Terminal (Windows).
3. Change to the unzipped folder; e.g.:

```bash
cd ~/Downloads/HandiSpot
```

4. Run:

```bash
node server.mjs
```

5. Open **http://127.0.0.1:3000** in a browser.
6. Click **Sensor lab**. Pick `HS-101`, turn both detectors on, press **Update sample spot**. That location changes to **Occupied** for every browser tab connected to that server. Turn only one detector on and it changes to **Unknown**.

Stop with **Ctrl+C**. To pick another port, on Mac/Linux run `PORT=4000 node server.mjs`. On Windows PowerShell run `$env:PORT=4000; node server.mjs`.

### Sharing the prototype with friends

The default server listens on `127.0.0.1` (your own computer only) to avoid exposing an unauthenticated demo control. If you want to use this on your phone or share a link, **deploy the static front end with HTTPS**, using the next section. Do **not** merely expose the local development server to the public internet.

## 2) Put the prototype on your iPhone or Android for free

The easiest approach is **GitHub Pages** for a publicly accessible *demo-only* version. No backend sensor updates will be shared; the Sensor lab still works in the current browser tab.

1. Create a GitHub repository named `HandiSpot` at https://github.com/new.
2. Upload **the contents** of the unzipped `HandiSpot` folder (including `index.html`, `app.js`, `styles.css`, `data`, `icons`, `manifest.webmanifest` and `sw.js`) to the repository root. **Never upload a real sensor API key, `.env` file, or sensitive data.**
3. In the repository choose **Settings → Pages → Build and deployment → Deploy from a branch → main → / (root) → Save**.
4. GitHub shows a public link similar to `https://YOUR-USERNAME.github.io/HandiSpot/` (your actual username determines the link). **This repository has not been created or published by this package.**
5. On iPhone, open the HTTPS link in Safari → Share → **Add to Home Screen**. On compatible Android browsers, choose **Install app** or **Add to Home Screen**.
6. The app launches from your phone as an installed web app. Choose **My location** only if you want to share device location with the browser. Your geolocation is not uploaded to this prototype's server.

If the map is blank, check that you have internet access, since OpenStreetMap tiles and Leaflet load from online services. The list and demo interface remain usable.

**Important limitation:** GitHub Pages is static-only. It cannot run `server.mjs` or store real sensor feeds. If two friends tap Sensor lab on their separate GitHub Pages apps, they do not share that simulated status.

## 3) How the system is designed

```text
Installed sensor at an authorized, verified accessible parking space
  ├─ Magnetometer → vehicle/metal presence evidence
  └─ Radar        → independent presence evidence
                   ↓
         ESP32-class IoT controller
                   ↓ signed / authenticated HTTPS JSON report
           Node backend POST /api/sensors
                   ↓
   Dual agreement / disagreement / stale-data logic
                   ↓
              GET /api/spots
              GET /api/events (SSE)
                   ↓
   HandiSpot map + filters + alert while app is open

Possible future edge camera (separate, optional, legally authorized):
 camera → on-device inference → anonymous confidence/incident status
 no images or plate numbers to the parking availability server
```

### API overview

| Endpoint | Purpose | Security |
|---|---|---|
| `GET /api/health` | health check | public |
| `GET /api/spots` | list status + sample features | public; data should come from an authoritative inventory in a real pilot |
| `GET /api/events` | real-time status update hints via SSE | public |
| `POST /api/demo/simulate` | simulated sensor update | **only in `DEMO_MODE=true`** |
| `POST /api/demo/reset` | reset sample data | **only in `DEMO_MODE=true`** |
| `POST /api/sensors` | authenticated physical sensor data | `x-api-key` header with long secret |

#### A test physical-sensor report

Start backend in pilot mode with a long random key:

**Mac/Linux:**

```bash
DEMO_MODE=false SENSOR_API_KEY='replace-with-a-long-random-private-key' node server.mjs
```

**Windows PowerShell:**

```powershell
$env:DEMO_MODE='false'
$env:SENSOR_API_KEY='replace-with-a-long-random-private-key'
node server.mjs
```

Send a synthetic report for testing (Mac/Linux command):

```bash
curl -X POST http://127.0.0.1:3000/api/sensors \
  -H 'Content-Type: application/json' \
  -H 'x-api-key: replace-with-a-long-random-private-key' \
  -d '{"spotId":"HS-101","deviceId":"PILOT-01","magnetometerDetected":false,"radarDetected":false}'
```

**Response:** a spot status of `available`. This only confirms that the backend processed the two input booleans, **not that the hardware is calibrated or the space is accessible**.

Two `true` readings result in `occupied`; disagreeing readings result in `unknown`. A pilot sensor report older than **3 minutes** is shown as `unknown`, not incorrectly as `available`. For a pilot, you can set `SAVE_SENSOR_STATE=true` to persist reports in `data/runtime.json` on a writable filesystem; this is a local single-server option, not a production database.

## 4) Move from prototype to a real city pilot

**Phase A — Verify the actual parking inventory.** Partner with the **Chicago Mayor's Office for People with Disabilities**, municipal transportation departments, or a campus accessibility department. Secure written permission to identify each designated accessible parking space and collect: exact surveyed coordinates; van-access aisle; curb access; surface; signage; parking hours and restrictions; owner permissions. Do not rely on this demo's street names.

**Phase B — Build one instrumented test space.** Select one authorized space. Choose an appropriate microcontroller, calibrated low-power magnetometer, independent vehicle-detection radar, power system, weatherproof enclosure and connectivity, with a professional installation and safety plan. Conduct a multiweek pilot in snow, ice, rain, debris and heavy vehicle traffic. The magnetometer and radar logic is already in `server.mjs`, but the physical wiring and firmware depend on the actual sensor models.

**Phase C — Live backend.** Deploy behind HTTPS, disable demo controls (`DEMO_MODE=false`), rotate secrets, give each sensor its own identity/credential, authenticate requests, rate-limit ingestion, retain only necessary anonymous occupancy events, audit access, monitor battery/connectivity, and replace JSON persistence with a managed database (for example PostgreSQL). Build monitoring for stale sensors. A public demo static site should never hold hardware secrets.

**Phase D — Optional privacy-by-design camera.** Only with property/city permission and legal/privacy review: run an on-device model whose output is a limited anonymous event or confidence. Do not upload or store raw photos or plate numbers, and do not represent placard detection as official authorization or automatically issue fines. Placards can be obstructed, and rules vary; occupancy alone is a good first milestone without cameras.

**Phase E — Actual predictions and launch.** After collecting enough real, permissioned occupancy history, train and validate a model on time of day, day of week, local events and weather, quantify uncertainty and publish accuracy. Add verified navigation with accessibility-aware curb-to-destination walking guidance, proper alert infrastructure, user testing with disabled drivers and family members, and security/accessibility reviews (WCAG 2.2 AA is an appropriate target). Launch the PWA first; if needed, wrap or rebuild in React Native/Expo for App Store and Play Store distribution.

## 5) Suggested first milestones

| Milestone | Definition of done |
|---|---|
| Week 1: Usable demo | Install PWA on two phones, verify filters, maps, sensor simulator and notifications with the app open |
| Inventory pilot | Get written authorization for **5–10** spots and validate coordinates + accessible features in person |
| Hardware pilot | Make **one** live sensor send authorized JSON over TLS; test disagreement/staleness |
| Reliability study | Log false occupied/false available rates over **different weather and traffic conditions** |
| First usable public pilot | Replace fake data with verified authorized locations; meet privacy/security and accessibility requirements |

These are suggested milestone sequence labels, **not promises of schedule or cost**.

## Code files

- `index.html` — screen layout, accessible dialogs and controls
- `styles.css` — phone and desktop UI based on the supplied concept board
- `app.js` — map, search, filters, saved spots, alerts, demo graphs and sensor simulator
- `server.mjs` — zero-dependency Node HTTP server, dual-sensor fusion and streaming updates
- `data/spots.json` — **12 illustrative Chicago-area spots, NOT real locations**
- `manifest.webmanifest`, `sw.js`, `icons/` — PWA install and cached shell
- `hardware/README.md` — physical pilot design and data contract
- `tools/test-sensors.sh` — local smoke test for the demo API

## Safety & terms

This is a concept demo and has no affiliation with City of Chicago, ADA program administrators, Google Maps or OpenStreetMap. Parking regulations and accessibility must be checked at the destination. Do not deploy hardware in a public right-of-way without authorization. OpenStreetMap standard tile servers have their own usage policy and should not be used as unlimited production infrastructure. The current server and simplistic demo controls require a professional security review and real datastore before public use.
