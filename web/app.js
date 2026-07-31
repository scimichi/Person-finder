/* Person Finder — web viewer.
 *
 * Talks to the same Supabase project as the mobile app, so the same Finder IDs,
 * the same consent rules and the same Row Level Security apply. Nothing here is
 * trusted by the server.
 *
 * What this build can and cannot do:
 *   - viewing people on a map: fully supported
 *   - broadcasting your own location: only while this page is open and awake.
 *     Browsers suspend background tabs, so there is no way around that. The
 *     Android app is what keeps sharing alive with the screen off.
 */

'use strict';

/* ────────────────────────────────────────────────────────────── setup ── */

const DEMO = new URLSearchParams(location.search).has('demo');
const STALE_AFTER_MS = 15 * 60 * 1000;
const POLL_MS = 45_000;

const cfg = window.PF_CONFIG || {};

/**
 * The Supabase dashboard shows several URLs on one page, and the REST endpoint
 * (`…/rest/v1/`) is the one people reach for. supabase-js wants the bare
 * project URL and appends its own paths, so the wrong one fails with an error
 * that points nowhere near the cause. Trim it back rather than making that
 * someone else's problem.
 */
function normalizeSupabaseUrl(raw) {
  return String(raw || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(rest|auth|storage|realtime|functions)\/v\d+$/, '')
    .replace(/\/+$/, '');
}

const SUPABASE_URL = normalizeSupabaseUrl(cfg.SUPABASE_URL);
const SUPABASE_ANON_KEY = String(cfg.SUPABASE_ANON_KEY || '').trim();

const configured =
  SUPABASE_URL &&
  SUPABASE_ANON_KEY &&
  !SUPABASE_URL.includes('your-project-ref') &&
  !SUPABASE_ANON_KEY.includes('your-anon-key');

const sb =
  !DEMO && configured
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
        realtime: { params: { eventsPerSecond: 4 } },
      })
    : null;

/* Whether THIS browser acts as a sender.
 *
 * Deliberately per-device and default-off. Most people open the web page only
 * to look at someone else; auto-starting a location watch just because the
 * account permits sharing would prompt a viewer for a permission they never
 * asked for, and start uploading their position if they tapped through it.
 * Background sharing is the installed app's job anyway.
 */
const WEB_SHARE_KEY = 'pf.share-from-this-browser';

function webSharingOn() {
  try {
    return localStorage.getItem(WEB_SHARE_KEY) === '1';
  } catch {
    return false; // private mode / storage blocked
  }
}

function setWebSharing(on) {
  try {
    if (on) localStorage.setItem(WEB_SHARE_KEY, '1');
    else localStorage.removeItem(WEB_SHARE_KEY);
  } catch {
    /* not fatal — sharing just won't persist across reloads */
  }
}

const state = {
  session: null,
  profile: null,
  people: [],
  outgoing: [],
  watchers: [],
  incoming: [],
  selectedId: null,
  sharing: false,
  authMode: 'signin',
};

let map = null;
let markers = new Map();
let trailLine = null;
let watchId = null;
let pollTimer = null;
let channel = null;
let hasFramed = false;

const $ = (id) => document.getElementById(id);

/* ──────────────────────────────────────────────────────────── helpers ── */

function timeAgo(iso) {
  if (!iso) return 'No location yet';
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'Just now';
  if (s < 90) return '1 min ago';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 7200) return '1 hr ago';
  if (s < 86400) return `${Math.round(s / 3600)} hrs ago`;
  if (s < 172800) return 'Yesterday';
  return `${Math.round(s / 86400)} days ago`;
}

const isStale = (iso) => !iso || Date.now() - new Date(iso).getTime() > STALE_AFTER_MS;

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const PALETTE = ['#2F6BFF', '#12B76A', '#F79009', '#7A5AF8', '#EE46BC', '#06AED4', '#F04438', '#4E5BA6'];

function colorFor(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

const prettyCode = (c) => (c ? `${c.slice(0, 3)}-${c.slice(3)}` : '·······');

function normalizeCode(raw) {
  // Mirrors normalize_finder_id() in the database.
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .slice(0, 7);
}

function speedText(mps) {
  if (mps == null || mps < 0.7) return null;
  const kmh = Math.round(mps * 3.6);
  return kmh < 2 ? null : `${kmh} km/h`;
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

let toastTimer = null;
function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2600);
}

