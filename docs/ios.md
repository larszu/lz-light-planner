# iPhone and iPad app

The app is the same web app as in the browser and in the desktop app, wrapped
with [Capacitor](https://capacitorjs.com) (MIT) in `ios/`. There is no second
code base and no second feature set: what the browser build can do, the app can
do, minus what WKWebView does not offer.

**State:** builds in CI and starts on the iOS simulator (iPhone and iPad,
screenshots as an artifact of the `iOS` workflow). **Nothing is checked on real
hardware:** the 3D stage view's performance, sACN/Art-Net on a venue network,
and Stage Manager.

## What the app can do

| | iPhone | iPad | How |
|---|---|---|---|
| Plan, patch, groups, cues, power and cable lists | yes | yes | the same as in the browser |
| 3D stage view, plot | yes | yes | WebGL2 in WKWebView; the iOS workflow fails if the WebView has no WebGL2 |
| Open a floor plan, MVR, fixture library | yes | yes | the system file picker, including iCloud Drive |
| Export (project, plot, PDF, CSV, order list, MVR, inventory) | yes | yes | written to `Documents/` and then the iOS share sheet — see below |
| sACN / Art-Net live output (`dmx:send`) | no | no | needs raw UDP sockets; that is Electron's side, the buttons say so |
| Save straight back into the opened file | no | no | WKWebView has no File System Access API; every save is a new export |

Operation: the layout is the same as in the browser. The header scrolls sideways
on the iPhone instead of being cut off. Pinch zooms the plan, not the page.
Split View, Slide Over and Stage Manager are supported on the iPad
(`UIRequiresFullScreen` is false).

## Where exports end up

There is no download folder in an iOS app. Every export is written to the app's
`Documents/` folder and the iOS share sheet opens on top of it: from there it
goes to Files, Mail, AirDrop or any app that takes the type. `Documents/` is also
visible in the Files app under "On My iPhone → LZ Light Planner"
(`UIFileSharingEnabled`), so an export is not lost if the sheet is swiped away.

All of this sits in one place, `downloadBlob` in `src/utils/fileSave.ts`; the
browser and the desktop app keep the ordinary download, and Chromium still
offers the save-location picker first.

## Building

Requires a Mac with Xcode 26 or newer (Capacitor 8).

```bash
npm ci
npm run ios:sync      # vite build + cap sync ios
npm run ios:open      # opens ios/App/App.xcodeproj in Xcode
```

In Xcode pick target `App`, a simulator or a connected device, then Run. For your
own device choose the team under Signing & Capabilities. With a free Apple account
that works for your own devices only, and the app then runs for a few days.

The app icon and the launch image come from `public/favicon.svg`:
`npm run ios:bilder` (needs `rsvg-convert`, `brew install librsvg`). Only needed
when the mark or the brand colour changes; the images are in the repo.
The mark itself comes from [larszu/lz-icons](https://github.com/larszu/lz-icons)
and is only copied here, never redrawn.

CI: `.github/workflows/ios.yml` builds on `macos-26` without signing for the
simulator, starts the app on an iPhone and an iPad, and uploads screenshots and
the console. The console must carry the `[lzl-ios] … WebGL2 ja` line from
`src/native/ios.ts` — a screenshot on its own could also be the launch image.

## Signing and TestFlight: what Lars needs

This costs money and is therefore Lars' decision. Recommendation: TestFlight.
One Apple Developer Program membership (99 USD a year) covers every LZ app, so
this is decided once, not per planner.

1. **Apple Developer Program** — developer.apple.com/programs.
2. **Team ID** (10 characters, under Membership). Pick the team in Xcode under
   Signing & Capabilities; for CI it goes into the repo as the secret
   `APPLE_TEAM_ID`.
3. **App ID** `de.zumpelars.lightplanner` and the app "LZ Light Planner" in App
   Store Connect (platform iOS, one build for iPhone and iPad).
4. **Signing in CI.** An App Store Connect API key (Users and Access →
   Integrations → Team Keys, role "App Manager") is the least upkeep: Xcode then
   signs by itself (`-allowProvisioningUpdates` with
   `-authenticationKeyPath/-ID/-IssuerID`), and nobody maintains certificates by
   hand. Secrets: `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (the .p8 file,
   base64), `APPLE_TEAM_ID`.
5. **Upload** with `xcodebuild archive`, then `-exportArchive` (method App Store
   Connect, destination upload). Then invite the testers in TestFlight.

The upload workflow is not built, because without an account and secrets there
is nothing to check. Steps 4 and 5 are therefore untested.

Also needed before the App Store: privacy details (local network; no data is
collected), screenshots from real devices and a support URL.
