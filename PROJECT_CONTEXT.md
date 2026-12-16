# PROJECT_CONTEXT – lz-light-planner
Stand 2026-12-16 · erzeugt aus Issues, PRs, Doku, git log, Memory (keine Chats) · Verifikationsstatus je Punkt: getestet / nur gebaut / unklar

## Zweck, Zielgruppe, Reife, Version
- Schneller Lichtplaner für Bühne und Event: Leuchten mit echten DMX-Modi, Traversen, Zielpunkte auf 2D-Plan, 3D-Vorschau und Render; offline, macOS und Windows; Electron + React + Three.js (README, gh repo view). Bewusst kein Ersatz für Vectorworks oder Capture (README).
- Öffentliches Repo, proprietäre Lizenz, README-Badge "status early" (README).
- Version: neuester Release v4.3.1 vom 2026-12-16 (gh release). Läuft auch als Modul (iframe) in der lz-planner-suite (INTEGRATION.md, ADR-006).
- Funktionen laut README und PRs: Grundriss-Import (JPG/PNG/WebP/PDF, Maßstab kalibrieren, Drag and Drop, PR #141), Gerätebibliothek mit Upload und Katalogabgleich (PR #130, #131), DMX-Kanalbelegung, GDTF-Import, Art-Net/sACN-Eingang (PR #138), Lichtplan-PDF A4 bis A0+ (PR #128), Hängepunktliste Rigging (#160), Hell/Dunkel (PR #144), Projektnummer aus `.lzm-projekt.json` (#191, PR #192).

## Entscheidungen (Datum, Quelle, wer: Nutzer/KI)
- 2026-09-07 ADR-006 der Suite: Planer bleiben getrennte Repos, die Suite bettet als iframe ein; der Merge in den cable-planner ist nicht der Weg (INTEGRATION.md; Entscheidung Nutzer, Ausarbeitung KI).
- 2026-09-28 Umbenennung in "LZ Light Planner" mit neuem Icon und Firmenlogo (PR #140; Memory: light-planner-umbenannt; Nutzer).
- 2026-09-28 Gerätebibliothek arbeitet offline weiter (PR #135); Gerätetyp-Id je Leuchte (PR #136, Suite-Katalog ADR-002).
- 2026-10-14 Design-Umstellung Hell/Dunkel nach Design-Vertrag 2026-10 (PR #144; Memory: design-umstellung-2026-10; Nutzer).
- 2026-10-14 Personen-Scan wegen fehlender Lizenz entfernt, Menschen aus @avplan/scene3d (PR #146, #147; KI/Nutzer, Grund Lizenz).
- 2026-12-09 Kamera, Optik und Strom gehören nicht hierher: #161, #165, #166 geschlossen "not planned", verwiesen auf cable-planner (#1364, #1458, #1459) und multicam-planner (#289); der Lichtplaner nutzt die Optik später (#179), rechnet Last nicht doppelt (#164) (Issue-Kommentare).
- 2026-12-09 Konzept-Vergleich mit CamCad Design: nur Konzepte, keine Daten, Preise, Assets (#178).
- 2026-12-16 Projektnummer P2026-NNN aus Marker übernehmen (#191; Nutzer-Auftrag).
- Ideenquelle KaveLight: nur Konzepte übernehmen, keine Daten oder Assets (Memory: kavelight-als-ideenquelle).

## Abgelehnt oder verworfen (mit Grund)
- Stromverteilung als Objekte im Plan (#161): gehört in den cable-planner, sonst doppelte Rechnung.
- Kamera mit Sensorformat/Objektiv und Blick durchs Objektiv (#165, #166): gehört in den multicam-planner; keine zweite Optik hier (#179).
- Generische Referenz-Scheinwerfer (178 Stück) wieder entfernt, weil nicht datenblattbelegt (Commit bfeb08e, 2026-09-12).
- Personen-Scan (Lizenz, PR #146).
- Merge in den cable-planner als Arbeitsweg (INTEGRATION.md).

## Bekannte Bugs und Grenzen
- Datenblatt-Links nur für 74 von 84 Profilen, 10 ohne (docs der Suite adr-stand; PR #132/#133, Stand 2026-09-19).
- Katalogwerte teils Schätzwerte, nach Datenblatt korrigiert (~34 Korrekturen, Commit c1c762c); Rest unbelegt.
- Kein Strom- und kein Kamerabau im Plan (siehe Abgelehnt).
- Offene Dependabot-PRs #184 bis #190 (vite, electron u. a.), nicht gemergt.
- Fehlerbehebung Projektdatei öffnen scheiterte bei jeder Datei: behoben in PR #137.

## Verifikationsstand je Kernfunktion
| Funktion | Stand | Beleg |
| --- | --- | --- |
| Build, Lint, Tests auf main | getestet (CI grün) | gh run list: CI success 2026-12-16, Commit b22b53c |
| Pages-Deploy | getestet | Deploy Web success 2026-12-16 |
| Projektnummer-Marker | nur gebaut mit Tests im PR | PR #192 |
| DMX/GDTF/Art-Net/sACN | nur gebaut, Praxistest an Hardware unbelegt | PR #138 |
| PDF-Plot A4 bis A0+ | nur gebaut | PR #128 |
| Fixture-Katalog 84 Profile | gegen Datenblätter geprüft, 10 ohne Link | Commit c1c762c, PR #132 |
| Release-Installer (dmg/exe) | unklar, Release-Workflow vorhanden | release.yml, v4.3.1 |
| Handy/390 px Bedienbarkeit | gebaut | PR #127 |

## Abhängigkeiten zu anderen LZ-Repos
- lz-planner-suite: vendort diesen Planer (Quelle bleibt dieses Repo), Pakete @avplan/scene3d, @avplan/floorplan, @avplan/ui (PR #141, #145, #148).
- cable-planner: Strom, Verteiler, Kabelwege (#161, #164).
- lz-multicam-planner: Kamera-Optik (#179, multicam#289).
- devices.zumpelars.de: Gerätebibliothek (PR #130).
- lzm-operations: Projektmarker (#191).

## Offene Punkte (Issues)
Rund 30 offen, u. a.: #183 Räume und Requisiten aus Scans/3D-Dateien · #182 Lichtabläufe als Storyboard/MP4 · #181 HDRI und Referenzfoto · #180 Dauerlicht mit IES · #179 Optik aus multicam nutzen · #178 CamCad-Analyse · #177 Zielen mit zwei Klicks · #176 Plan ohne Installation ansehen · #175 Leuchtenvergleich · #174 Web-Rechner · #173 Bilder aus 3D · #172 eigene 3D-Modelle · #171 Filmleuchten · #170 Mehrleuchten-Rahmen · #169 DXF-Import · #168 Hebebühnen · #167 Stative · #164 Last nicht doppelt rechnen · #159 Spektrometer · #158 Cues auf Timecode · #157 Betriebsarten · #156 Haze · #155 Live-Bedienteil · #154 Leuchten angleichen · #153 Cueliste · #152 Belichtungsmesser · #151 Gels · #150 Zubehör-Graph · #149 Lichtleistung durch Optik. Dazu 7 Dependabot-PRs (#184 bis #190).

## Widersprüche Doku/Code
- package.json version 1.0.0, Release v4.3.1 (package.json, gh release).
- README nennt Pages-URL `larszu.github.io/light-planner/`, Repo-Homepage ist `.../lz-light-planner/` (README, gh repo view); README "Measured 2026-09-09" ist veraltet.
- INTEGRATION.md verifiziert gegen cable-planner v8.0.10, aktuell deutlich neuer (Memory: Releases cable v9.x).
- Kein CLAUDE.md im Repo, obwohl Suite-Regeln es erwarten (ls).