function friendlyError(error) {
  const raw = typeof error === 'string' ? error : error?.message || 'Something went wrong.';
  const map = {
    BAD_CODE: 'A Finder ID is 7 characters. Check and try again.',
    NO_SUCH_CODE: 'No one has that Finder ID. Double-check the code.',
    OWN_CODE: "That's your own Finder ID.",
    NOT_AUTHENTICATED: 'Please sign in again.',
    NO_SUCH_REQUEST: 'That request is no longer waiting for an answer.',
    NO_SUCH_SHARE: 'That connection has already ended.',
  };
  for (const [code, message] of Object.entries(map)) if (raw.includes(code)) return message;

  // Comes from Supabase's API gateway, not the app. Almost always a key that
  // was copied by hand and lost a character, so say so rather than echoing a
  // three-word error that gives the reader nowhere to go.
  if (/Invalid API key/i.test(raw)) {
    return (
      'Supabase rejected the key in config.js. Re-copy it from ' +
      'Project Settings → API Keys using the copy button (selecting it by hand ' +
      'usually drops a character), and check the URL has no /rest/v1 on the end.'
    );
  }
  if (/legacy api keys are disabled/i.test(raw)) {
    return 'This project has legacy keys turned off — use the publishable key instead.';
  }

  if (/Invalid login/i.test(raw)) return 'Wrong email or password.';
  if (/already registered/i.test(raw)) return 'That email already has an account. Try signing in.';
  if (/network|fetch|Failed to fetch/i.test(raw)) return 'No connection. Check your internet.';
  return raw;
}

/* ─────────────────────────────────────────────────────────── demo data ── */

function demoData() {
  const now = Date.now();
  const at = (min) => new Date(now - min * 60_000).toISOString();
  return {
    profile: { id: 'me', finder_id: 'K7M2QP4', display_name: 'You', sharing_enabled: true },
    people: [
      { share_id: 's1', share_status: 'active', user_id: 'u1', finder_id: 'A4T9XB2', display_name: 'Mum',
        lat: 51.5074, lng: -0.1278, accuracy: 12, speed: 0, battery_level: 76, is_charging: false,
        sharing_enabled: true, recorded_at: at(1) },
      { share_id: 's2', share_status: 'active', user_id: 'u2', finder_id: 'B8N3RC5', display_name: 'Dad',
        lat: 51.5155, lng: -0.1410, accuracy: 22, speed: 8.4, battery_level: 34, is_charging: true,
        sharing_enabled: true, recorded_at: at(3) },
      { share_id: 's3', share_status: 'active', user_id: 'u3', finder_id: 'C2H7VD9', display_name: 'Priya Shah',
        lat: 51.4975, lng: -0.1180, accuracy: 40, speed: null, battery_level: 12, is_charging: false,
        sharing_enabled: true, recorded_at: at(47) },
    ],
    outgoing: [
      { share_id: 's4', share_status: 'pending', user_id: 'u4', finder_id: 'D5J1WK3',
        display_name: 'Sam Ortiz', lat: null, lng: null, sharing_enabled: true, recorded_at: null },
    ],
    watchers: [
      { share_id: 's5', share_status: 'active', user_id: 'u1', finder_id: 'A4T9XB2', display_name: 'Mum' },
    ],
    incoming: [
      { share_id: 's6', share_status: 'pending', user_id: 'u5', finder_id: 'E9L4ZM8', display_name: 'Aunt Rosa' },
    ],
  };
}

/* ──────────────────────────────────────────────────────────────── map ── */

function initMap() {
  if (map) return;

  map = L.map('map', { zoomControl: false, attributionControl: true }).setView([20, 0], 2);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  }).addTo(map);

  map.on('click', () => {
    state.selectedId = null;
    renderMap();
  });
}

function markerHtml(person, selected) {
  const stale = isStale(person.recorded_at) || !person.sharing_enabled;
  const size = selected ? 52 : 44;
  return `
    <div class="pf-marker ${stale ? 'stale' : ''}">
      <div class="pin" style="background:${colorFor(person.user_id)};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.34)}px">
        ${esc(initials(person.display_name))}
      </div>
      <div class="tail"></div>
    </div>`;
}

