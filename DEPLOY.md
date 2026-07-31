# Deploy guide

Start to finish, for the common setup: **an Android phone that should be
findable, and an iPhone doing the finding.** Nothing gets installed on the
iPhone and nothing costs money.

Roughly 45 minutes, most of it waiting for the Android build.

You need a computer with [Node.js](https://nodejs.org) installed (any recent
version). Check with:

```bash
node --version
```

---

## Step 1 — Get the code

```bash
git clone https://github.com/scimichi/Person-finder.git
cd Person-finder
git checkout claude/location-tracking-app-4k3i6q
npm install
```

---

## Step 2 — Supabase (the backend, free)

1. Go to [supabase.com](https://supabase.com) → **Start your project** → sign in
   with GitHub.
2. **New project.** Name it anything. Pick a region near you. Set a database
   password and save it somewhere — you won't need it often, but you can't
   recover it.
3. Wait ~2 minutes for it to spin up.
4. Left sidebar → **SQL Editor** → **New query**. Open
   `supabase/migrations/20260101000000_init.sql` from the repo, copy the whole
   file, paste it in, hit **Run**. You should see *Success. No rows returned*.
5. Left sidebar → **Authentication** → **Sign In / Providers** → **Email**.
   Turn **Confirm email** *off* and save. (Otherwise every signup waits on a
   confirmation email, which is a nuisance while you're setting this up. Turn it
   back on later if you like.)
6. Left sidebar → **Project Settings** → **Data API**. Copy two things:
   - **Project URL** — looks like `https://abcdefgh.supabase.co`
   - **anon public** key — a long string starting `eyJ...`

Keep those two values handy; both halves need them.

> The **anon** key is meant to be public — it ships inside every copy of the app.
> Row Level Security is what protects the data. Never use the **service_role**
> key anywhere in this project.

---

## Step 3 — Your web page (the iPhone half)

### 3a. Add your keys

Open `web/config.js` and replace the two placeholders:

```js
window.PF_CONFIG = {
  SUPABASE_URL: 'https://abcdefgh.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOi...',
};
```

Check it locally first:

```bash
npm run serve:web
```

Open <http://localhost:8080> — you should get the sign-in screen. (Add
`?demo=1` to see the whole interface running on fake data.) Stop it with
`Ctrl+C`.

### 3b. Publish it

```bash
git add web/config.js
git commit -m "Add my Supabase config"
git push
```

Then on GitHub: your repo → **Settings** → **Pages** → under *Build and
deployment* set **Source** to **`GitHub Actions`**. There is no branch or folder
to choose.

> Pages' "deploy from a branch" mode can only serve the repository root or
> `/docs` — it cannot be pointed at `web/`. The `Deploy web page` workflow
> publishes that folder instead, and re-runs whenever `web/` changes.

Then run it once: **Actions** → **Deploy web page** → **Run workflow**. Under a
minute later the run summary shows your URL:

```
https://scimichi.github.io/Person-finder/
```

> It must be **https**. Browsers block location access on plain http — and
> GitHub Pages is https by default, so this is only a problem if you self-host.

