export type User = {
  id: string; email?: string; username: string; display_name: string; bio?: string | null;
  avatar_url?: string | null; website?: string | null; role: 'user' | 'admin'; status: string;
  is_verified: boolean; followers_count: number; following_count: number; posts_count: number;
  replies_count: number; reposts_count: number;
  is_following: boolean; created_at: string; ai_assistant_enabled?: boolean;
  has_google_api_key?: boolean; display_name_completed: boolean; phone_number?: string | null;
};

export type Media = {
  id: string; url: string; mime_type: string; size_bytes: number; created_at: string;
  ai_moderation_status?: 'clear' | 'review' | 'unavailable' | null; ai_fake_score?: number | null;
  moderation_score?: number | null; moderation_category?: string | null;
  moderation_rationale?: string | null; moderation_policy_url?: string | null;
};
export type Post = {
  id: string; content: string; author: User; media: Media[]; created_at: string; updated_at: string;
  is_short: boolean;
  moderation_score?: number | null; moderation_category?: string | null;
  moderation_rationale?: string | null; moderation_policy_url?: string | null;
  likes_count: number; replies_count: number; reposts_count: number;
  liked: boolean; reposted: boolean; bookmarked: boolean;
};
export type Reply = {
  id: string; post_id: string; content: string; author: User;
  created_at: string; updated_at: string;
};
export type ProfileReply = Reply & { post: Post };
export type Page<T> = { items: T[]; total: number; offset: number; limit: number };
export type ModerationCase = {
  id: string; user_id: string; media_id?: string | null; has_evidence?: boolean; content_type: string;
  content_snapshot?: string | null; score: number; category: string; rationale: string;
  policy_url: string; status: 'rejected' | 'appealed' | 'approved' | 'upheld';
  appeal_message?: string | null; resolution_note?: string | null; created_at: string;
  resolved_at?: string | null;
};
export type Notification = {
  id: string; actor: User | null; type: string; message: string; post_id?: string;
  is_read: boolean; created_at: string;
};
export type AISource = { title: string; url: string };
export type AIResponse = { content: string; sources: AISource[]; disclaimer?: string | null };
export type AIImageCaptionResponse = { content: string; image_description: string };