function renderMap() {
  if (!map) return;

  const located = state.people.filter((p) => p.lat != null && p.lng != null);
  const seen = new Set();

  for (const person of located) {
    seen.add(person.user_id);
    const selected = state.selectedId === person.user_id;
    const size = selected ? 52 : 44;

    const icon = L.divIcon({
      html: markerHtml(person, selected),
      className: '',
      iconSize: [size, size + 9],
      iconAnchor: [size / 2, size + 9],
    });

    let marker = markers.get(person.user_id);
    if (marker) {
      marker.setLatLng([person.lat, person.lng]);
      marker.setIcon(icon);
    } else {
      marker = L.marker([person.lat, person.lng], { icon }).addTo(map);
      marker.on('click', () => focusOn(person.user_id));
      markers.set(person.user_id, marker);
    }
  }

  // Drop markers for anyone who paused sharing or was removed.
  for (const [id, marker] of markers) {
    if (!seen.has(id)) {
      map.removeLayer(marker);
      markers.delete(id);
    }
  }

  // Frame everyone once, the first time positions land. Re-framing on every
  // update would fight the user every time they panned.
  if (!hasFramed && located.length) {
    hasFramed = true;
    setTimeout(fitAll, 200);
  }

  renderLivePill(located.length);
  renderSheet();
}

function renderLivePill(locatedCount) {
  const live = state.people.filter(
    (p) => p.lat != null && !isStale(p.recorded_at) && p.sharing_enabled,
  ).length;

  $('live-dot').classList.toggle('live', live > 0);
  $('live-text').textContent = !state.people.length
    ? 'No one yet'
    : `${live} of ${state.people.length} live`;
}

function focusOn(userId) {
  const person = state.people.find((p) => p.user_id === userId);
  if (!person || person.lat == null) return;
  state.selectedId = userId;
  map.flyTo([person.lat, person.lng], Math.max(map.getZoom(), 15), { duration: 0.6 });
  renderMap();
  drawTrail(userId);
}

function fitAll() {
  const located = state.people.filter((p) => p.lat != null && p.lng != null);
  if (!located.length) return;

  state.selectedId = null;
  clearTrail();

  if (located.length === 1) {
    map.flyTo([located[0].lat, located[0].lng], 15, { duration: 0.6 });
  } else {
    map.fitBounds(
      L.latLngBounds(located.map((p) => [p.lat, p.lng])),
      { padding: [60, 60], maxZoom: 16 },
    );
  }
  renderMap();
}

function clearTrail() {
  if (trailLine) {
    map.removeLayer(trailLine);
    trailLine = null;
  }
}

async function drawTrail(userId) {
  clearTrail();
  if (DEMO || !sb) return;

  const since = new Date(Date.now() - 6 * 3600_000).toISOString();
  const { data, error } = await sb
    .from('location_history')
    .select('lat,lng,recorded_at')
    .eq('user_id', userId)
    .gte('recorded_at', since)
    .order('recorded_at', { ascending: true })
    .limit(300);

  if (error || !data || data.length < 2 || state.selectedId !== userId) return;

  trailLine = L.polyline(
    data.map((p) => [p.lat, p.lng]),
    { color: colorFor(userId), weight: 4, opacity: 0.85, lineCap: 'round' },
  ).addTo(map);
}

/* ──────────────────────────────────────────────────────────── sheet ── */

