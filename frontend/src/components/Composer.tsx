import { ChevronLeft, ChevronRight, ImagePlus, Layers, LoaderCircle, Send, ShieldAlert, Sparkles, Video, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../App';
import type { Media, Post } from '../types';
import { Avatar } from './Avatar';
import { AICaptionAssistant } from './AICaptionAssistant';
import { AIWritingTools } from './AIWritingTools';

const MAX_MEDIA = 10;
const MAX_SHORT_SECONDS = 60;

type PendingUpload = {
  tempId: string;
  previewUrl: string;
  isVideo: boolean;
  name: string;
};

function getVideoDuration(file: File) {
  return new Promise<number>((resolve, reject) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(video.duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không thể đọc video này.'));
    };
    video.src = url;
  });
}

export function Composer({ onCreated, variant = 'post' }: { onCreated: (post: Post) => void; variant?: 'post' | 'short' }) {
  const { user } = useAuth();
  const [content, setContent] = useState('');
  const [media, setMedia] = useState<Media[]>([]);
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [busy, setBusy] = useState(false);
  const [captionTarget, setCaptionTarget] = useState<Media | null>(null);
  const [error, setError] = useState('');
  const [aiOpen, setAiOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingUrlsRef = useRef<string[]>([]);
  const isShort = variant === 'short';
  const maxMedia = isShort ? 1 : MAX_MEDIA;

  useEffect(() => {
    return () => {
      pendingUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const upload = async (files?: FileList | null) => {
    if (!files?.length || busy) return;
    const selected = Array.from(files);
    if (media.length + selected.length > maxMedia) {
      setError(isShort ? 'Mỗi short chỉ gồm một video.' : `Mỗi bài viết được đăng tối đa ${MAX_MEDIA} ảnh hoặc video.`);
      if (fileRef.current) fileRef.current.value = '';
      return;
    }

    const batchPending: PendingUpload[] = selected.map((file, idx) => {
      const previewUrl = URL.createObjectURL(file);
      pendingUrlsRef.current.push(previewUrl);
      return {
        tempId: `${Date.now()}-${idx}`,
        previewUrl,
        isVideo: file.type.startsWith('video/'),
        name: file.name,
      };
    });

    try {
      setBusy(true);
      setError('');
      if (isShort) {
        const file = selected[0];
        if (!['video/mp4', 'video/webm'].includes(file.type)) {
          throw new Error('Short chỉ hỗ trợ video MP4 hoặc WebM.');
        }
        const duration = await getVideoDuration(file);
        if (!Number.isFinite(duration) || duration > MAX_SHORT_SECONDS) {
          throw new Error('Short không được dài quá 60 giây.');
        }
      }

      setPending(batchPending);

      const results = await Promise.allSettled(
        selected.map(async (file, idx) => {
          const body = new FormData();
          body.append('file', file);
          const created = await api<Media>('/media', { method: 'POST', body });
          const tempId = batchPending[idx].tempId;
          setPending((current) => current.filter((item) => item.tempId !== tempId));
          return created;
        }),
      );

      const uploaded = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
      if (uploaded.length) {
        setMedia((current) => [...current, ...uploaded]);
      }

      const failed = results.find((result) => result.status === 'rejected');
      if (failed?.status === 'rejected') {
        setError((failed.reason as Error).message);
        return;
      }
      if (uploaded.some((item) => item.moderation_status === 'review')) {
        setError('Ảnh bị từ chối vì có thể vi phạm chính sách cộng đồng.');
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      batchPending.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      pendingUrlsRef.current = pendingUrlsRef.current.filter(
        (url) => !batchPending.some((item) => item.previewUrl === url),
      );
      setPending([]);
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removeMedia = async (item: Media) => {
    if (captionTarget?.id === item.id) setCaptionTarget(null);
    setMedia((current) => current.filter(({ id }) => id !== item.id));
    try {
      await api(`/media/${item.id}`, { method: 'DELETE' });
    } catch (reason) {
      setMedia((current) => (current.some(({ id }) => id === item.id) ? current : [...current, item]));
      setError((reason as Error).message);
    }
  };

  const moveMedia = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= media.length) return;
    setMedia((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const submit = async () => {
    if (isShort && media.length !== 1) {
      setError('Hãy chọn một video trước khi đăng short.');
      return;
    }
    if (!content.trim() && !media.length) return;
    try {
      setBusy(true);
      setError('');
      const post = await api<Post>('/posts', {
        method: 'POST',
        body: JSON.stringify({ content, media_ids: media.map(({ id }) => id), is_short: isShort }),
      });
      setContent('');
      setMedia([]);
      onCreated(post);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!user) return null;
  const totalVisibleMedia = media.length + pending.length;

  return (
    <section className={`composer surface ${isShort ? 'short-composer' : ''}`}>
      <Avatar user={user} />
      <div className="composer-body">
        {isShort && (
          <p className="short-upload-hint">
            <Video /> Chọn video dọc MP4/WebM, tối đa 60 giây
          </p>
        )}
        <textarea
          autoFocus
          value={content}
          onChange={(event) => setContent(event.target.value.slice(0, 500))}
          placeholder={isShort ? 'Viết chú thích cho short...' : 'Bạn đang nghĩ gì? Chia sẻ khoảnh khắc...'}
          rows={3}
        />

        {totalVisibleMedia > 0 && (
          <>
            {!isShort && totalVisibleMedia > 1 && (
              <div className="composer-media-summary">
                <Layers size={14} />
                <span>
                  Đã chọn {media.length}/{maxMedia} tệp
                  {pending.length > 0 ? ` · Đang tải ${pending.length} tệp...` : ' · Dùng mũi tên để sắp xếp thứ tự'}
                </span>
              </div>
            )}
            <div className={`media-preview-grid ${totalVisibleMedia === 1 ? 'single' : ''}`}>
              {media.map((item, idx) => (
                <div className="media-preview" key={item.id}>
                  {item.mime_type.startsWith('video/') ? (
                    <video src={item.url} controls />
                  ) : (
                    <img src={item.url} alt={`Ảnh chuẩn bị đăng ${idx + 1}`} />
                  )}
                  {media.length > 1 && <span className="media-order-badge">{idx + 1}</span>}
                  {item.is_ai_generated && (
                    <span className="ai-image-label">
                      <Sparkles size={13} /> Ảnh AI
                    </span>
                  )}
                  {(item.safety_label === 'nsfw' || item.safety_label === 'nsfl') && (
                    <span className="safety-image-label">
                      <ShieldAlert size={13} /> Nhạy cảm
                    </span>
                  )}
                  {media.length > 1 && (
                    <div className="media-reorder-controls">
                      <button
                        type="button"
                        disabled={idx === 0 || busy}
                        onClick={() => moveMedia(idx, -1)}
                        aria-label={`Di chuyển tệp ${idx + 1} lên trước`}
                        title="Đưa lên trước"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === media.length - 1 || busy}
                        onClick={() => moveMedia(idx, 1)}
                        aria-label={`Di chuyển tệp ${idx + 1} ra sau`}
                        title="Đưa ra sau"
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    className="media-remove"
                    onClick={() => removeMedia(item)}
                    aria-label="Xóa tệp"
                  >
                    <X />
                  </button>
                  {user.ai_assistant_enabled && item.mime_type.startsWith('image/') && (
                    <button
                      type="button"
                      className="media-caption"
                      onClick={() => {
                        setCaptionTarget(item);
                        setAiOpen(false);
                      }}
                      aria-label="Trò chuyện với AI để tạo caption"
                    >
                      <Sparkles />
                      <span>AI tạo caption</span>
                    </button>
                  )}
                </div>
              ))}

              {pending.map((item) => (
                <div className="media-preview is-uploading" key={item.tempId}>
                  {item.isVideo ? (
                    <video src={item.previewUrl} muted />
                  ) : (
                    <img src={item.previewUrl} alt={item.name} />
                  )}
                  <div className="media-upload-overlay">
                    <LoaderCircle className="spin" size={22} />
                    <span>Đang phân tích...</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {error && (
          <p className="form-error" role="alert" aria-live="assertive">
            {error}
          </p>
        )}
        {captionTarget && (
          <AICaptionAssistant
            key={captionTarget.id}
            media={captionTarget}
            onUse={(caption) => {
              setContent(caption);
              setCaptionTarget(null);
            }}
            onClose={() => setCaptionTarget(null)}
          />
        )}
        {aiOpen && (
          <AIWritingTools
            content={content}
            onUse={(next) => {
              setContent(next);
              setAiOpen(false);
            }}
            onClose={() => setAiOpen(false)}
          />
        )}
        <div className="composer-actions">
          <button
            type="button"
            className="icon-btn accent"
            disabled={busy || media.length >= maxMedia}
            onClick={() => fileRef.current?.click()}
            aria-label={isShort ? 'Thêm short video' : 'Thêm ảnh hoặc video'}
            title={isShort ? 'Thêm short video' : `Thêm ảnh hoặc video (${media.length}/${maxMedia})`}
          >
            {isShort ? <Video size={20} /> : <ImagePlus size={20} />}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept={
              isShort
                ? 'video/mp4,video/webm'
                : 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm'
            }
            multiple={!isShort}
            hidden
            onChange={(event) => upload(event.target.files)}
          />
          {user.ai_assistant_enabled && (
            <button
              type="button"
              className={aiOpen ? 'icon-btn ai-trigger active' : 'icon-btn ai-trigger'}
              disabled={busy}
              onClick={() => {
                setAiOpen((open) => !open);
                setCaptionTarget(null);
              }}
              aria-label="AI hỗ trợ viết"
            >
              <Sparkles size={19} />
            </button>
          )}
          <span className={content.length > 450 ? 'counter warn' : 'counter'}>{500 - content.length}</span>
          <button
            type="button"
            className="primary-btn"
            disabled={busy || (isShort ? media.length !== 1 : !content.trim() && !media.length)}
            onClick={submit}
          >
            {busy ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />} {isShort ? 'Đăng short' : 'Đăng'}
          </button>
        </div>
      </div>
    </section>
  );
}
