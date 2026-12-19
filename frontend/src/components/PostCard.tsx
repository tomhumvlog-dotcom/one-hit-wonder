import { formatDistanceToNowStrict } from 'date-fns';
import { vi } from 'date-fns/locale';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Expand,
  EyeOff,
  Heart,
  Layers,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Repeat2,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { FormEvent, TouchEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../App';
import { formatPolicyLabel } from '../moderationLabels';
import type { Post } from '../types';
import { Avatar } from './Avatar';
import { AIAssistantPanel } from './AIAssistantPanel';
import { RepliesPanel } from './RepliesPanel';
import { Dialog } from './Dialog';
import { UserListDialog } from './UserListDialog';
import { ReportDialog } from './ReportDialog';
import { ModerationActions } from './ModerationActions';
import { MediaDetailsDialog } from './MediaDetailsDialog';
import { AIImageBadge } from './AIImageBadge';
import { MediaLightbox } from './MediaLightbox';

export function PostCard({
  initial,
  onDelete,
  onUpdate,
}: {
  initial: Post;
  onDelete?: (id: string) => void;
  onUpdate?: (post: Post) => void;
}) {
  const [post, setPost] = useState(initial);
  const [repliesOpen, setRepliesOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [people, setPeople] = useState<'likes' | 'reposts' | null>(null);
  const [reporting, setReporting] = useState(false);
  const [moderating, setModerating] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [mediaDetails, setMediaDetails] = useState(false);
  const [revealedMedia, setRevealedMedia] = useState<Record<string, boolean>>({});
  const [mediaIndex, setMediaIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setPost(initial);
    setMediaIndex(0);
    setLightboxOpen(false);
  }, [initial]);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenu(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menu]);

  const hasMultipleMedia = post.media.length > 1;
  const activeIndex = post.media.length > 0 ? Math.min(mediaIndex, post.media.length - 1) : 0;
  const activeMedia = post.media[activeIndex];

  const openMedia = (index: number) => {
    setMediaIndex(index);
    setLightboxOpen(true);
  };

  const stepCarousel = (direction: -1 | 1) => {
    if (!hasMultipleMedia) return;
    setMediaIndex((current) => (current + direction + post.media.length) % post.media.length);
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (!hasMultipleMedia) return;
    touchStartX.current = event.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    if (!hasMultipleMedia || touchStartX.current === null) return;
    const endX = event.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) > 40) {
      stepCarousel(delta < 0 ? 1 : -1);
    }
  };

  const removeFromView = () => {
    setRemoved(true);
    onDelete?.(post.id);
  };

  const savePost = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !draft.trim()) return;
    setBusy(true);
    setError('');
    try {
      const updated = await api<Post>(`/posts/${post.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: draft.trim() }),
      });
      setPost(updated);
      onUpdate?.(updated);
      setEditing(false);
      setMessage('Đã lưu bài viết.');
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (kind: 'likes' | 'reposts' | 'bookmarks', active: boolean) => {
    const field = kind === 'likes' ? 'liked' : kind === 'reposts' ? 'reposted' : 'bookmarked';
    const delta = active ? -1 : 1;
    setPost((current) => ({
      ...current,
      [field]: !active,
      ...(kind === 'likes' ? { likes_count: Math.max(0, current.likes_count + delta) } : {}),
      ...(kind === 'reposts' ? { reposts_count: Math.max(0, current.reposts_count + delta) } : {}),
    }));
    try {
      await api(`/posts/${post.id}/${kind}`, { method: active ? 'DELETE' : 'POST' });
    } catch {
      setPost((current) => ({
        ...current,
        [field]: active,
        ...(kind === 'likes' ? { likes_count: Math.max(0, current.likes_count - delta) } : {}),
        ...(kind === 'reposts' ? { reposts_count: Math.max(0, current.reposts_count - delta) } : {}),
      }));
    }
  };

  const deletePost = async () => {
    if (busy) return;
    if (!window.confirm('Xóa bài viết này?')) return;
    setBusy(true);
    setError('');
    try {
      await api(`/posts/${post.id}`, { method: 'DELETE' });
      removeFromView();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const ago = formatDistanceToNowStrict(new Date(post.created_at), { addSuffix: false, locale: vi });

  const sharePost = async () => {
    const url = `${window.location.origin}/posts/${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `Bài viết của @${post.author.username}`, text: post.content, url });
      } else {
        await navigator.clipboard.writeText(url);
        setMessage('Đã sao chép liên kết bài viết.');
      }
    } catch {
      // Ignore canceled native share dialog.
    }
  };

  if (removed) return <p className="action-feedback" role="status">Bài viết đã được gỡ khỏi giao diện.</p>;

  const isActiveSensitive = activeMedia?.safety_label === 'nsfw' || activeMedia?.safety_label === 'nsfl';
  const isActiveHidden = Boolean(activeMedia && isActiveSensitive && !revealedMedia[activeMedia.id]);

  return (
    <article className="post surface">
      <div className="post-body">
        <header className="post-meta">
          <Link to={`/${post.author.username}`} className="post-avatar">
            <Avatar user={post.author} size={36} />
          </Link>
          <div className="post-author-info">
            <Link to={`/${post.author.username}`} className="author">
              {post.author.username}
              {post.author.is_verified && <i>✓</i>}
            </Link>
            <div className="post-submeta">
              <Link className="muted post-permalink" to={`/posts/${post.id}`}>
                <time dateTime={post.created_at}>{ago}</time>
              </Link>
              {post.updated_at !== post.created_at && <small className="muted">· đã sửa</small>}
            </div>
          </div>
          <div className="post-menu" ref={menuRef}>
            <button
              className="icon-btn"
              onClick={() => setMenu((open) => !open)}
              aria-label="Tùy chọn bài viết"
              aria-expanded={menu}
            >
              <MoreHorizontal size={19} />
            </button>
            {menu && (
              <div className="dropdown">
                {user?.id === post.author.id ? (
                  <>
                    <button
                      onClick={() => {
                        setDraft(post.content);
                        setEditing(true);
                        setMenu(false);
                        setError('');
                      }}
                    >
                      <Pencil size={16} />
                      Chỉnh sửa
                    </button>
                    <button className="danger" disabled={busy} onClick={deletePost}>
                      <Trash2 size={16} />
                      Xóa
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => {
                      setReporting(true);
                      setMenu(false);
                    }}
                  >
                    Báo cáo
                  </button>
                )}
                {user?.role === 'admin' && (
                  <button
                    onClick={() => {
                      setModerating(true);
                      setMenu(false);
                    }}
                  >
                    <Shield size={16} />
                    Kiểm duyệt
                  </button>
                )}
                {post.media.length > 0 && (
                  <button
                    onClick={() => {
                      setMediaDetails(true);
                      setMenu(false);
                    }}
                  >
                    Thông tin tệp đính kèm
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        {activeMedia && (
          <div
            className={`post-carousel-wrap ${hasMultipleMedia ? 'is-multi' : 'is-single'}`}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            aria-label={`${post.media.length} tệp đính kèm`}
          >
            <div className="post-carousel-stage">
              {activeMedia.mime_type.startsWith('video/') ? (
                <video
                  key={activeMedia.id}
                  className="post-carousel-media"
                  src={activeMedia.url}
                  controls
                  playsInline
                  preload="metadata"
                />
              ) : (
                <button
                  type="button"
                  className="post-carousel-trigger"
                  onClick={() =>
                    isActiveHidden
                      ? setRevealedMedia((current) => ({ ...current, [activeMedia.id]: true }))
                      : openMedia(activeIndex)
                  }
                  aria-label={`Mở ảnh ${activeIndex + 1} trên ${post.media.length}`}
                >
                  <img
                    key={activeMedia.id}
                    className={`post-carousel-media ${isActiveHidden ? 'is-blurred' : ''}`}
                    src={activeMedia.url}
                    alt={`Ảnh ${post.author.display_name}, ${activeIndex + 1}`}
                    loading="lazy"
                  />
                  {isActiveHidden && (
                    <span className="media-sensitive-overlay">
                      <EyeOff size={22} />
                      <b>
                        {activeMedia.safety_label === 'nsfl'
                          ? 'Nội dung có thể bạo lực'
                          : 'Nội dung có thể nhạy cảm'}
                      </b>
                      <span>Chạm để xem ảnh</span>
                    </span>
                  )}
                </button>
              )}

              {activeMedia.is_ai_generated === true && <AIImageBadge result compact />}

              <button
                type="button"
                className="carousel-expand-btn"
                onClick={() => openMedia(activeIndex)}
                aria-label="Phóng to ảnh"
                title="Xem toàn màn hình"
              >
                <Expand size={15} />
              </button>

              {hasMultipleMedia && (
                <>
                  <span className="carousel-count" aria-live="polite">
                    <Layers size={13} />
                    <span>
                      {activeIndex + 1} / {post.media.length}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="carousel-arrow previous"
                    onClick={() => stepCarousel(-1)}
                    aria-label="Ảnh trước"
                    title="Ảnh trước"
                  >
                    <ChevronLeft size={22} />
                  </button>
                  <button
                    type="button"
                    className="carousel-arrow next"
                    onClick={() => stepCarousel(1)}
                    aria-label="Ảnh tiếp theo"
                    title="Ảnh tiếp theo"
                  >
                    <ChevronRight size={22} />
                  </button>
                  <div
                    className={`carousel-dots ${activeMedia.mime_type.startsWith('video/') ? 'carousel-dots-top' : ''}`}
                    role="tablist"
                    aria-label="Chuyển ảnh trong bài viết"
                  >
                    {post.media.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={idx === activeIndex}
                        aria-label={`Xem tệp ${idx + 1} trên ${post.media.length}`}
                        className={idx === activeIndex ? 'active' : ''}
                        onClick={() => setMediaIndex(idx)}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        <div className="post-actions">
          <button className={post.liked ? 'active-like' : ''} onClick={() => toggle('likes', post.liked)} aria-label="Thích bài viết">
            <Heart fill={post.liked ? 'currentColor' : 'none'} />
            <span>{post.likes_count || ''}</span>
          </button>
          <button
            className={repliesOpen ? 'comments-open' : ''}
            onClick={() => setRepliesOpen((open) => !open)}
            aria-expanded={repliesOpen}
            aria-label={repliesOpen ? 'Đóng bình luận' : 'Xem bình luận'}
          >
            <MessageCircle />
            <span>{post.replies_count || ''}</span>
          </button>
          <button className={post.reposted ? 'active-repost' : ''} onClick={() => toggle('reposts', post.reposted)} aria-label="Đăng lại bài viết">
            <Repeat2 />
            <span>{post.reposts_count || ''}</span>
          </button>
          <button onClick={sharePost} aria-label="Chia sẻ bài viết">
            <Send />
          </button>
          <button
            className={`bookmark-action ${post.bookmarked ? 'active-bookmark' : ''}`}
            onClick={() => toggle('bookmarks', post.bookmarked)}
            aria-label={post.bookmarked ? 'Bỏ lưu bài viết' : 'Lưu bài viết'}
          >
            <Bookmark fill={post.bookmarked ? 'currentColor' : 'none'} />
          </button>
          {user?.ai_assistant_enabled && (
            <button
              className={aiOpen ? 'ai-post-trigger active' : 'ai-post-trigger'}
              onClick={() => setAiOpen((open) => !open)}
              aria-label="Mở AI Assistant"
            >
              <Sparkles />
            </button>
          )}
        </div>

        <div className="post-interaction-counts">
          <button className="post-likes text-btn" onClick={() => setPeople('likes')}>
            {post.likes_count.toLocaleString('vi-VN')} lượt thích
          </button>
          <button className="text-btn" onClick={() => setPeople('reposts')}>
            {post.reposts_count.toLocaleString('vi-VN')} lượt đăng lại
          </button>
        </div>

        {error && !editing && <p className="form-error action-feedback" role="alert">{error}</p>}
        {message && <p className="form-success action-feedback" role="status">{message}</p>}
        {post.content && (
          <p className="post-content">
            <Link to={`/${post.author.username}`}>{post.author.username}</Link> {post.content}
          </p>
        )}

        {(post.moderation_status === 'review' ||
          (post.moderation_status === 'label' &&
            (post.moderation_policies || []).some((policy) => policy !== 'ai_transparency'))) && (
          <div className={`post-moderation-banner ${post.moderation_status}`}>
            <ShieldAlert size={15} />
            <div>
              <b>
                {post.moderation_status === 'review'
                  ? 'Nội dung đang được xem xét theo tiêu chuẩn cộng đồng'
                  : 'Lưu ý nội dung'}
              </b>
              {(post.moderation_policies?.length ?? 0) > 0 && (
                <span> · {post.moderation_policies!.map(formatPolicyLabel).join(', ')}</span>
              )}
              {post.moderation_reason && <p>{post.moderation_reason}</p>}
            </div>
          </div>
        )}

        {aiOpen && <AIAssistantPanel postId={post.id} />}
        {post.replies_count > 0 && !repliesOpen && (
          <button className="conversation-trigger" onClick={() => setRepliesOpen(true)}>
            Xem {post.replies_count} bình luận
          </button>
        )}
        {repliesOpen && (
          <RepliesPanel
            postId={post.id}
            authorUsername={post.author.username}
            onCountChange={(change) =>
              setPost((current) => ({
                ...current,
                replies_count: Math.max(0, current.replies_count + change),
              }))
            }
          />
        )}
      </div>

      {lightboxOpen && post.media.length > 0 && (
        <MediaLightbox
          items={post.media}
          index={activeIndex}
          authorName={post.author.display_name}
          revealedMedia={revealedMedia}
          onReveal={(mediaId) => setRevealedMedia((current) => ({ ...current, [mediaId]: true }))}
          onIndexChange={setMediaIndex}
          onClose={() => setLightboxOpen(false)}
        />
      )}

      {people && (
        <UserListDialog
          key={people}
          title={people === 'likes' ? 'Người thích bài viết' : 'Người đăng lại bài viết'}
          path={`/posts/${post.id}/${people}`}
          onClose={() => setPeople(null)}
        />
      )}
      {mediaDetails && <MediaDetailsDialog media={post.media} onClose={() => setMediaDetails(false)} />}
      {reporting && (
        <ReportDialog
          target={{ post_id: post.id }}
          onClose={() => setReporting(false)}
          onReported={() => {
            setReporting(false);
            setMessage('Đã gửi báo cáo cho quản trị viên.');
          }}
        />
      )}
      {moderating && (
        <Dialog title="Kiểm duyệt bài viết" onClose={() => setModerating(false)}>
          <ModerationActions target={{ kind: 'posts', id: post.id }} onRemoved={removeFromView} />
        </Dialog>
      )}
      {editing && (
        <Dialog title="Chỉnh sửa bài viết" onClose={() => setEditing(false)} busy={busy}>
          <form className="feature-form" onSubmit={savePost}>
            <label>
              Nội dung
              <textarea
                autoFocus
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={500}
                rows={5}
                required
                disabled={busy}
              />
            </label>
            <small>{draft.length}/500 ký tự · Chỉnh sửa nội dung văn bản</small>
            {error && <p className="form-error" role="alert">{error}</p>}
            <footer>
              <button type="button" className="secondary-btn" disabled={busy} onClick={() => setEditing(false)}>
                Hủy
              </button>
              <button className="primary-btn" disabled={busy || !draft.trim()}>
                {busy ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </footer>
          </form>
        </Dialog>
      )}
    </article>
  );
}
