import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { supabase } from './supabase';

export const LOCATION_TASK = 'person-finder-location-updates';

/**
 * Background location.
 *
 * The OS may relaunch the app into a bare JS context purely to deliver a
 * location — no UI, no React. So this file must be imported for its side
 * effect at the very top of the root layout, and `defineTask` must run at
 * module scope. Anything the task needs has to be reachable from here alone.
 */

type PermissionStage = 'foreground' | 'background' | 'services';

export class TrackingPermissionError extends Error {
  stage: PermissionStage;
  constructor(stage: PermissionStage, message: string) {
    super(message);
    this.name = 'TrackingPermissionError';
    this.stage = stage;
  }
}

async function readBattery(): Promise<{ level: number | null; charging: boolean | null }> {
  try {
    const [level, state] = await Promise.all([
      Battery.getBatteryLevelAsync(),
      Battery.getBatteryStateAsync(),
    ]);
    return {
      level: level >= 0 ? Math.round(level * 100) : null,
      charging: state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL,
    };
  } catch {
    // Emulators and some OEM builds don't report battery. Not worth failing over.
    return { level: null, charging: null };
  }
}

/** Write one fix to the server. Safe to call from the background task. */
export async function pushLocation(location: Location.LocationObject): Promise<void> {
  // getSession reads from AsyncStorage — no network, works on a cold background
  // launch. getUser would hit the API and fail when offline.
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (!userId) return;

  const battery = await readBattery();
  const { coords, timestamp } = location;

  const { error } = await supabase.from('locations').upsert(
    {
      user_id: userId,
      lat: coords.latitude,
      lng: coords.longitude,
      accuracy: coords.accuracy ?? null,
      heading: coords.heading != null && coords.heading >= 0 ? coords.heading : null,
      speed: coords.speed != null && coords.speed >= 0 ? coords.speed : null,
      altitude: coords.altitude ?? null,
      battery_level: battery.level,
      is_charging: battery.charging,
      recorded_at: new Date(timestamp).toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );

  if (error) {
    // Throwing here would kill the background task registration on some
    // Android builds. Losing one fix is fine; the next one is 30s away.
    console.warn('[tracking] upload failed:', error.message);
  }
}

TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('[tracking] task error:', error.message);
    return;
  }

  const { locations } = (data ?? {}) as { locations?: Location.LocationObject[] };
  if (!locations?.length) return;

  // The OS batches fixes when the device has been offline. Only the newest
  // one is the current position; the rest are already in location_history.
  const latest = locations[locations.length - 1];
  await pushLocation(latest);
});

export async function isTrackingActive(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
  } catch {
    return false;
  }
}

export interface PermissionSnapshot {
  foreground: boolean;
  background: boolean;
  servicesEnabled: boolean;
}

export async function checkPermissions(): Promise<PermissionSnapshot> {
  const [fg, bg, services] = await Promise.all([
    Location.getForegroundPermissionsAsync(),
    Location.getBackgroundPermissionsAsync(),
    Location.hasServicesEnabledAsync(),
  ]);

  return {
    foreground: fg.status === 'granted',
    background: bg.status === 'granted',
    servicesEnabled: services,
  };
}

/**
 * Request permissions and start the background service.
 *
 * The two-step permission request is deliberate and required: both platforms
 * reject a background request that hasn't been preceded by a granted
 * foreground one, and Android 11+ won't even show the "Allow all the time"
 * dialog — it sends the user to Settings instead.
 */
export async function startTracking(): Promise<void> {
  if (!(await Location.hasServicesEnabledAsync())) {
    throw new TrackingPermissionError(
      'services',
      'Location is turned off on this phone. Turn it on in Settings, then try again.',
    );
  }

  const foreground = await Location.requestForegroundPermissionsAsync();
  if (foreground.status !== 'granted') {
    throw new TrackingPermissionError(
      'foreground',
      'Person Finder needs location access to share where you are.',
    );
  }

  const background = await Location.requestBackgroundPermissionsAsync();
  if (background.status !== 'granted') {
    throw new TrackingPermissionError(
      'background',
      Platform.OS === 'android'
        ? 'Open Settings -> Permissions -> Location and choose "Allow all the time" so sharing keeps working when the app is closed.'
        : 'Open Settings -> Person Finder -> Location and choose "Always" so sharing keeps working when the app is closed.',
    );
  }

  if (await isTrackingActive()) return;

  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    // Balanced is accurate to roughly a city block and costs a fraction of the
    // battery of Highest. For "where is mum" that's the right trade.
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 30_000,
    distanceInterval: 40,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.Other,
    // iOS: shows the blue status bar pill. Required for an Always-authorised
    // app that updates in the background, and honest about what's happening.
    showsBackgroundLocationIndicator: true,
    // Android: a foreground service is the only way to get reliable background
    // location on modern versions. The notification is mandatory.
    foregroundService: {
      notificationTitle: 'Sharing your location',
      notificationBody: 'Tap to open Person Finder or pause sharing.',
      notificationColor: '#2F6BFF',
      killServiceOnDestroy: false,
    },
    // Let the OS batch uploads when the screen is off to save battery.
    deferredUpdatesInterval: 60_000,
    deferredUpdatesDistance: 80,
  });

  // Don't make the watcher wait 30 seconds for the first dot.
  await pushOnce();
}

export async function stopTracking(): Promise<void> {
  if (await isTrackingActive()) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

/** Grab and upload a single fix right now — used on app open and pull-to-refresh. */
export async function pushOnce(): Promise<void> {
  const { status } = await Location.getForegroundPermissionsAsync();
  if (status !== 'granted') return;

  try {
    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    await pushLocation(location);
  } catch (error) {
    console.warn('[tracking] one-off fix failed:', (error as Error).message);
  }
}
