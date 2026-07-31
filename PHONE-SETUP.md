# Setup from a phone only

No computer needed. Everything here happens in your phone's browser, and the
APK gets built by GitHub for you.

Budget about 40 minutes, most of it waiting for the build.

Use **Safari** (iPhone) or **Chrome** (Android) throughout. Where it says *tap*,
that's a real tap — nothing here needs typing commands.

Keep a notes app open. You'll collect **4 values** along the way:

| # | Value | Looks like |
|---|-------|-----------|
| 1 | Supabase Project URL | `https://abcdefgh.supabase.co` |
| 2 | Supabase anon key | `eyJhbGciOi...` (very long) |
| 3 | Expo access token | `xxxxxxxx-xxxx-...` |
| 4 | Expo project ID | `12345678-abcd-...` (a uuid) |

---

## Part 1 — Supabase (the backend)

**1.** Go to **supabase.com** → **Start your project** → **Continue with
GitHub** → **Authorize**.

**2.** Tap **New project**.
- Organization: pick the one it made for you
- Name: `person-finder`
- Database Password: tap **Generate a password**, then **Copy** it into your
  notes (you probably won't need it, but it can't be recovered)
- Region: whichever is nearest you
- Tap **Create new project**, then wait ~2 minutes

**3. Load the database structure.**

First copy the file:
- Open a new tab → go to
  `https://github.com/scimichi/Person-finder/blob/claude/location-tracking-app-4k3i6q/supabase/migrations/20260101000000_init.sql`
- Tap the **⋯** (or the copy icon) at the top-right of the file box →
  **Copy raw file**

Now back in the Supabase tab:
- Left menu (the **☰** icon) → **SQL Editor**
- Tap the big empty box, **paste**
- Tap **Run** (bottom right)
- You want *"Success. No rows returned"*

**4. Turn off email confirmation.**
- ☰ → **Authentication** → **Sign In / Providers** → **Email**
- Switch **Confirm email** *off* → **Save**

Without this, every signup waits on a confirmation email — a nuisance while
setting up. You can turn it back on later.

**5. Copy your two keys.**
- ☰ → **Project Settings** → **Data API**
- Copy **Project URL** → notes *(value 1)*
- Copy the **anon public** key → notes *(value 2)*

> The anon key is *meant* to be public — it ships inside the app. The database's
> security rules are what protect your data. Never copy the **service_role**
> key anywhere.

---

## Part 2 — Expo (builds the APK)

**6.** Go to **expo.dev** → **Sign Up** (free, no card).

**7. Make an access token.**
- Tap your avatar (top right) → **Account settings**
- Scroll to **Access tokens** → **Create token**
- Name it `github` → **Create**
- **Copy it now** into your notes *(value 3)* — it's shown only once

**8. Make a project.**
- Tap **Projects** → **Create a Project**
- Name/slug: `person-finder` → **Create**
- On the project page, copy the **ID** (a uuid) → notes *(value 4)*

---

## Part 3 — GitHub (glue it together)

**9. Add your four values as secrets.**

Go to
`https://github.com/scimichi/Person-finder/settings/secrets/actions`

Tap **New repository secret** and add these one at a time. Names must match
**exactly** — they're case-sensitive:

| Name | Value |
|---|---|
| `SUPABASE_URL` | value 1 |
| `SUPABASE_ANON_KEY` | value 2 |
| `EXPO_TOKEN` | value 3 |
| `EXPO_PROJECT_ID` | value 4 |

**10. Put your Supabase keys into the web page.**

Go to
`https://github.com/scimichi/Person-finder/blob/claude/location-tracking-app-4k3i6q/web/config.js`

- Tap the **pencil** icon to edit
- Replace `https://your-project-ref.supabase.co` with **value 1**
- Replace `your-anon-key` with **value 2**
- Keep the quotes and commas exactly as they are
- Tap **Commit changes...** → **Commit changes**

**11. Publish the web page.**

Go to
`https://github.com/scimichi/Person-finder/settings/pages`

Under **Build and deployment** → **Source**, choose **GitHub Actions**.

That's the whole setting — there's no branch or folder to pick.

> "Deploy from a branch" only ever offers the repository root or `/docs`, and
> the site lives in `web/`. The `Deploy web page` workflow publishes that folder
> directly, which is why the source has to be GitHub Actions.

Now run it once:

- Go to `https://github.com/scimichi/Person-finder/actions`
- Tap **Deploy web page** in the left sidebar
- **Run workflow** → **Run workflow**

It takes under a minute. When it's green, tap the run — the summary shows:

```
https://scimichi.github.io/Person-finder/
```

That's **your app**. Save it in your notes.

From now on it redeploys by itself whenever anything in `web/` changes.

---

## Part 4 — Build her APK

**12.** Go to
`https://github.com/scimichi/Person-finder/actions/workflows/build-android.yml`