function renderSheet() {
  const body = $('sheet-body');

  if (!state.people.length) {
    body.innerHTML = `
      <div class="empty">
        <div class="empty-mark">+</div>
        <h4>Your map is empty</h4>
        <p>Tap + above and enter someone's Finder ID to ask to follow them.</p>
      </div>`;
    return;
  }

  const selected = state.people.find((p) => p.user_id === state.selectedId);

  if (selected) {
    const live = !isStale(selected.recorded_at) && selected.sharing_enabled;
    const speed = speedText(selected.speed);
    const status = !selected.sharing_enabled ? 'Sharing paused' : timeAgo(selected.recorded_at);

    body.innerHTML = `
      <div class="row" style="cursor:default">
        <div class="avatar ${live ? '' : 'dim'}" style="background:${colorFor(selected.user_id)};width:52px;height:52px">
          ${esc(initials(selected.display_name))}
        </div>
        <div class="row-main">
          <div class="row-name" style="font-size:19px">${esc(selected.display_name)}</div>
          <div class="row-sub">
            <span class="dot ${live ? 'live' : ''}"></span>
            ${esc(status)}${speed ? ' · ' + esc(speed) : ''}
            ${selected.battery_level != null ? ' · ' + selected.battery_level + '%' : ''}
          </div>
        </div>
      </div>`;
    return;
  }

  body.innerHTML = `<div class="chips">${state.people
    .map((p) => {
      const live = p.lat != null && !isStale(p.recorded_at) && p.sharing_enabled;
      return `
        <button class="chip" data-focus="${esc(p.user_id)}">
          <div class="avatar ${live ? '' : 'dim'}" style="background:${colorFor(p.user_id)}">
            ${esc(initials(p.display_name))}
          </div>
          <span>${esc(p.display_name.split(' ')[0])}</span>
        </button>`;
    })
    .join('')}</div>`;

  body.querySelectorAll('[data-focus]').forEach((el) =>
    el.addEventListener('click', () => focusOn(el.dataset.focus)),
  );
}

/* ──────────────────────────────────────────────────────────── people ── */

function personRow(person, opts = {}) {
  const live = person.lat != null && !isStale(person.recorded_at) && person.sharing_enabled;
  const status = opts.status
    ? opts.status
    : !person.sharing_enabled
      ? 'Sharing paused'
      : person.lat == null
        ? 'Waiting for first location'
        : timeAgo(person.recorded_at);

  const battery =
    person.battery_level != null
      ? `<span style="font-size:12.5px;color:${person.battery_level <= 15 && !person.is_charging ? 'var(--danger)' : 'var(--faint)'}">${person.battery_level}%</span>`
      : '';

  return `
    <div class="row">
      <div class="avatar ${live ? '' : 'dim'}" style="background:${colorFor(person.user_id)}">
        ${esc(initials(person.display_name))}
      </div>
      <div class="row-main">
        <div class="row-name">${esc(person.display_name)}</div>
        <div class="row-sub"><span class="dot ${live ? 'live' : ''}"></span>${esc(status)}</div>
      </div>
      ${battery}
      ${opts.action ? `<button class="row-action ${opts.actionSubtle ? 'subtle' : ''}" data-end="${esc(person.share_id)}" data-name="${esc(person.display_name)}" data-kind="${esc(opts.kind || '')}">${esc(opts.action)}</button>` : ''}
    </div>`;
}

function renderPeople() {
  const body = $('people-body');
  const parts = [];

  if (state.incoming.length) {
    parts.push(`<div class="section-label">Waiting for your answer <i class="count">${state.incoming.length}</i></div>`);
    for (const request of state.incoming) {
      parts.push(`
        <div class="card card-pad">
          <div class="row" style="padding:0;cursor:default">
            <div class="avatar" style="background:${colorFor(request.user_id)}">${esc(initials(request.display_name))}</div>
            <div class="row-main">
              <div class="row-name">${esc(request.display_name)}</div>
              <div class="row-sub">wants to see your location</div>
            </div>
          </div>
          <p class="muted" style="font-size:14px;margin:14px 0">
            If you allow this, they'll be able to see where you are until you stop it.
          </p>
          <div style="display:flex;gap:10px">
            <button class="btn btn-secondary" data-respond="${esc(request.share_id)}" data-accept="0">Decline</button>
            <button class="btn btn-primary" data-respond="${esc(request.share_id)}" data-accept="1">Allow</button>
          </div>
        </div>`);
    }
  }

  parts.push(`<div class="section-label">People I can see ${state.people.length ? `<i class="count">${state.people.length}</i>` : ''}</div>`);

  if (!state.people.length && !state.outgoing.length) {
    parts.push(`
      <div class="card"><div class="empty">
        <div class="empty-mark">👥</div>
        <h4>No one on your map</h4>
        <p>Ask for their Finder ID, tap Add, and type it in. Once they allow it they stay on your map for good.</p>
      </div></div>`);
  } else {
    parts.push('<div class="card">');
    for (const person of state.people) {
      parts.push(personRow(person, { action: 'Stop', kind: 'following' }));
    }
    for (const person of state.outgoing) {
      parts.push(
        personRow(person, {
          status: 'Waiting for them to allow it',
          action: 'Cancel',
          actionSubtle: true,
          kind: 'following',
        }),
      );
    }
    parts.push('</div>');
  }

  parts.push(`<div class="section-label">People who can see me ${state.watchers.length ? `<i class="count">${state.watchers.length}</i>` : ''}</div>`);

  if (!state.watchers.length) {
    parts.push(`
      <div class="card"><div class="empty">
        <div class="empty-mark">🙈</div>
        <h4>Nobody can see you</h4>
        <p>Share your Finder ID from Settings if you want someone to be able to find you.</p>
      </div></div>`);
  } else {
    parts.push('<div class="card">');
    for (const watcher of state.watchers) {
      parts.push(
        personRow(
          { ...watcher, sharing_enabled: true, lat: null },
          { status: 'Can see your location', action: 'Stop', kind: 'watcher' },
        ),
      );
    }
    parts.push('</div>');
  }

  body.innerHTML = parts.join('');

  body.querySelectorAll('[data-respond]').forEach((el) =>
    el.addEventListener('click', () => respond(el.dataset.respond, el.dataset.accept === '1')),
  );
  body.querySelectorAll('[data-end]').forEach((el) =>
    el.addEventListener('click', () => endShare(el.dataset.end, el.dataset.name, el.dataset.kind)),
  );

  const badge = $('tab-badge');
  badge.hidden = !state.incoming.length;
  badge.textContent = state.incoming.length;
}