*(Prefer not to use GitHub Pages? Drag the `web` folder onto
[app.netlify.com/drop](https://app.netlify.com/drop) — same result, no config.)*

### 3c. Put it on your home screen

On the iPhone, open that URL **in Safari** (not Chrome — only Safari can install
web apps on iOS):

1. Tap the **Share** button (square with an arrow).
2. Scroll down → **Add to Home Screen** → **Add**.

You now have an icon that opens full screen with no browser chrome.

### 3d. Make your account

Open it → **Create one** → your name, email, password → **Create account**.

You're in. The map is empty — that's expected, you haven't added her yet.

---

## Step 4 — Her Android app

### 4a. Expo account

Free, no card required.

```bash
npm install -g eas-cli
eas login
```

If you don't have an Expo account, make one at
[expo.dev/signup](https://expo.dev/signup) first.

### 4b. Put your keys into the build

EAS builds on their servers, and your `.env` file is deliberately not uploaded
(it's gitignored). So the keys go in `eas.json` instead.

Open `eas.json` and fill in the **`preview`** profile:

```json
"preview": {
  "distribution": "internal",
  "env": {
    "EXPO_PUBLIC_SUPABASE_URL": "https://abcdefgh.supabase.co",
    "EXPO_PUBLIC_SUPABASE_ANON_KEY": "eyJhbGciOi..."
  },
  "android": { "buildType": "apk" }
}
```

> ⚠️ **Omit keys you don't have — never set them to `""`.** EAS rejects empty
> string values (*"is not allowed to be empty"*) and validates *every* profile
> in the file, not just the one you're building, so one stray `""` anywhere
> fails the build.

**Don't add the Google Maps keys at all.** She never opens the map — she's the
one being found. Her map screen will say *"Map not set up on this build"* and
everything else works normally. Skipping this avoids setting up a Google Cloud
billing account.

*(If you ever do want maps in the Android app, see step 3 of the main README.)*

### 4c. Build the APK

```bash
eas build --profile preview --platform android
```

First run asks a couple of questions — accept the defaults, and say **yes** when
it offers to generate a new Android keystore.

> Use `--profile preview`, not `development`. The development profile builds an
> app that only runs while your computer is serving it. `preview` produces a
> standalone APK that works on its own.

Takes 10–20 minutes on the free tier. When it finishes you get a URL like:

```
https://expo.dev/artifacts/eas/xxxxxxxx.apk
```

### 4d. Send it to her

**Just send her that link.** Text it, WhatsApp it, email it — whatever you
normally use. She opens it on her phone and it downloads.

(You can also run `eas build:list`, open the build, and use the QR code.)

### 4e. She installs it

Android blocks apps from outside the Play Store until told otherwise, so she'll
see a warning. This is normal for an app you built yourself.

1. Tap the downloaded file (or **Downloads** → the `.apk`).
2. *"For your security, your phone is not allowed to install unknown apps from
   this source"* → **Settings** → toggle **Allow from this source** → back.
3. **Install** → **Open**.

If Play Protect says *"Unsafe app blocked"*, tap **More details** → **Install
anyway**. It flags this because the app isn't Play-Store-signed, not because
anything is wrong with it.

---

## Step 5 — Connect the two

**On her phone:**

1. **Create an account** — her name, email, password.
2. **Settings** tab → turn on **Share my location**.
3. Android asks for location: choose **While using the app** first, then it asks
   again — choose **Allow all the time**. Both are required, in that order; that
   is Android's rule, not a bug.
4. Still on Settings, read her **Finder ID** — 7 characters like `K7M-2QP4`.
   She can tap it to copy, or use **Share my Finder ID** to text it to you.

**On your iPhone:**

5. Open your web app → **People** → **+ Add**.
6. Type her Finder ID (the dash doesn't matter) → **Send request**.

**Back on her phone:**

7. **People** tab → her request from you → **Allow**.

Done. She appears on your map within about 30 seconds, and stays there
permanently. You never add her again.

---

## Step 6 — Stop Android throttling her (important)

This is the single most common reason sharing goes stale after a day or two.
On her phone:

- **Settings → Apps → Person Finder → Battery** → set to **Unrestricted**
  (Samsung calls it *"Allow background activity"*).
- **Samsung** additionally: Settings → **Battery and device care** → **Battery**
  → **Background usage limits** → make sure Person Finder is *not* in *"Sleeping
  apps"* or *"Deep sleeping apps"*.
- **Xiaomi / Redmi / POCO**: Settings → Apps → Person Finder → **Autostart**
  on, and **Battery saver** → **No restrictions**.
- **OnePlus / Oppo / realme**: Settings → Battery → **Battery optimisation** →
  Person Finder → **Don't optimise**.

She'll see a permanent notification saying *"Sharing your location"*. That's
required by Android for any app using background location — it can't be hidden,
by this or any other app.

---

## Checking it works

- Her phone shows the **"Sharing your location"** notification.
- Her Settings screen shows four green ticks.
- Your map shows her with a green dot and a recent timestamp.

To be sure it survives a locked screen: have her lock the phone and walk to the
end of the street. Her marker should move within a minute or so.

---

## When something's wrong

**Her app crashes instantly on opening**
The keys didn't make it into the build. Check the `preview` profile in
`eas.json` has both Supabase values filled in, then rebuild. Editing `.env`
does nothing for EAS builds.

**"No one has that Finder ID"**
Codes never contain the letters **O**, **I**, **L** or **U** — if you see one,
it's a zero or a one. The app corrects this automatically, so more likely a
character was misread. Have her use **Share my Finder ID** instead of reading it
aloud.

**She's stuck on "Waiting for first location"**
She hasn't finished the permission flow. Her Settings screen should show four
ticks; if *"Allow all the time"* is missing, tap **Open Settings** from the
warning banner and set Location to **Allow all the time**.

**She was live, now she's greyed out**
Phone off, no signal, or Android throttled the app — do Step 6. Anything older
than 15 minutes greys out deliberately rather than pretending to be current.

**Your web page won't load after an edit**
It's a PWA and caches itself. Close it fully and reopen, or open the URL in
Safari and pull down to refresh.

**GitHub Pages shows a 404**
Check **Settings → Pages → Source** is set to `GitHub Actions` (not "Deploy
from a branch"), and that the `Deploy web page` workflow has run green at least
once.

---

## Later

- **Changing the app** — edit, then `eas build --profile preview --platform
  android` again and send her the new link. She installs it over the top; her
  account and connections are untouched.
- **Changing the web page** — edit, commit, push. GitHub Pages redeploys within
  a minute.
- **Adding more people** — same flow, any number. Everyone gets their own Finder
  ID.
- **Stopping** — either of you can end it any time: **People** → **Stop**. She
  can also switch sharing off entirely from her Settings, which hides her last
  known position too, not just future ones.
