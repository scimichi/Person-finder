import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { PROVIDER_GOOGLE } from 'react-native-maps';

/**
 * Google Maps needs an API key, and getting one means enabling billing on a
 * Google Cloud project. That is a lot of setup for someone who only installed
 * this app so a family member can find them — they never open the map.
 *
 * So the key is optional:
 *   iOS      — fall back to Apple Maps, which needs no key at all.
 *   Android  — Google is the only provider, so the map screen shows an
 *              explanation instead of a grey rectangle that looks broken.
 *
 * Everything else (sharing, requests, the people list) works either way.
 */

const androidKey = Constants.expoConfig?.android?.config?.googleMaps?.apiKey ?? '';
const iosKey = (Constants.expoConfig?.ios?.config as { googleMapsApiKey?: string } | undefined)
  ?.googleMapsApiKey ?? '';

export const hasGoogleMapsKey = Platform.OS === 'android' ? !!androidKey : !!iosKey;

/** Apple Maps on iOS when there's no key; Google everywhere else. */
export const mapProvider =
  hasGoogleMapsKey || Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined;

/** Can we render a usable map at all on this platform? */
export const canRenderMap = Platform.OS === 'ios' || hasGoogleMapsKey;

/** Custom styling is a Google-provider feature; Apple Maps ignores it. */
export const supportsCustomMapStyle = mapProvider === PROVIDER_GOOGLE;
