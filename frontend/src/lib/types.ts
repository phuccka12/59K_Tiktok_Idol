export type UserRole = "admin" | "operator" | "viewer";
export type AccountStatus = "active" | "pending" | "disabled";

export interface UserAccount {
  id: number;
  username: string;
  display_name: string;
  role: UserRole;
  status: AccountStatus;
  note: string;
  created_at: string;
  last_login_at: string;
  expires_at: string;
  is_expired: boolean;
  max_sessions?: number;
  active_sessions?: number;
}

export interface AuthLogEntry {
  id: number;
  created_at: string;
  event_type: string;
  actor: string;
  target: string;
  ip_address: string;
  detail: string;
}

export interface LiveStats {
  total_events: number;
  seen_users: number;
  matched_new: number;
  skipped_private: number;
  skipped_vn: number;
  db_total: number;
  contacted_count: number;
  crm_contacted_total?: number;
  uncontacted_count: number;
  today_count: number;
  has_contact_count: number;
  gift_drops: number;
  unique_gifters: number;
  total_gift_coins: number;
}

export interface AppState {
  running: boolean;
  started_at: string | null;
  active_idols: string[];
  active_room_viewers?: Record<string, number>;
  pool_size: number;
  stats: LiveStats;
  logs: string[];
  idols_text: string;
  has_sign_key: boolean;
  db_file: string;
  last_error: string;
  current_user: UserAccount | null;
  pending_accounts: number;
}

export interface GiftBreakdownItem {
  gift_name: string;
  qty?: number;
  total_qty?: number;
  coins?: number;
  total_coins?: number;
  unit_coins?: number;
  icon_url?: string;
  gift_icon_url?: string;
}

export interface TopGifter {
  user_id: string;
  username: string;
  nickname: string;
  profile_url: string;
  avatar_url?: string;
  gifter_level: number | null;
  nationality_status: string;
  detected_country: string;
  gender?: string;
  contact_in_bio?: string;
  bio?: string;
  total_coins: number;
  est_usd: number;
  whale_spend_usd?: number;
  total_gifts: number;
  active_days: number;
  drop_events: number;
  biggest_gift: string;
  gifts_summary: string;
  gifts_breakdown?: GiftBreakdownItem[];
  idols: string;
  last_gift_at: string;
  contacted?: boolean | number;
  contacted_by?: string;
  contacted_at?: string;
  note?: string;
}

export interface RecentGift {
  id?: number;
  user_id: string;
  username: string;
  nickname: string;
  profile_url: string;
  avatar_url?: string;
  gifter_level: number | null;
  nationality_status: string;
  detected_country: string;
  gender?: string;
  idol_username: string;
  gift_id: number;
  gift_name: string;
  gift_icon_url?: string;
  effect_id?: number;
  repeat_count: number;
  unit_coins: number;
  total_coins: number;
  est_usd?: number;
  sent_at?: string;
  streak_id?: string;
}

export interface GiftEffectMeta {
  effect_id: number;
  video_url: string;
  videoW: number;
  videoH: number;
  w: number;
  h: number;
  rgbFrame: [number, number, number, number];
  aFrame: [number, number, number, number];
  frames: number;
  has_audio: boolean;
}

export interface CatalogAnimatedGift {
  gift_id: number;
  name: string;
  coins: number;
  effect_id: number;
  icon_url: string;
  cached?: boolean;
}

export interface CrawledUser {
  user_id: string;
  username: string;
  nickname: string;
  profile_url: string;
  avatar_url?: string;
  gifter_level: number | null;
  follower_count: number | null;
  following_count: number | null;
  bio: string;
  contact_in_bio: string;
  nationality_status: string;
  detected_country: string;
  detected_language: string;
  gender?: string;
  dm_open?: string;
  is_creator?: boolean;
  privacy_status: string;
  idol_username: string;
  total_coins: number;
  gift_count: number;
  gifts_summary: string;
  first_seen_at: string;
  last_seen_at: string;
  contacted: boolean | number;
  contacted_by?: string;
  contacted_at?: string;
  note: string;
}

