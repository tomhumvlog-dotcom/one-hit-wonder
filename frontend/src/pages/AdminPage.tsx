import { Bot, CheckCircle2, Flag, ShieldAlert, Trash2 } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../App';
import { ModerationActions } from '../components/ModerationActions';
import { Empty, ErrorState, Loading } from '../components/States';
import { formatPolicyLabel, formatSafetyLabel, STATUS_LABELS } from '../moderationLabels';
import type { Page, Post } from '../types';

type Report = { id: string; reporter_id: string; post_id?: string; user_id?: string; reason: string; details?: string; status: 'open' | 'reviewing' | 'resolved' | 'rejected'; resolution_note?: string; created_at: string };
type Target = { kind: 'posts' | 'users'; id: string };
type AdminTab = 'ai-queue' | 'reports';

function AIQueueCard({ post, onResolved }: { post: Post; onResolved: (postId: string, nextStatus?: Post['moderation_status']) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = post.moderation_status || 'pending';

  const act = async (action: 'unblock' | 'block' | 'delete') => {
    if (busy) return;
    if (action === 'delete' && !window.confirm('Xóa vĩnh viễn bài viết này? Thao tác này không thể hoàn tác.')) return;
    setBusy(true); setError('');
    try {
      await api(`/admin/posts/${post.id}${action === 'delete' ? '' : `/${action}`}`, {
        method: action === 'delete' ? 'DELETE' : 'PATCH',
      });
      if (action === 'unblock' || action === 'delete') onResolved(post.id);
      else onResolved(post.id, 'block');
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="report-card surface ai-queue-card">
      <div className="report-icon"><Bot /></div>
      <div className="report-content">
        <div className="ai-queue-header">
          <span className={`ai-status-pill ${status}`}>{STATUS_LABELS[status]}</span>
          {post.moderation_confidence != null && (
            <small className="muted">Độ tin cậy: {Math.round(post.moderation_confidence * 100)}%</small>
          )}
          <small className="muted">· @{post.author.username} · {new Date(post.created_at).toLocaleString('vi-VN')}</small>
        </div>
        {(post.moderation_policies?.length ?? 0) > 0 && (
          <div className="ai-policy-chips">
            {post.moderation_policies!.map((policy) => (
              <span className="ai-policy-chip" key={policy}>{formatPolicyLabel(policy)}</span>
            ))}
          </div>
        )}
        {post.moderation_reason && <p className="ai-queue-reason"><b>Phân tích AI:</b> {post.moderation_reason}</p>}
        {post.content && <p className="ai-queue-post-text">{post.content}</p>}
        {post.media.length > 0 && (
          <div className="ai-queue-media-summary">
            {post.media.map((item, idx) => (
              <div className="ai-queue-media-item" key={item.id}>
                {item.mime_type.startsWith('image/') && <img src={item.url} alt={`Tệp ${idx + 1}`} />}
                <div>
                  <small>
                    Tệp {idx + 1}: {item.is_ai_generated ? 'Ảnh AI tạo' : 'Ảnh thường'}
                    {item.safety_label ? ` · ${formatSafetyLabel(item.safety_label)}` : ''}
                  </small>
                  {item.ocr_text && <p className="ai-ocr-snippet"><b>OCR:</b> {item.ocr_text}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="report-target">Mã bài viết: <code>{post.id}</code></p>
        {!post.is_blocked && <Link className="notification-post-link" to={`/posts/${post.id}`}>Xem bài viết</Link>}
        <div className="report-actions">
          <button className="primary-btn" disabled={busy} onClick={() => act('unblock')}>
            {post.is_blocked ? 'Khôi phục bài viết' : 'Giữ bài (An toàn)'}
          </button>
          {!post.is_blocked && (
            <button className="secondary-btn" disabled={busy} onClick={() => act('block')}>Ẩn bài</button>
          )}
          <button className="secondary-btn danger" disabled={busy} onClick={() => act('delete')}>
            <Trash2 size={14} /> Xóa bài
          </button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </article>
  );
}

function ReportCard({ report, onUpdate }: { report: Report; onUpdate: (report: Report) => void }) {
  const [note, setNote] = useState(report.resolution_note || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const resolve = async (status: Report['status']) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const next = await api<Report>(`/admin/reports/${report.id}`, { method: 'PATCH', body: JSON.stringify({ status, resolution_note: note.trim() || null }) });
      onUpdate(next);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  };
  const target: Target | null = report.post_id ? { kind: 'posts', id: report.post_id } : report.user_id ? { kind: 'users', id: report.user_id } : null;
  return <article className="report-card surface">
    <div className="report-icon"><ShieldAlert /></div><div className="report-content">
      <p className="eyebrow">{report.post_id ? 'BÁO CÁO BÀI VIẾT' : 'BÁO CÁO NGƯỜI DÙNG'}</p><h3>{report.reason}</h3>
      <p>{report.details || 'Không có mô tả bổ sung.'}</p><small>{new Date(report.created_at).toLocaleString('vi-VN')} · {report.status === 'open' ? 'Đang chờ' : report.status === 'reviewing' ? 'Đang xem xét' : report.status === 'resolved' ? 'Đã xử lý' : 'Đã bỏ qua'}</small>
      {target && <p className="report-target">{target.kind === 'posts' ? 'Mã bài viết' : 'Mã tài khoản'}: <code>{target.id}</code></p>}
      {report.post_id && <Link className="notification-post-link" to={`/posts/${report.post_id}`}>Xem bài viết</Link>}
      {target && <ModerationActions target={target} />}
      <label className="resolution-note">Ghi chú xử lý<textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={2} disabled={busy} /></label>
      <div className="report-actions">
        {report.status !== 'open' && <button className="secondary-btn" disabled={busy} onClick={() => resolve('open')}>Mở lại</button>}
        {report.status !== 'reviewing' && <button className="secondary-btn" disabled={busy} onClick={() => resolve('reviewing')}>Đang xem xét</button>}
        <button className="secondary-btn" disabled={busy} onClick={() => resolve('rejected')}>Bỏ qua</button>
        <button className="primary-btn" disabled={busy} onClick={() => resolve('resolved')}>{busy ? 'Đang lưu...' : 'Đã xử lý'}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  </article>;
}

export function AdminPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<AdminTab>('ai-queue');

  const [queuePosts, setQueuePosts] = useState<Post[]>([]);
  const [queueFilter, setQueueFilter] = useState('');
  const [queueTotal, setQueueTotal] = useState(0);
  const [queueBusy, setQueueBusy] = useState(true);
  const [queueError, setQueueError] = useState('');
  const queueRequest = useRef<AbortController | null>(null);

  const [reports, setReports] = useState<Report[]>([]);
  const [filter, setFilter] = useState('');
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [targetKind, setTargetKind] = useState<Target['kind']>('posts');
  const [target, setTarget] = useState<Target | null>(null);
  const loadRequest = useRef<AbortController | null>(null);

  const loadQueue = useCallback(async (offset = 0) => {
    if (user?.role !== 'admin') return;
    queueRequest.current?.abort();
    const controller = new AbortController();
    queueRequest.current = controller;
    setQueueBusy(true); setQueueError('');
    try {
      const page = await api<Page<Post>>(
        `/admin/moderation-queue?offset=${offset}&limit=20${queueFilter ? `&moderation_status=${queueFilter}` : ''}`,
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setQueuePosts((current) => offset ? [...current, ...page.items] : page.items);
      setQueueTotal(page.total);
    } catch (reason) {
      if (!controller.signal.aborted) setQueueError((reason as Error).message);
    } finally {
      if (!controller.signal.aborted) setQueueBusy(false);
    }
  }, [user?.role, queueFilter]);

  const load = useCallback(async (offset = 0) => {
    if (user?.role !== 'admin') return;
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    setBusy(true); setError('');
    try {
      const page = await api<Page<Report>>(`/admin/reports?offset=${offset}&limit=20${filter ? `&report_status=${filter}` : ''}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setReports((current) => offset ? [...current, ...page.items] : page.items); setTotal(page.total);
    } catch (reason) { if (!controller.signal.aborted) setError((reason as Error).message); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }, [user?.role, filter]);

  useEffect(() => { setQueuePosts([]); loadQueue(); return () => queueRequest.current?.abort(); }, [loadQueue]);
  useEffect(() => { setReports([]); load(); return () => loadRequest.current?.abort(); }, [load]);

  if (user?.role !== 'admin') return <Navigate to="/" replace />;
  const selectTarget = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setTarget({ kind: targetKind, id: String(values.get('target_id')).trim() });
  };
  const updateReport = (next: Report) => {
    setReports((current) => current.map((report) => report.id === next.id ? next : report).filter((report) => !filter || report.status === filter));
    if (filter && next.status !== filter) setTotal((value) => Math.max(0, value - 1));
  };
  const handleQueueResolved = (postId: string, nextStatus?: Post['moderation_status']) => {
    if (!nextStatus) {
      setQueuePosts((current) => current.filter((item) => item.id !== postId));
      setQueueTotal((value) => Math.max(0, value - 1));
      return;
    }
    setQueuePosts((current) =>
      current
        .map((item) => item.id === postId ? { ...item, is_blocked: true, moderation_status: nextStatus } : item)
        .filter((item) => !queueFilter || item.moderation_status === queueFilter),
    );
  };

  return <>
    <div className="page-header"><p className="eyebrow">TRUNG TÂM AN TOÀN</p><h1>Kiểm duyệt</h1>
      <div className="admin-summary">
        <span><Bot /><b>{queueTotal}</b> bài AI gắn cờ</span>
        <span><Flag /><b>{total}</b> báo cáo người dùng</span>
        <span><CheckCircle2 />Duyệt nhanh bài AI cảnh báo hoặc xử lý báo cáo bên dưới.</span>
      </div>
    </div>
    <div className="admin-tabs" role="tablist">
      <button role="tab" aria-selected={tab === 'ai-queue'} className={tab === 'ai-queue' ? 'active' : ''} onClick={() => setTab('ai-queue')}>
        Hàng đợi AI ({queueTotal})
      </button>
      <button role="tab" aria-selected={tab === 'reports'} className={tab === 'reports' ? 'active' : ''} onClick={() => setTab('reports')}>
        Báo cáo người dùng ({total})
      </button>
    </div>

    {tab === 'ai-queue' ? (
      <>
        <div className="admin-filter"><label>Trạng thái AI<select value={queueFilter} onChange={(event) => setQueueFilter(event.target.value)}><option value="">Tất cả cần xử lý (Chờ duyệt & Đã ẩn)</option><option value="review">Chờ Admin xem xét</option><option value="block">Đã ẩn tự động</option></select></label></div>
        {queueError && <ErrorState message={queueError} retry={() => loadQueue(queuePosts.length)} />}
        <div className="report-list">{queuePosts.map((post) => <AIQueueCard key={post.id} post={post} onResolved={handleQueueResolved} />)}</div>
        {queueBusy ? <Loading /> : !queuePosts.length && !queueError ? <Empty title="Hàng đợi trống" text="Chưa có bài viết nào bị AI gắn cờ cần xem xét." /> : null}
        {!queueBusy && !queueError && queuePosts.length < queueTotal && <button className="secondary-btn load-more" onClick={() => loadQueue(queuePosts.length)}>Xem thêm</button>}
      </>
    ) : (
      <>
        <section className="admin-target surface">
          <h2>Quản lý bài viết / tài khoản</h2><p>Dùng mã từ báo cáo để xử lý hoặc khôi phục bài viết, tài khoản.</p>
          <form className="feature-form" onSubmit={selectTarget}><label>Đối tượng<select value={targetKind} onChange={(event) => setTargetKind(event.target.value as Target['kind'])}><option value="posts">Bài viết</option><option value="users">Tài khoản</option></select></label>
            <label>Mã đối tượng<input name="target_id" required pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}" placeholder="Dán mã bài viết hoặc tài khoản" title="Mã UUID gồm 36 ký tự" /></label><button className="secondary-btn">Mở công cụ kiểm duyệt</button></form>
          {target && <ModerationActions key={`${target.kind}-${target.id}`} target={target} />}
        </section>
        <div className="admin-filter"><label>Trạng thái báo cáo<select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">Tất cả</option><option value="open">Đang chờ</option><option value="reviewing">Đang xem xét</option><option value="resolved">Đã xử lý</option><option value="rejected">Đã bỏ qua</option></select></label></div>
        {error && <ErrorState message={error} retry={() => load(reports.length)} />}
        <div className="report-list">{reports.map((report) => <ReportCard key={report.id} report={report} onUpdate={updateReport} />)}</div>
        {busy ? <Loading /> : !reports.length && !error ? <Empty title="Không có báo cáo" text="Không có báo cáo nào phù hợp với bộ lọc hiện tại." /> : null}
        {!busy && !error && reports.length < total && <button className="secondary-btn load-more" onClick={() => load(reports.length)}>Xem thêm</button>}
      </>
    )}
  </>;
}
