# Person Finder

Live location sharing between an iPhone and an Android phone.

Everyone gets a permanent 7-character **Finder ID**. You type someone's ID, they
tap **Allow** once, and from then on they're on your map — you never add them
again.

There are two front ends, both talking to the same Supabase project:

| | `web/` — browser | `app/` — native (Expo) |
|---|---|---|
| Viewing people on a map | ✅ | ✅ |
| Sharing your own location | only while the page is open | ✅ background, screen off |
| Install cost | none, it's a URL | free on Android; needs a $99/yr Apple account for iOS |

**If you don't want to pay Apple:** put the free Android app on the phone that
needs to be *found*, and use the web page on the iPhone that does the *finding*.
That covers the usual case completely — see [Setup B](#setup-b--no-apple-account).

### The common case: one person finds, one person is found

Tracking usually only needs to go one way — say an Android phone that should be
findable, and an iPhone doing the looking. Nothing has to be installed on the
iPhone at all:

| | Android (being found) | iPhone (doing the finding) |
|---|---|---|
| Installs | the free APK | nothing — a bookmarked web page |
| Costs | £0 | £0 |
| Does | shares location in the background | views the map |
| One-time setup | sign up, turn sharing on, tap **Allow** | sign up, type her Finder ID |

The web page never asks the viewer for location permission and never sends their
position — sharing from a browser is off by default and has to be switched on
deliberately. Only the Android phone broadcasts.

---

## How it works

```
   Your iPhone                  Supabase                 Mum's Android
  ┌───────────┐            ┌──────────────┐            ┌───────────┐
  │  map of   │◀── live ───│   Postgres   │◀── every ──│ background│
  │ your      │   updates  │  + Realtime  │   ~30s /   │  location │
  │ people    │            │  + RLS       │    40m     │  service  │
  └───────────┘            └──────────────┘            └───────────┘
```

- **Finder ID** — 7 characters from a Crockford base32 alphabet (no `I`, `L`,
  `O`, `U`). Typing `O` where a `0` belongs still finds the right person, so a
  code read out over the phone survives. ~34 billion combinations.
- **Consent** — adding someone creates a *pending* request. No coordinates move
  until they accept. Either side can end it at any time.
- **Background updates** — a foreground service on Android, `Always` location
  authorisation on iOS. Roughly every 30 seconds or 40 metres, batched by the OS
  when the screen is off.

### Why the browser can't do background sharing

`navigator.geolocation` only runs while the page is open and awake. Both iOS and
Android suspend background tabs within seconds of the screen locking, and no
amount of service-worker or wake-lock work changes that — the platforms
deliberately reserve background location for installed apps. So the web build
can *view* everyone perfectly, and can *send* your own position while you're
looking at it, but it cannot be the thing that keeps a phone findable in a
pocket. That's what the Android app is for.

### A deliberate design decision

This app cannot track someone silently, and that isn't an oversight:

- The person being tracked must tap **Allow** before any position is sent.
- Android shows a permanent notification while sharing is on; iOS shows the blue
  status-bar indicator. Both are required by the OS for background location —
  no app can hide them.
- Either side can revoke instantly, and pausing hides the **last known**
  position too, not just future ones.

Covert tracking is what gets apps removed from both stores, and neither platform
will let background location run invisibly regardless. Consent-visible is the
only version that actually keeps working on a real phone.

---

## Setup

Two walkthroughs, depending on what you're working from:

- **[PHONE-SETUP.md](PHONE-SETUP.md)** — no computer at all. Everything happens
  in a phone browser, and GitHub Actions builds the APK for you.
- **[DEPLOY.md](DEPLOY.md)** — from a computer, using the terminal.

The rest of this section is the reference version.

Everything starts with Supabase — both front ends need it. Google Maps keys are
optional: the web build uses OpenStreetMap, iOS falls back to Apple Maps, and an
Android build without a key shows an explanatory placeholder instead of the map
while location sharing keeps working normally.

### 1. Install

```bash
npm install
cp .env.example .env
```

### 2. Supabase

Create a free project at [supabase.com](https://supabase.com), then:

1. **SQL Editor** → paste the contents of
   `supabase/migrations/20260101000000_init.sql` → **Run**.
2. **Project Settings → Data API** → copy the **Project URL** and the **anon**
   key into `.env`.
3. **Authentication → Providers → Email** → turn **Confirm email** *off* while
   testing, so signups work without a round trip to the inbox.

> The anon key is meant to ship inside the app — Row Level Security is what
> protects the data. Never put the `service_role` key in `.env`.

If you use the Supabase CLI instead, `supabase db push` picks up the migration
automatically.

<a name="setup-b--no-apple-account"></a>
### Setup B — no Apple account

Skip Google Maps entirely. Two steps:

**Put the web viewer online.** Paste your Supabase URL and anon key into
`web/config.js`, then publish the `web/` folder. It's plain static files — no
build step:

- **GitHub Pages** — Settings → Pages → set **Source** to `GitHub Actions`,
  then run the `Deploy web page` workflow once. It publishes the `web/` folder
  and redeploys on every change to it. Your URL will be
  `https://<user>.github.io/Person-finder/`. (Pages' "deploy from a branch"
  option can only serve the repo root or `/docs`, which is why this goes
  through a workflow.)
- **Netlify / Vercel / Cloudflare Pages** — drag the `web/` folder onto their
  dashboard.

It must be served over **HTTPS**, or browsers will refuse to give the page
location access at all.

Then on the iPhone: open the URL in Safari → **Share** → **Add to Home Screen**.
It gets an icon and opens without browser chrome, so it behaves like an app.

To preview the interface before wiring up Supabase, add `?demo=1` to the URL —
it runs on sample data with no backend.

**Put the free app on the Android phone.** Follow step 4 below, Android only.
That phone is now findable with the screen off; the iPhone just opens the web
page.

The anon key in `web/config.js` is meant to be public — it's the same key that
ships inside every mobile app, and Row Level Security is what actually protects
the data. Never put the `service_role` key there.

### 3. Google Maps

*Native app only — skip this if you're doing Setup B.*


In the [Google Cloud console](https://console.cloud.google.com):

1. Create a project and enable **Maps SDK for Android** and **Maps SDK for iOS**.
2. Create two API keys and restrict each one:
   - Android key → restricted to the app's package name
     (`com.personfinder.app`) plus your signing certificate's SHA-1 fingerprint.
   - iOS key → restricted to the bundle identifier (`com.personfinder.app`).
3. Put both in `.env`.

Maps needs a billing account on the Google project, but the free monthly credit
covers personal use comfortably.

### 4. Build and install

Background location needs native code, so **Expo Go will not work** — you need a
development build.

```bash
npm install -g eas-cli
eas login
eas build --profile preview --platform android    # standalone APK
```

Fill in the `preview` profile's `env` block in `eas.json` first — EAS builds on
its own servers and does not upload your gitignored `.env`, so keys set there
will not reach the build.

Use `preview`, not `development`: the development profile produces a client that
only runs while your machine is serving JS over Metro. `preview` produces a
standalone APK that works on its own, which is what you send to someone else.

For live-reload development against a dev client:

```bash
eas build --profile development --platform android
npx expo start --dev-client
```

iOS builds need an Apple Developer account ($99/yr) to install on a physical
device — use the web viewer instead.

To build locally instead of on EAS:

```bash
npx expo prebuild --clean
npx expo run:android    # needs Android Studio
npx expo run:ios        # needs Xcode, macOS only
```

---

## Using it

**On her phone (Android app):** sign up → **Settings** → turn on **Share my
location** → choose **Allow all the time** when Android asks. Read her Finder ID
off the Settings screen.

**On your phone (web page or app):** sign up → **Add** → type her Finder ID →
she taps **Allow** on her phone → she's on your map, permanently.

Both front ends share one account system, so you can sign in to the web page and
the app with the same email and see the same people.

Android will offer to restrict background activity for the app after a while;
tell it not to, or updates get throttled. Battery optimisation settings on
Samsung and Xiaomi phones are usually the culprit when updates go stale.

---

## Tests

The schema — consent rules, RLS, the Finder ID alphabet — has a real test suite.
It stands up a throwaway Postgres, shims the few objects Supabase provides
(`auth.users`, `auth.uid()`, the realtime publication), applies the migration
unmodified, and asserts the security properties hold:

```bash
./supabase/tests/run.sh
```

Needs a local Postgres 15+ (the views use `security_invoker`). It covers, among
other things: a stranger reads zero locations, a pending request leaks nothing,
one user cannot forge another's position, revoking cuts access immediately, and
pausing hides the last known position.

The web viewer has its own suite. It drives a real Chromium at iPhone
dimensions, asserts the map markers, live counts, request flow, code
normalisation, dark mode and the unconfigured-build notice, and fails on any
console error. Screenshots land in `web/tests/screenshots/`:

```bash
npm run test:web
```

Typecheck and bundle checks:

```bash
npm run typecheck
npx expo export --platform android
```

To run the web viewer locally:

```bash
npm run serve:web        # then open http://localhost:8080/?demo=1
```

---

## Layout

```
web/                         browser viewer — static, no build step
  index.html app.js styles.css
  config.js                  your Supabase URL + anon key go here
  vendor/                    leaflet + supabase-js, vendored
  tests/ui.test.js           real-browser UI suite
app/                         screens (expo-router)
  (auth)/                    welcome, sign in, sign up
  (tabs)/                    map · people · settings
  person/[id].tsx            one person: map, trail, details
  add-person.tsx             Finder ID entry
src/
  lib/tracking.ts            background location task + permissions
  lib/supabase.ts            client, session persistence
  lib/api.ts                 typed calls to the RPCs and views
  state/                     auth + live people providers
  components/                buttons, cards, code input, map marker
  theme/                     palette, spacing, map styles
supabase/
  migrations/                schema, RLS, RPCs, views
  tests/                     schema test suite + runner
```

---

## Notes and limits

- **Battery** — `Accuracy.Balanced` (roughly a city block) rather than
  `Highest`, with deferred updates while the screen is off. Accurate enough for
  "where is she", a fraction of the drain.
- **Stale positions** — anything older than 15 minutes greys out rather than
  pretending it's live. The distinction between *paused*, *offline*, and *live*
  is shown everywhere, because a map that silently lies is worse than no map.
- **Trails** — a breadcrumb is kept at most every 2 minutes per person. There's
  no automatic cleanup; add a scheduled job to delete rows older than a few days
  if the table grows.
- **Push notifications** aren't wired up, so an incoming request is only visible
  as a badge when the app is opened. `expo-notifications` plus a database
  webhook would close that gap.