/* ────────────────────────────────────────────────────────── settings ── */

function renderSettings() {
  const profile = state.profile;
  const body = $('settings-body');

  body.innerHTML = `
    <div class="section-label">Your Finder ID</div>
    <div class="card card-pad">
      <p class="muted" style="margin:0 0 14px;text-align:center;font-size:14px">
        Give this code to someone so they can ask to follow you. It never changes.
      </p>
      <button class="code-display" id="btn-copy-code">
        <span class="code">${esc(prettyCode(profile?.finder_id))}</span>
        <span class="code-hint" id="copy-hint">Tap to copy</span>
      </button>
    </div>

    <div class="section-label">Location sharing</div>
    <div class="card card-pad">
      <div class="switch-row">
        <div style="flex:1">
          <div class="row-name">Share my location from this browser</div>
          <div class="row-sub" id="sharing-status"></div>
        </div>
        <button class="toggle" id="toggle-sharing" role="switch"
                aria-checked="${webSharingOn() ? 'true' : 'false'}"
                aria-label="Share my location from this browser"></button>
      </div>
      <p class="muted" style="font-size:12.5px;margin:14px 0 0;line-height:1.55">
        Leave this off if you only came here to see where someone else is —
        nothing is sent and you won't be asked for location permission.
      </p>
    </div>
    <div class="banner banner-warning" style="margin-top:12px">
      <strong>Browsers can't share in the background</strong>
      Even switched on, this page can only send your location while it is open
      and on screen. For sharing that keeps working with the phone locked, use
      the Android app.
    </div>

    <div class="section-label">Account</div>
    <div class="card card-pad">
      <div class="kv"><span class="muted">Name</span><b>${esc(profile?.display_name || '—')}</b></div>
      <div class="kv"><span class="muted">Signed in as</span><b>${esc(state.session?.user?.email || '—')}</b></div>
      <div style="margin-top:14px"><button class="btn btn-secondary" id="btn-signout">Sign out</button></div>
    </div>

    <p class="muted" style="font-size:12.5px;text-align:center;margin:22px 0 0;line-height:1.6">
      Person Finder only shares your location with people you have explicitly
      allowed. You can turn sharing off, or remove someone, at any time.
    </p>`;

  const status = $('sharing-status');
  status.textContent = !webSharingOn()
    ? "Off — you're only viewing."
    : state.sharing
      ? 'On — sending while this page is open.'
      : 'On, but not sending. Allow location access in your browser.';

  $('btn-copy-code').addEventListener('click', copyCode);
  $('toggle-sharing').addEventListener('click', () => toggleSharing(!webSharingOn()));
  $('btn-signout').addEventListener('click', signOut);
}