export interface PotentialLead {
  user_id: string;
  username: string;
  nickname: string;
  profile_url: string;
  avatar_url?: string;
  gifter_level: number | null;
  lead_score: number;
  lead_tier?: string;
  tier?: string;
  tier_label: string;
  lead_reasons: string;
  reply_score?: number;
  reply_reasons?: string;
  follower_count?: number | null;
  effective_coins: number;
  est_usd: number;
  period_gifts: number;
  idol_count: number;
  active_days: number;
  gifts_summary: string;
  biggest_gift: string;
  nationality_status: string;
  detected_country: string;
  gender?: string;
  dm_open?: string;
  is_creator?: boolean;
  privacy_status: string;
  contact_in_bio: string;
  bio: string;
  contacted: boolean | number;
  contacted_by?: string;
  contacted_at?: string;
  note: string;
  idols: string;
  last_active: string;
}

export interface ContactedItem {
  user_id: string;
  username: string;
  nickname: string;
  profile_url: string;
  avatar_url?: string;
  gifter_level: number | null;
  detected_country: string;
  contact_in_bio: string;
  bio: string;
  total_coins: number;
  est_usd: number;
  idols: string;
  contacted: boolean | number;
  contacted_by: string;
  contacted_at: string;
  note: string;
}

export interface IdolRanking {
  idol_username: string;
  total_drops: number;
  unique_gifters: number;
  total_gifts: number;
  total_coins: number;
  est_usd: number;
  last_gift_at: string;
  top_gifter: string;
  idol_url: string;
}

export interface RoomSupporter {
  idol_username: string;
  rank_pos: number;
  room_score: number;
  est_usd: number;
  user_id: string;
  username: string;
  nickname: string;
  avatar_url?: string;
  gifter_level: number | null;
  nationality_status: string;
  detected_country: string;
  profile_url: string;
  updated_at: string;
}

export interface WhaleAiInsight {
  persona_tag: string;
  vibe_summary: string;
  best_approach: string;
  recommended_pronoun?: string;
  recommended_tone?: string;
  golden_timing: string;
  opening_hook: string;
  opening_hook_vi: string;
  reply_lang?: string;
  provider?: string;
  updated_at?: string;
}

export interface GifterDetail {
  user_id: string;
  username: string;
  nickname: string;
  profile_url: string;
  avatar_url?: string;
  gifter_level: number | null;
  nationality_status: string;
  detected_country: string;
  gender?: string;
  dm_open?: string;
  is_creator?: boolean;
  bio: string;
  contact_in_bio: string;
  follower_count: number | null;
  following_count: number | null;
  privacy_status: string;
  contacted: boolean | number;
  contacted_by?: string;
  contacted_at?: string;
  note: string;
  total_drops: number;
  total_gifts: number;
  total_coins: number;
  est_usd: number;
  active_days: number;
  first_gift_at: string;
  last_gift_at: string;
  by_idol: Array<{
    idol_username: string;
    drops?: number;
    total_coins: number;
    est_usd: number;
    total_gifts: number;
    last_gift_at: string;
  }>;
  by_gift: Array<{
    gift_name: string;
    total_qty: number;
    total_coins: number;
    share_pct: number;
    gift_icon_url?: string;
  }>;
  history: Array<{
    sent_at: string;
    idol_username: string;
    gift_name: string;
    repeat_count: number;
    unit_coins: number;
    total_coins: number;
    gift_icon_url?: string;
  }>;
  weekly_stats: Array<{ week?: string; week_label?: string; total_coins: number; total_gifts: number }>;
  monthly_stats: Array<{ month?: string; month_label?: string; total_coins: number; total_gifts: number }>;
  peak_hours?: string[];
  ai_insight?: WhaleAiInsight | null;
  month_avg?: {
    coins_30d?: number;
    active_days_30d?: number;
    avg_coins_per_drop?: number;
    peak_day_coins?: number;
    peak_day_date?: string;
  };
}

export interface EnrichStatus {
  running: boolean;
  done: number;
  total: number;
  updated: number;
  found_public: number;
  found_contacts: number;
  last_error: string;
  remaining?: number;
}
