<p align="center"><img src="build/icon.svg" width="96" alt="" /></p>

<h1 align="center">LZ Light Planner</h1>

<p align="center">
  A quick lighting sketch — without paper
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-blue" />
  <img src="https://img.shields.io/badge/offline-ready-success" />
  <img src="https://img.shields.io/badge/built%20with-Electron%20%2B%20React%20%2B%20Three.js-9cf" />
  <img src="https://img.shields.io/badge/typescript-strongly%20typed-blue" />
  <img src="https://img.shields.io/badge/status-early-orange" />
  <img src="https://img.shields.io/badge/license-proprietär-critical" />
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png" />
    <img src="docs/screenshot.png" alt="LZ Light Planner – 2D-Plan mit Leuchten-Bibliothek und Eigenschaften-Panel" />
  </picture>
</p>

---

## The web page

Every push to the default branch builds this repo's page from
`.github/workflows/pages.yml` and publishes it:

**https://larszu.github.io/light-planner/**

The workflow **asks the Pages API before it configures anything.** With no
Pages site it still builds — that is a real check — and skips only the
publishing step, with a warning and the one missing step in the run summary.
A run that must stay red for a click nobody made teaches people to ignore red.

Measured 2026-09-09: **published** — the `deploy` job ran and succeeded.

---
## ✨ What it is

**LZ Light Planner** is a small desktop app for quickly sketching out a lighting setup.
The kind of plan you'd otherwise scribble on the back of a call sheet — just on a 2D canvas with a little 3D preview on top.

It is **not** a replacement for Vectorworks, or Capture. It's the tool you reach for when you just want to think through where the lights go before you start rigging.

✔ Runs offline on macOS & Windows
✔ Drop in fixtures, drag the aim point, see roughly where the light lands
✔ Save the plan as a single file and move on

---

## 🧰 What's in it

### 🗺️ 2D plan view
- Pan / zoom canvas with a metre grid
- Drop fixtures, drag them around, drag the aim point
- Multi-select, group, undo / redo
- Stick a stage, a podium or a person on the floor for reference

### 📐 Import a building plan
- Load a floor plan as **JPG, PNG, WebP or PDF** (multi-page PDFs let you flip between pages) — from the menu, or **drag the file straight onto the plan** (or onto the floor-plan panel to replace it). Files that cannot be a plan are named, not silently dropped. Images with a long edge over 3000 px are scaled down so the project file stays small
- **Calibrate the scale**: drag a line along something you know the length of (a wall, a scale bar), type the real distance, and the whole plan snaps to the right size
- Nudge it into place, dial the opacity down, and lock it so you don't move it by accident
- Now everything you draw on top is to scale

### 🧊 3D preview & Render
- A Three.js view of the room with the cones drawn in — useful to sanity-check angles and heights
- **Render** view: real spotlights with shadows, volumetric beams in haze, AgX tone mapping and 4× multisampling (edges stay smooth with bloom on)
- **Backgrounds**: hall (default), black box, studio, daylight and **sky** — the first four are a gradient dome the floor fades into, with the ambient fill matched to it (almost none in the black box, plenty in daylight); *sky* is a real sky with sun, moon, stars and clouds for open-air stages and views out of a window
- **Time of day & weather** (under *Sun / daylight*): place (German cities or own coordinates), date, a time slider across the day with sunrise and sunset and the golden and blue hour marked on its track, and weather (clear, partly cloudy, overcast, hazy). Sun position, colour and daylight levels come from `@avplan/scene3d`; the exposure follows the daylight, and your exposure slider trims around it
- **People**: built figures with a choice of 13 poses (standing, sitting, talking, microphone, guitar, shoulder camera …) and their own look — build, body shape, top, bottom, shoes, colours, skin tone, hair. Unset fields get a stable variety per person. *Scanned person model* under Render switches to the photo-scanned figure instead
- **Floors**: stage floor (default for new plans), concrete, parquet, floorboards, tiles, carpet or plain, each tintable
- The camera stays above the floor; screenshot button for sharing
- All of it sits under **Display** at the top right: display toggles (heat-map, snap, focus notes), render (background, floor, exposure, ambience, haze, beams — double-click a slider to reset it, *Reset* for all) and sun/daylight. The render settings can be adjusted from any view; *Open Render* switches over