- Tap **Run workflow**
- Leave the profile as **preview**
- Tap the green **Run workflow** button

**13.** Wait 10–20 minutes. Pull down to refresh; a yellow dot means running,
green tick means done. (You can close the tab — it keeps building.)

**14.** Tap the finished run. At the top of the summary is:

> ## Your APK is ready
> **[Tap here to download](...)**

Long-press that link → **Copy link**.

If it failed, the summary says why. Nearly always a mistyped secret name — check
step 9 and re-run.

---

## Part 5 — Set up your iPhone

**15.** In **Safari**, open your page from step 11.

**16.** Tap **Share** (the square with the arrow ↑) → scroll → **Add to Home
Screen** → **Add**.

You now have an app icon. Open it from there from now on.

**17.** Tap **Create one** → your name, email, a password (8+ characters) →
**Create account**.

You're in. The map is empty — correct, you haven't added her yet.

---

## Part 6 — Set up her Android

**18.** Send her the APK link you copied in step 14. Text, WhatsApp, email —
anything.

**19.** She taps the link → it downloads → she taps the downloaded file.

Android will object, because this app didn't come from the Play Store. Both
warnings are expected:

- *"For your security, your phone is not allowed to install unknown apps from
  this source"* → **Settings** → turn on **Allow from this source** → **←** back
  → **Install**
- Play Protect: *"Unsafe app blocked"* → **More details** → **Install anyway**

**20.** She opens it → **Create an account** → her name, email, password.

**21.** She taps **Settings** (bottom right) → turns on **Share my location**.

Android asks twice, and the order is forced:
- First: **While using the app**
- Then: **Allow all the time** ← this one matters; without it sharing stops when
  she locks the phone

**22.** On that same Settings screen is her **Finder ID** — 7 characters like
`K7M-2QP4`. She taps **Share my Finder ID** and sends it to you.

---

## Part 7 — Connect

**23.** On your iPhone app: **People** → **+ Add** → type her Finder ID → **Send
request**. (The dash doesn't matter, and it fixes O/0 and I/1 confusion itself.)

**24.** On her phone: **People** → your request → **Allow**.

**Done.** She appears on your map within about 30 seconds and stays there
permanently. You never add her again.

---

## Part 8 — Stop Android killing it (don't skip)

This is the number one reason this kind of app quietly stops working after a
day or two. On **her** phone:

**Settings → Apps → Person Finder → Battery → Unrestricted**

Then, depending on her phone:
- **Samsung**: Settings → Battery and device care → Battery → Background usage
  limits → make sure Person Finder is **not** in *Sleeping* or *Deep sleeping*
  apps
- **Xiaomi / Redmi / POCO**: Settings → Apps → Person Finder → **Autostart** on,
  and Battery saver → **No restrictions**
- **OnePlus / Oppo / realme**: Settings → Battery → Battery optimisation →
  Person Finder → **Don't optimise**

She'll have a permanent notification saying *"Sharing your location"*. Android
requires that for any app using background location — it can't be hidden by
this or any other app.

---

## Is it working?

- Her phone shows the **"Sharing your location"** notification
- Her Settings screen shows **four green ticks**
- Your map shows her with a **green dot** and a recent time

Real test: have her lock her phone and walk down the street. Her marker should
move within a minute.

---

## If something's wrong

**Her app closes the moment she opens it**
The Supabase secrets didn't reach the build. Check `SUPABASE_URL` and
`SUPABASE_ANON_KEY` in step 9 are spelled exactly right, then re-run step 12 and
send her the new link.

**Build failed: "project not found" or similar**
`EXPO_PROJECT_ID` doesn't match the project the token belongs to. Re-copy both
from expo.dev (steps 7–8).

**Build failed asking about a keystore**
Go to expo.dev → your project → **Credentials** → **Android** → **Build
Credentials** → **Set up a new keystore**, then re-run.

**Your web page shows "Not connected yet"**
`web/config.js` wasn't saved properly. Redo step 10 and check the quotes survived.

**GitHub Pages shows 404**
**Settings → Pages → Source** needs to be **GitHub Actions**, not "Deploy from
a branch". Set it, then re-run the **Deploy web page** workflow.

**"No one has that Finder ID"**
Codes never contain **O**, **I**, **L** or **U** — those are zeros and ones. Have
her use **Share my Finder ID** rather than reading it aloud.

**She's stuck on "Waiting for first location"**
She didn't get **Allow all the time**. Her Settings screen shows which tick is
missing; tap the warning banner → **Open Settings** → Location → **Allow all the
time**.

**She was live, now she's grey**
Phone off, no signal, or Android throttled it — do Part 8. Anything older than
15 minutes greys out on purpose rather than pretending to be current.

---

## Want to see it before doing any of this?

Open your Pages URL with `?demo=1` on the end:

```
https://scimichi.github.io/Person-finder/?demo=1
```

The whole interface runs on made-up people. Nothing is connected, nothing is
saved.
