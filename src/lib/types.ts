export type ShareStatus = 'pending' | 'active' | 'declined' | 'revoked';

export interface Profile {
  id: string;
  finder_id: string;
  display_name: string;
  accent: string;
  sharing_enabled: boolean;
  created_at: string;
}

/** A row of the `tracked_people` view — someone I can see. */
export interface TrackedPerson {
  share_id: string;
  share_status: ShareStatus;
  share_created_at: string;
  user_id: string;
  finder_id: string;
  display_name: string;
  accent: string;
  sharing_enabled: boolean;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  battery_level: number | null;
  is_charging: boolean | null;
  recorded_at: string | null;
}

/** A row of the `my_watchers` view — someone who can see me. */
export interface Watcher {
  share_id: string;
  share_status: ShareStatus;
  share_created_at: string;
  user_id: string;
  finder_id: string;
  display_name: string;
  accent: string;
}