async function copyCode() {
  const code = state.profile?.finder_id;
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
  } catch {
    // Safari refuses clipboard writes outside a trusted gesture in some
    // contexts; falling back to a selectable prompt beats failing silently.
    window.prompt('Your Finder ID:', code);
    return;
  }
  const hint = $('copy-hint');
  hint.textContent = 'Copied!';
  setTimeout(() => (hint.textContent = 'Tap to copy'), 2000);
}

/* ──────────────────────────────────────────────────── own location ── */

async function toggleSharing(enable) {
  if (DEMO) {
    setWebSharing(enable);
    state.profile.sharing_enabled = enable;
    state.sharing = enable;
    renderSettings();
    return;
  }

  if (enable) {
    try {
      await startWatching();
    } catch (error) {
      toast(error.message);
      return;
    }
  } else {
    stopWatching();
  }

  setWebSharing(enable);

  const { data, error } = await sb
    .from('profiles')
    .update({ sharing_enabled: enable })
    .eq('id', state.session.user.id)
    .select()
    .single();

  if (error) {
    toast(friendlyError(error));
    return;
  }

  state.profile = data;
  renderSettings();
}

function startWatching() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This browser has no location support.'));
      return;
    }

    let settled = false;

    watchId = navigator.geolocation.watchPosition(
      (position) => {
        state.sharing = true;
        pushPosition(position);
        if (!settled) {
          settled = true;
          resolve();
        }
      },
      (error) => {
        state.sharing = false;
        if (!settled) {
          settled = true;
          reject(
            new Error(
              error.code === error.PERMISSION_DENIED
                ? 'Location permission was blocked. Allow it in your browser settings.'
                : 'Could not get your location.',
            ),
          );
        }
      },
      { enableHighAccuracy: false, maximumAge: 15_000, timeout: 25_000 },
    );
  });
}