### 🔆 Lux heatmap
- A rough lux estimate on the floor based on the fixtures' photometric data
- Switch on a target value to colour the floor by under / on / over
- The heat-map, the number under the cursor in 2D and 3D, and a measuring point on the floor share one calculation: lamps, one bounce off walls and ceilings, sun. `lightcalc:check` compares it with cases worked out by hand
- **Oval beams stay oval everywhere**, on walls and people too. **Barn doors** are named as seen from behind the lamp: the top door cuts the far light, the right door the right-hand side. Turning the housing turns beam and doors clockwise on the plan. Earlier versions cut the opposite side in the heat-map while the 3D view was right, so a plan with barn doors or an oval beam can show different lux values after the update
- Not a replacement for a real photometric study — close enough for a sketch
- With the sun on, daylight counts in real lux: direct sun through windows (walls cast shadows) on the floor, on people and on every surface under the cursor; open sky is added only where the plan has no walls or ceilings (an open-air stage)
- **Lux acceptance** (*Tools → Lux acceptance…*): set measuring points in the plan or at a person's face, take the planned value as the target, enter what the meter reads on site. Difference and deviation are held against a tolerance per series; readings are never overwritten, and those taken before the light in the plan changed are marked as an earlier plan. CSV export. On the floor the planned value is the heatmap's; at any other height or direction it counts direct light only and says so

### 📷 Light meter at the subject
- Select a person to read the light at the face like with a hand-held meter: lux and foot-candles per fixture, sun and total, and the strongest fixture against all others
- Enter aperture, ISO, shutter and ND for a camera view and the reading also shows how many stops that camera is over or under
- Fixtures count in a straight line: walls and flags do not block them here, and reflections are not included

### 🎚️ A fixture & gel library
- Source Fours, PARs, Fresnels, LED panels and a few moving heads
- Current Elation LED range built in — KL Fresnel 8 FC, KL Panel, KL Profile FC, KL PAR FC, Fuze, …
- **Every built-in profile carries a stable device-type GUID** (`src/core/geraetetypIds.ts`, generated). `shopOrder.ts` used to say it plainly: whether the Source Four in the plan is the same article as the one in the store "is a claim this model cannot prove — it comes down to comparing strings". Now it can. A fixture handed to the cable planner resolves there to its catalogue entry instead of being matched on its name. A fixture you created yourself carries none, and that is the answer rather than a gap: there is no catalogue entry for it. Regenerate from the cable planner with `npm run katalog:uebernahme`.
- Built-in profiles carry the DMX modes their manufacturer's datasheet lists (ColorSource Fresnel V, COLORdash PAR H18 XIP, KL Panel, iFORTE LTX WB); a placed fixture with more than one mode is patched once you pick its mode in the properties
- LEE & Rosco CTO / CTB / frost gels
- Add your own custom fixture — or **let the AI pull the specs from a datasheet** (paste the text, it fills the photometric/beam/power fields and shows where each value came from so you can check it)

