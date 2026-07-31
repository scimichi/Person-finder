import { supabase } from './supabase';
import type { Profile, TrackedPerson, Watcher } from './types';

/**
 * Postgres exceptions arrive as opaque strings. Map the ones we raise on
 * purpose to something a person can act on.
 */
const errorMessages: Record<string, string> = {
  BAD_CODE: 'A Finder ID is 7 characters. Check and try again.',
  NO_SUCH_CODE: "No one has that Finder ID. Double-check the code.",
  OWN_CODE: "That's your own Finder ID.",
  NOT_AUTHENTICATED: 'Please sign in again.',
  NO_SUCH_REQUEST: 'That request is no longer waiting for an answer.',
  NO_SUCH_SHARE: 'That connection has already ended.',
};

export function friendlyError(error: unknown): string {
  const raw =
    typeof error === 'string'
      ? error
      : ((error as { message?: string })?.message ?? 'Something went wrong.');

  for (const [code, message] of Object.entries(errorMessages)) {
    if (raw.includes(code)) return message;
  }

  if (/network|fetch/i.test(raw)) return 'No connection. Check your internet and try again.';
  return raw;
}

export async function fetchMyProfile(): Promise<Profile> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('NOT_AUTHENTICATED');

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', auth.user.id)
    .single();

  if (error) throw error;
  return data as Profile;
}

export async function updateMyProfile(
  patch: Partial<Pick<Profile, 'display_name' | 'sharing_enabled'>>,
): Promise<Profile> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('NOT_AUTHENTICATED');

  const { data, error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('id', auth.user.id)
    .select()
    .single();

  if (error) throw error;
  return data as Profile;
}

export async function fetchTrackedPeople(): Promise<TrackedPerson[]> {
  const { data, error } = await supabase
    .from('tracked_people')
    .select('*')
    .order('display_name');

  if (error) throw error;
  return (data ?? []) as TrackedPerson[];
}

export async function fetchWatchers(): Promise<Watcher[]> {
  const { data, error } = await supabase.from('my_watchers').select('*').order('display_name');

  if (error) throw error;
  return (data ?? []) as Watcher[];
}

/** Ask to follow someone. They must accept before any coordinates flow. */
export async function requestTracking(finderId: string) {
  const { data, error } = await supabase.rpc('request_tracking', { p_finder_id: finderId });
  if (error) throw error;
  return data as {
    share_id: string;
    status: string;
    user_id: string;
    display_name: string;
    finder_id: string;
  };
}

export async function respondToRequest(shareId: string, accept: boolean) {
  const { error } = await supabase.rpc('respond_to_request', {
    p_share_id: shareId,
    p_accept: accept,
  });
  if (error) throw error;
}

export async function endShare(shareId: string) {
  const { error } = await supabase.rpc('end_share', { p_share_id: shareId });
  if (error) throw error;
}

/** Recent breadcrumbs for one person, oldest first, for drawing a trail. */
export async function fetchTrail(userId: string, hours = 6) {
  const since = new Date(Date.now() - hours * 3600_000).toISOString();

  const { data, error } = await supabase
    .from('location_history')
    .select('lat,lng,recorded_at')
    .eq('user_id', userId)
    .gte('recorded_at', since)
    .order('recorded_at', { ascending: true })
    .limit(300);

  if (error) throw error;
  return (data ?? []) as { lat: number; lng: number; recorded_at: string }[];
}
