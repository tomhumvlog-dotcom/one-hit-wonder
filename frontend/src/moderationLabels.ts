import type { ModerationStatus } from './types';

export const POLICY_LABELS: Record<string, string> = {
  hate_harassment: 'Ngôn từ thù ghét / Quấy rối',
  violence_selfharm: 'Bạo lực / Tự hại',
  scam_spam: 'Lừa đảo / Spam',
  nsfw_adult: 'Nội dung nhạy cảm 18+',
  ai_transparency: 'Ảnh do AI tạo',
};

export const STATUS_LABELS: Record<ModerationStatus, string> = {
  pending: 'Đang kiểm duyệt',
  allow: 'An toàn',
  label: 'Đã gắn nhãn',
  review: 'Chờ Admin xem xét',
  block: 'Đã ẩn vi phạm',
};

export function formatPolicyLabel(policy: string): string {
  return POLICY_LABELS[policy] || policy;
}

export function formatSafetyLabel(label?: string | null): string {
  if (label === 'nsfl') return 'Bạo lực / Máu me (NSFL)';
  if (label === 'nsfw') return 'Nhạy cảm 18+ (NSFW)';
  if (label === 'sfw') return 'An toàn (SFW)';
  return 'Chưa có kết quả';
}