function stopWatching() {
  if (watchId != null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
  state.sharing = false;
}

async function pushPosition(position) {
  if (!sb || !state.session) return;
  const c = position.coords;

  const { error } = await sb.from('locations').upsert(
    {
      user_id: state.session.user.id,
      lat: c.latitude,
      lng: c.longitude,
      accuracy: c.accuracy ?? null,
      heading: c.heading != null && c.heading >= 0 ? c.heading : null,
      speed: c.speed != null && c.speed >= 0 ? c.speed : null,
      altitude: c.altitude ?? null,
      recorded_at: new Date(position.timestamp).toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );

  if (error) console.warn('[pf] position upload failed:', error.message);
}

/* ─────────────────────────────────────────────────────────────── data ── */

async function loadData() {
  if (DEMO) return;

  const [tracked, watchers] = await Promise.all([
    sb.from('tracked_people').select('*').order('display_name'),
    sb.from('my_watchers').select('*').order('display_name'),
  ]);

  if (tracked.error || watchers.error) {
    toast(friendlyError(tracked.error || watchers.error));
    return;
  }

  state.people = (tracked.data || []).filter((r) => r.share_status === 'active');
  state.outgoing = (tracked.data || []).filter((r) => r.share_status === 'pending');
  state.watchers = (watchers.data || []).filter((r) => r.share_status === 'active');
  state.incoming = (watchers.data || []).filter((r) => r.share_status === 'pending');

  renderMap();
  renderPeople();
}

async function loadProfile() {
  if (DEMO) return;
  const { data, error } = await sb
    .from('profiles')
    .select('*')
    .eq('id', state.session.user.id)
    .single();
  if (!error) state.profile = data;
}

function subscribe() {
  if (DEMO || !sb || channel) return;

  channel = sb
    .channel(`web-${state.session.user.id}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'locations' }, (payload) => {
      const next = payload.new;
      if (!next?.user_id) return;
      const person = state.people.find((p) => p.user_id === next.user_id);
      if (!person) return;
      Object.assign(person, {
        lat: next.lat,
        lng: next.lng,
        accuracy: next.accuracy,
        speed: next.speed,
        battery_level: next.battery_level,
        is_charging: next.is_charging,
        recorded_at: next.recorded_at,
      });
      renderMap();
      renderPeople();
    })
    // A share changing state adds or removes a whole person — just refetch.
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shares' }, loadData)
    .subscribe();

  // Sockets die quietly on mobile networks; a slow poll is the safety net.
  clearInterval(pollTimer);
  pollTimer = setInterval(loadData, POLL_MS);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') loadData();
  });
}

/* ─────────────────────────────────────────────────────────── actions ── */

async function respond(shareId, accept) {
  if (DEMO) {
    state.incoming = state.incoming.filter((r) => r.share_id !== shareId);
    renderPeople();
    toast(accept ? 'Request allowed' : 'Request declined');
    return;
  }
  const { error } = await sb.rpc('respond_to_request', { p_share_id: shareId, p_accept: accept });
  if (error) return toast(friendlyError(error));
  await loadData();
  toast(accept ? 'Allowed' : 'Declined');
}

async function endShare(shareId, name, kind) {
  const message =
    kind === 'watcher'
      ? `Stop sharing your location with ${name}?`
      : `Stop following ${name}? You'd need a new request to add them back.`;
  if (!window.confirm(message)) return;

  if (DEMO) {
    state.people = state.people.filter((p) => p.share_id !== shareId);
    state.outgoing = state.outgoing.filter((p) => p.share_id !== shareId);
    state.watchers = state.watchers.filter((p) => p.share_id !== shareId);
    markers.forEach((m) => map.removeLayer(m));
    markers.clear();
    renderMap();
    renderPeople();
    return;
  }

  const { error } = await sb.rpc('end_share', { p_share_id: shareId });
  if (error) return toast(friendlyError(error));
  await loadData();
}

async function sendRequest() {
  const code = normalizeCode($('input-code').value);
  const errorBox = $('add-error');
  errorBox.hidden = true;

  if (code.length !== 7) {
    errorBox.textContent = 'A Finder ID is 7 characters.';
    errorBox.hidden = false;
    return;
  }

  if (DEMO) {
    showRequestSent('that person');
    return;
  }

  const button = $('btn-send-request');
  button.disabled = true;
  button.textContent = 'Sending…';

  const { data, error } = await sb.rpc('request_tracking', { p_finder_id: code });

  button.disabled = false;
  button.textContent = 'Send request';

  if (error) {
    errorBox.textContent = friendlyError(error);
    errorBox.hidden = false;
    return;
  }

  await loadData();
  showRequestSent(data.display_name);
}

function showRequestSent(name) {
  $('add-step-entry').hidden = true;
  $('add-step-done').hidden = false;
  $('done-title').textContent = `Request sent to ${name}`;
  $('done-body').textContent =
    "As soon as they tap Allow, they'll appear on your map — and stay there. You won't need to add them again.";
}

function openAdd() {
  $('input-code').value = '';
  $('add-error').hidden = true;
  $('add-step-entry').hidden = false;
  $('add-step-done').hidden = true;
  $('btn-send-request').disabled = true;
  $('modal-add').hidden = false;
  setTimeout(() => $('input-code').focus(), 50);
}

const closeAdd = () => ($('modal-add').hidden = true);

/* ─────────────────────────────────────────────────────────────── auth ── */

function setAuthMode(mode) {
  state.authMode = mode;
  const signup = mode === 'signup';
  $('field-name').hidden = !signup;
  $('input-name').required = signup;
  $('auth-submit').textContent = signup ? 'Create account' : 'Sign in';
  $('switch-text').textContent = signup ? 'Already have an account?' : 'No account yet?';
  $('auth-switch').textContent = signup ? 'Sign in' : 'Create one';
  $('input-password').autocomplete = signup ? 'new-password' : 'current-password';
  $('auth-error').hidden = true;
}

async function submitAuth(event) {
  event.preventDefault();

  const email = $('input-email').value.trim().toLowerCase();
  const password = $('input-password').value;
  const name = $('input-name').value.trim();
  const errorBox = $('auth-error');
  const button = $('auth-submit');

  errorBox.hidden = true;

  if (state.authMode === 'signup' && !name) {
    errorBox.textContent = 'What should people call you?';
    errorBox.hidden = false;
    return;
  }
  if (state.authMode === 'signup' && password.length < 8) {
    errorBox.textContent = 'Pick a password of at least 8 characters.';
    errorBox.hidden = false;
    return;
  }

  button.disabled = true;
  button.textContent = 'Please wait…';

  const { error } =
    state.authMode === 'signup'
      ? await sb.auth.signUp({ email, password, options: { data: { display_name: name } } })
      : await sb.auth.signInWithPassword({ email, password });

  button.disabled = false;
  setAuthMode(state.authMode);

  if (error) {
    errorBox.textContent = friendlyError(error);
    errorBox.hidden = false;
  }
}

async function signOut() {
  stopWatching();
  if (channel) {
    sb.removeChannel(channel);
    channel = null;
  }
  clearInterval(pollTimer);
  await sb.auth.signOut();
  location.reload();
}

/* ───────────────────────────────────────────────────────────── views ── */

function showAuth() {
  $('boot').hidden = true;
  $('view-auth').hidden = false;
  $('view-app').hidden = true;
}

async function showApp() {
  $('boot').hidden = true;
  $('view-auth').hidden = true;
  $('view-app').hidden = false;

  initMap();
  // Leaflet measures its container on init; it was display:none a moment ago.
  setTimeout(() => map.invalidateSize(), 60);

  if (DEMO) {
    Object.assign(state, demoData());
    renderMap();
    renderPeople();
    renderSettings();
    return;
  }

  await loadProfile();
  renderSettings();
  await loadData();
  subscribe();

  // Only resume if this browser was explicitly made a sender before. A viewer
  // is never prompted for location.
  if (webSharingOn()) {
    startWatching()
      .then(() => renderSettings())
      .catch(() => renderSettings());
  }
}

function goTo(tab) {
  for (const section of document.querySelectorAll('.tab')) {
    section.hidden = section.dataset.tab !== tab;
  }
  for (const button of document.querySelectorAll('.tabbtn')) {
    button.classList.toggle('is-active', button.dataset.goto === tab);
  }
  if (tab === 'map' && map) setTimeout(() => map.invalidateSize(), 60);
}

/* ───────────────────────────────────────────────────────────── start ── */

function wireUp() {
  $('auth-form').addEventListener('submit', submitAuth);
  $('auth-switch').addEventListener('click', () =>
    setAuthMode(state.authMode === 'signup' ? 'signin' : 'signup'),
  );

  document.querySelectorAll('.tabbtn').forEach((button) =>
    button.addEventListener('click', () => goTo(button.dataset.goto)),
  );

  $('btn-fit').addEventListener('click', fitAll);
  $('btn-add-map').addEventListener('click', openAdd);
  $('btn-add-people').addEventListener('click', openAdd);
  $('btn-close-add').addEventListener('click', closeAdd);
  $('btn-done').addEventListener('click', closeAdd);
  $('btn-send-request').addEventListener('click', sendRequest);

  $('modal-add').addEventListener('click', (event) => {
    if (event.target === $('modal-add')) closeAdd();
  });

  const codeInput = $('input-code');
  codeInput.addEventListener('input', () => {
    const cleaned = normalizeCode(codeInput.value);
    if (codeInput.value !== cleaned) codeInput.value = cleaned;
    $('btn-send-request').disabled = cleaned.length !== 7;
    $('add-error').hidden = true;
  });
  codeInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && normalizeCode(codeInput.value).length === 7) sendRequest();
  });

  if (DEMO) {
    document.body.classList.add('demo');
    const flag = document.createElement('div');
    flag.className = 'demo-flag';
    flag.textContent = 'Demo — sample data';
    document.body.appendChild(flag);
  }
}

async function start() {
  wireUp();
  setAuthMode('signin');

  if (DEMO) {
    await showApp();
    return;
  }

  if (!configured) {
    $('boot').hidden = true;
    $('view-auth').hidden = false;
    const errorBox = $('auth-error');
    errorBox.innerHTML =
      '<strong>Not connected yet</strong>Edit <code>web/config.js</code> with your Supabase URL and anon key, then reload. Add <code>?demo=1</code> to the address to preview the interface with sample data.';
    errorBox.hidden = false;
    $('auth-form').hidden = true;
    document.querySelector('.switch').hidden = true;
    return;
  }

  const { data } = await sb.auth.getSession();
  state.session = data.session;

  sb.auth.onAuthStateChange((_event, session) => {
    const had = !!state.session;
    state.session = session;
    if (session && !had) showApp();
    if (!session && had) showAuth();
  });

  if (state.session) await showApp();
  else showAuth();
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

start();