### 🗄️ Device library (devices.zumpelars.de)
- **Settings → Device library**: server address (default `https://devices.zumpelars.de`, changeable, one click back to the default), sign-in with email or username and password, second step for accounts with two-factor sign-in, sign-out, and links to create an account or reset the password — accounts are created on the website, not in the app
- Synced fixture profiles appear in the fixture library as their own **read-only group** with status (verified / confirmed / unconfirmed / disputed), number of confirmations and a link to the entry. Sync is incremental (`latestSeq`); entries the library hides or removes disappear locally; every profile passes the planner's profile check first, and entries that fail are counted and listed under Settings instead of being shown half-filled
- **Your own fixtures go up automatically.** With *Upload own fixtures automatically* on (the default once you are signed in), every custom fixture of the open project is uploaded at start and a moment after you add or change one. Only what changed since the last upload goes up (a fingerprint per profile is kept on this computer); a profile the library rejected is not re-sent until you change it. If the library already has the manufacturer and model, your profile becomes that device's next version instead of a duplicate. Moderation stays
- The library reports each upload's moderation state (awaiting or approved), even when nothing changed. Unchanged fixtures that are still awaiting moderation go along on the next automatic run, so a fixture switches to *live* once a moderator approves it
- **Sync now** uploads first, then pulls updates from the library; *Reload everything* does the same with a full download
- Each custom fixture shows where it stands — not uploaded yet, changed since the last upload, needs a datasheet link, awaiting moderation, live, in sync, rejected (with the library's findings) — in the sidebar and in **Upload to device library…** (sidebar footer), where you can add the datasheet link and upload a single fixture. The link is stored on the fixture (*Datasheet link* in the fixture editor); without it the library accepts nothing
- If the community guidelines have changed, the app links to `<server>/guidelines` to accept the new version
- The synced profiles are cached on this computer, separate from the project. A fixture from the library enters a project only when it is placed, as a copy like any other, so the plan stays readable offline
- **The library keeps working without the server** (the shared offline contract of all planners, `syncFrom` in the client). The cache changes only on a successful answer: offline, a timeout (15 s per request, 2 min per upload batch), a server error, an expired sign-in and signing out all leave the last synced devices in place. If the server reports a lower `latestSeq` than remembered (set up anew, backup restored), everything is downloaded again and replaces the cache; if that server has no devices at all, the app says so and keeps your devices instead of emptying the library. The same holds for *Reload everything*
- The sign-in token is stored encrypted with Electron `safeStorage` in the desktop app (in `localStorage` in the web build) — never in the project, never in a log. Where the system offers no secure storage, the sign-in lasts until the app is closed. Embedded in another app, the host can hand in its own keychain (`deviceLibraryToken` on the host adapter, see [INTEGRATION.md](INTEGRATION.md))
- **The built-in catalogue** is published by `npm run library:publish` with a library API key (`DEVICE_LIBRARY_KEY=dlk_…`, optional `DEVICE_LIBRARY_URL`) and by `.github/workflows/library-publish.yml` on every push to `main` that touches the catalogue, or by hand. Only profiles with a `datasheetUrl` go up; the others are listed as the work list. 74 of the 84 built-in profiles carry a **datasheet link** (`datasheetUrl`, the PDF the numbers were read from) and 48 also carry a **product page** (`manufacturerUrl`) — two different things, kept side by side rather than in one field, because a field that is sometimes a PDF and sometimes a marketing page does not tell you what you are getting. Ten profiles carry neither, and that is a statement rather than an omission: seven are generic types with no manufacturer, and three (Cameo OPUS H5, Clay Paky Mythos 2, Chauvet Rogue R2 Spot) no longer have a product page at all — the Chauvet one because the catalogue name is wrong, the manufacturer lists R2E and R2X. `npm run library:check` rejects any catalogue link outside the manufacturer's domain. Without the secret the run only checks and lists, and succeeds
- Another server address has to be allowed by the content security policy in `index.html`; the settings say so instead of failing as "offline". Changing the address signs out. Each server address has its own cache: a server used for the first time starts empty, and switching back to a previous address brings its devices back. A cache from an older version is read as the cache of its server

**Facet format `planners.light`.** The library entry for this planner is the planner's **native fixture profile** — a `Fixture` from `src/types.ts` exactly as the fixture editor saves it: photometry, beam, optics, colour, `dmxModes` (with `origin`/`evidence`) `specSource` (datasheet evidence per field) and `datasheetUrl`, which is also sent as the core's `sourceUrl` (an imported profile without its own link falls back to `sourceUrl`). The local `id` is not sent (the server drops it anyway); an imported profile gets the stable id `devlib:<slug>`. Manufacturer and name come from the library's shared core (`manufacturer`, `model`); wattage and weight from the facet, falling back to `powerWatts`/`weightKg`. The core category is `Lighting`; the planner's own category stays in the facet. Uploading and importing use the same functions in `src/core/deviceLibrary.ts`, and `npm run library:check` holds the round trip, the upload rules and the wiring. The client `src/core/deviceLibraryClient.ts` is an unchanged copy from `larszu/av-device-library`; `npm run library:check` also drives the real store through offline, server error, empty server, reset, expired sign-in, sign-out and server switches.

### 📋 Patch & paperwork
- Auto-number the rig and auto-patch DMX (universe / address, footprint-aware, with clash detection)
- **Operating modes decide the footprint**: a moving head occupies a different number of channels per mode, so the mode is part of the fixture and the patch follows it. A device whose mode has not been chosen gets *no* address and says so — an unknown footprint is not a footprint of zero, and a single channel count out of place shifts every address after it. Each channel count carries where it came from (device, console patch, GDTF, by hand, estimate); a count carried over from the old single-number field counts as an estimate until someone confirms it
- Equipment list, instrument schedule and an electrical-load summary (kW, A per phase, 16 A circuits) — export to CSV
- Trusses / hanging positions you can draw and label
- **Return from the console**: load the desk's patch export (CSV/TSV) and hold it against the plan — re-addressed, renamed, retyped, only-on-the-desk, only-in-the-plan. One-way on purpose: nothing is written back, because the plan carries the intent and the desk the state after load-in
- **Fixture groups that survive the handover**: name a group, print the group sheet (CSV) with channel, unit, type and position — MVR has no group entity, so the export says so instead of letting you find out at the console. The export dialog counts what stays behind or is missing — DMX addresses, channels, trusses, GDTF files, housing rotation of conventional fixtures, changed unit labels, groups, gels, circuits, cables and notes — computed rather than remembered. Zoom, dimming and barn door settings are not in the file either
- **Exchange files that do not break on a rename**: the `.mvr` is reproducible — the same rig exports to the same bytes, and every fixture keeps its UUID across saves, reloads and machines, so a re-import is an update instead of a duplication. Two fixture types can never share a GDTF file name, and where their names collide only in characters a file name cannot carry, the export says so
- **MVR scene the right way round**: the `.mvr` is right-handed with z up, in millimetres, as the MVR 1.6 specification asks. The plan's y axis runs down the page, so the file carries −y: upstage has the larger y, and left stays left for the audience. A conventional fixture's beam (−z of its matrix) passes through its focus point on the floor. **A moving head keeps its base as it hangs**, turned by its housing rotation, and names its focus point (`Focus`), so pan and tilt from the console start from the right place. The file names each fixture type but holds no `.gdtf` files; the export dialog says so. Import into other programs has not been tested there, only against the specification. **Files with `providerVersion="1.0"` hold a mirror image of the stage, files with `1.1` tilt the whole moving head towards its focus point; new files say `1.2`.** UUIDs have not changed, so when you re-import into a project that already holds an old file, the fixtures jump to the other side. That is the correction, not a new error: check anything you placed or focused by hand against the mirrored rig
- **What an `.mvr` says about a fixture**: unit label and type as its name, fixture ID, unit number, purpose (`Function`), DMX address and type. **A fixture without a complete DMX address has none in the file**, and the export dialog counts these fixtures. For a conventional fixture on a dimmer, enter the address of the dimmer if the other program should know it. MVR counts universes from 1 and addresses from 1 to 512, so an address on Art-Net universe 0 stays out of the file as well: patch such fixtures in the other program. The fixture ID is the channel number. MVR requires one, so fixtures without a channel get free numbers after the highest channel in the plan, and so do fixtures whose channel is not a whole number. These numbers can change with the next export; give out channels before you work with the file elsewhere. Channels you gave out twice stay as they are. MVR wants a whole number as unit number, so `F1` arrives as `1` and keeps `F1` in the name; without a unit number, or without a single clear number in it, the file says `0`. **Do not trust these numbers in a file exported with v4.3.2 or older.** Where the address or the channel was missing, it holds the fixture's place in the list. The same goes for the address of every fixture on a dimmer and of every fixture whose DMX mode had not been chosen, even if you had entered one. A missing unit number became the fixture ID. The DMX mode is named only when it came from a GDTF file, otherwise the file says `Default`
- **Merge two copies that drifted apart**: pick the version both sides started from, load the other `.avplan`, and walk a three-way change list — added, deleted, changed, conflict. Nothing is applied without a choice, whole objects are taken rather than fields, and where the deleted-on-one-side-changed-on-the-other case appears it is a conflict, never a silent delete
- **Pre-flight check before anything is hung**: overlapping DMX, duplicate channels, electronics patched as a dimmer load, missing channel or unit numbers — and, unusually, a verdict that includes *cannot be judged*. A plan whose load figures rest on missing weights is not ready; it is unanswered, and the report says which findings rest on assumptions

### 🎛️ Live from the console (DMX input)
- **Drive the plan from a console or lighting software** over Art-Net or sACN (E1.31), under **Tools → DMX input** — grandMA, Eos, QLC+, Chamsys, any Art-Net node. Each fixture is read at its patched universe and address; dimmer, colour mix (RGB/W/A/L/UV, CMY, colour wheel), CCT, zoom, shutter open/closed and pan/tilt act on the 2D plan, the heatmap and the 3D/render view. Nothing is sent back — the planner only listens
- **Channel layout per DMX mode**: which channel is the dimmer, which the pan fine byte, which physical range (degrees, kelvin) the channel spans. Edited under the mode in the fixture editor and the properties panel, with templates (dimmer, RGBW, moving head …) and warnings for channels beyond the mode or assigned twice. A single-channel mode without a layout is read as a dimmer; anything else without a layout is reported, not guessed
- **GDTF import**: a `.gdtf` file brings every mode with its full layout — 16-bit channels, pan/tilt/zoom/CTC ranges, shutter open/closed ranges, colour-wheel slot colours, every cell of a pixel fixture with its own channels — and, in the fixture editor, beam and field angle, luminous flux, power, colour temperature and weight. Channels on a second DMX break, modes whose channel count cannot be read and colour wheels without slot colours are listed, not dropped silently. A file that is cut off or damaged is refused with a message instead of being read halfway: the checksum in the `.gdtf` has to match, and every tag has to be closed where it belongs
- Several sources on one universe merge like a node does: highest sACN priority wins, equal priorities mix HTP, a source silent for 2.5 s drops out. Art-Net numbering is selectable (plan universe 1 = Art-Net 0 or 1)
- The live state is derived, never saved by itself: **Record as scene** keeps it as a scene, **Write into plan** takes intensity, colour, CCT, zoom and the pan/tilt focus over (one undo step). Mixed colours can also be set by hand in the properties panel
- Needs the desktop app — a browser cannot open UDP ports. `npm run dmx:send -- artnet 1` (or `sacn 1`) sends a moving test signal when no console is at hand
- Known simplifications: colour brightness follows the strongest component of the mix, not the emitters' real flux; strobe is shown as open; pan 0 points along the housing rotation and tilt 0 straight down, beyond 85° the aim is clamped

### 🎬 Auto-place helpers
- One-click 3-point lighting around a person
- "Fill an area evenly" generator for a stage or podium
- Useful starting points — you'll still want to nudge things by hand

### 💾 Save / open · export
- One project file with everything in it — fixtures, trusses, and the calibrated building plan — in local storage, no cloud
- **Central project number.** In the desktop app, a project file that lies in a folder (or below one) with a `.lzm-projekt.json` marker gets the number in it (`2026_NNN`; the old `P2026-NNN` is still read) as *Project no.* when you open or save it. It shows before the project name in the header and in the plot title block. An existing entry is never overwritten, and no network is needed; in the browser the field is typed in by hand (*Save project*).
- File menu with undo / redo, and export of the current view as PNG, JPG or PDF
- **Images from 3D and Render** in the size you choose: like the window, twice as large, 4K or any width and height. The scene is rendered at that size, not scaled up. A title line with project, view, date and version can go below the image, and several placed cameras can be exported at once as a ZIP file
- **Print the light plot as PDF on a real sheet** — A4 to A0+, portrait or landscape, margin, optional title block with legend and scale bar. The plan is placed centred and never distorted, so the scale bar on it stays true. "Original" keeps the old behaviour: the page is as large as the drawing.
- Every list you can export as CSV is also available as a typeset PDF (searchable text, not a photo of a table). Lists, sheets and check results come in the language of the interface; the number that identifies a printed version does not depend on it

---

### 🌓 Interface: light and dark

- Light and dark theme, switchable in the header: **Auto · Light · Dark**
  (Auto follows the operating system; the choice is remembered). The same
  switch is in *Settings*.
- Neutral surfaces (warm off-white / anthracite), the brand blue only as an
  accent; rounded cards, pill buttons, glass header, Public Sans shipped
  locally. Values follow the Lars Zumpe Medienproduktion design contract
  2026-10 (ADR-007 in the planner suite) and are checked by `brand:check`.
- The plan background, grid and rulers follow the theme. Light colours,
  beams and fixture symbols keep their colours, and the 3D scene stays a lit
  stage in both themes.

## 🚀 Getting started

Download the latest release from the [Releases page](https://github.com/larszu/light-planner/releases) — pick the installer or portable build for your platform.

Or run from source:

```bash
npm install
npm run dev          # web preview in the browser
npm run electron:dev # the actual desktop app
npm run ios:sync     # build + Capacitor sync for the iPhone/iPad app (macOS, Xcode)
npm run ios:open     # open the Xcode project
```

The dev server binds a fixed port with `strictPort` — the LZ Planner Suite
looks for the lighting planner there when it embeds it, so a port that quietly
moves would leave the shell pointing at nothing. The number lives in
`vite.config.ts` and nowhere else: the headless scripts under `scripts/` read
it from there via `scripts/dev-server.mjs`, and `npm run devport:check` fails
the build if any file names a different one. Pass a base URL as the first
argument to point a script somewhere else.

---

## 🧪 Tech

Electron · React · TypeScript · Three.js · Vite · electron-builder.

**Source language:** `en`. The English string in `t('key', 'English text')` is
the source text — it is what appears when a key has no translation, so it is
the text a contributor writes first. Translations live under `src/i18n/`, one
file per language (`de.ts` today).

**Decided on 2026-09-09 (E-28), and it replaces E-17/E-20:** *every* repository
in the suite is English-source. German is the first translation; further
languages of the target audience follow. Before E-28 the source language was a
property of each repository — this one and `cable-planner` were German-source —
which meant a German-only contributor and an English-only one wrote in
different places depending on the repo.

Adding a language touches no logic: drop a `src/i18n/<code>.ts` next to `de.ts`,
register it in `src/i18n/index.ts`, done. `npm run lang:check` measures the
fallbacks, fails on any line in the other language, and separately counts
visible text that was never wrapped at all. It also reads every string in
`src/`, including the calculation modules in `src/core/`: those take the
translator as their last argument (`src/core/text.ts`) instead of returning
fixed text. The machine-readable copy of this
declaration sits in `package.json` under `avplan.sourceLanguage`.

**Checks that read source code.** A script under `scripts/` never names a file
in `src/`. It asks `scripts/lib/sources.mjs` for an area, for example
`quelltext('listen')`, and that file knows where the area lives. When you move
or split a file to a place the area does not list yet, add it there. Leave the
old file in place as a re-export, because the scripts import modules by that
path. A new component needs a line there too. `npm run sources:check` fails on
a fixed path, on a file without an area and on an area without files. It then
moves and splits every file in a temporary copy, twice in a row, plants
violations and expects each script to report them. That takes a few minutes;
`npm run sources:check -- stamp-check` limits this last part to one script.

**The app in a browser.** `npm run browser:check` builds the app and uses it:
it opens three sample plans through the menu, saves them again and compares
every field, reads the lux value under the pointer in 2D and in 3D, and compares
pictures of the 2D plan, the 3D view and the render mode with
`scripts/browser/soll/`. Any message in the console and any request to the
network fails the run. It has its own job in CI. The reference pictures come
from there: after an intended change, download the `browserlauf` attachment of
the failed job, look at the pictures and copy its `soll` folder. Locally the
script says which browser it needs. The scripts called `*-shots.mjs` only take
pictures to look at; they check nothing.

**App icon and logo.** The icon family lives in
[larszu/lz-icons](https://github.com/larszu/lz-icons) — `build/icon.*`,
`public/favicon.*`, `public/apple-touch-icon.png` and `public/icon*.png` are
copied from there (`python3 verteilen.py lz-light-planner`), never drawn or
re-rasterised here. The company logo files
under `public/brand/` are the outlines from the Brand Kit 2.0 — never retyped.
The header shows the signet without its tally dot, because the Save button
already carries the one red of that view.

**Data folder.** Release files are named `LZ-Light-Planner-*`. The packaged
app stores projects, stock and settings in the folder `Light Planner` under the
system's app-data directory; `electron/main.cjs` pins it independently of the
product name.

**Shared packages (ADR-015).** Code shared across the AV planners lives in
`av-planner-suite/packages/<name>` and arrives here as a character-identical
copy under `src/avplan/<name>/` with a `MANIFEST.json` (SHA-256 per file).
Today that is `@avplan/floorplan`: the floor-plan loader (images, PDF via
pdf.js passed in, drag & drop) and the venue-exchange schema (with the optional
room fields: ceiling, floor, walls, seating blocks, video walls). The package can
also read a plan as a drawing (vector PDF, DXF, scale, walls, rooms); Light does
not use that part yet, and the build leaves it out. The second one is `@avplan/scene3d`,
from which the Render view takes its haze beams (raymarched, now entering the
cone exactly, without grain, with slowly drifting uneven haze), the sky and
sun position (`Himmel`, `sonnenstand`; also the source of the heat-map's
daylight), the built people (`erzeugeMensch`) and the GLB person loader with
the seated pose. The light scale shared by spotlights and daylight is
explained in `src/core/daylightRender.ts`. The beam density still follows the dimmer,
as before. **Do not edit
the copy** — change the package in the suite and run
`npm run pakete:verteilen -- --planer lz-light-planner` there (`=<folder>` after the
name for a checkout in another place). `npm run kopien:check` recomputes every hash and fails on a changed or
unlisted file.

---

## 📚 Documentation

- [`INTEGRATION.md`](INTEGRATION.md) — how the lighting planner is structured
- [`docs/ios.md`](docs/ios.md) — the iPhone and iPad app (Capacitor): what it can do on the phone, where exports go, how to build it, and what signing and TestFlight would cost
- [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) — Wissensstand: Entscheidungen, Verifikation, offene Punkte (aus Issues, PRs, Doku)
  for embedding in a host app (Cable-Planner), and exactly what is done versus
  what remains.

`npm run docs:check` fails the build if a Markdown document is not reachable by
links from an entry page. `INTEGRATION.md` was orphaned until 2026-09-04.

---

## ⚠️ Status

Early. Things will change. Use it for sketches, not for paperwork you have to hand in.

---

## 👤 Author

**Lars Zumpe**

---

## ❤️ Coffee?

<p>
  <a href="https://paypal.me/larszumpe">
    <img src="https://img.shields.io/badge/PayPal-larszumpe-00457C?logo=paypal&logoColor=white" alt="Donate via PayPal" />
  </a>
</p>

Totally optional — the app stays free to use. It is proprietary software, not open source.

---

## 📄 License

Proprietär — © 2026 Lars Zumpe, alle Rechte vorbehalten. Nutzung der veröffentlichten Builds ist kostenlos; Weiterverbreitung und abgeleitete Werke sind es nicht. Siehe [LICENSE](LICENSE).
