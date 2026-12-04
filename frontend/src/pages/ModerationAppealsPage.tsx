import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Empty, ErrorState, Loading } from '../components/States';
import type { ModerationCase } from '../types';

export function ModerationAppealsPage() {
  const [cases, setCases] = useState<ModerationCase[]>([]);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      setCases(await api<ModerationCase[]>('/moderation/cases/mine'));
    } catch (reason) { setError((reason as Error).message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const appeal = async (item: ModerationCase) => {
    const message = messages[item.id]?.trim() || '';
    if (message.length < 10) return;
    setBusyId(item.id); setError('');
    try {
      await api(`/moderation/cases/${item.id}/appeal`, { method: 'POST', body: JSON.stringify({ message }) });
      await load();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusyId(null); }
  };

  return <>
    <div className="page-header"><p className="eyebrow">HỖ TRỢ KIỂM DUYỆT</p><h1>Yêu cầu xem lại</h1><p className="muted">Nội dung bị từ chối không được công khai trong lúc chờ xem xét.</p></div>
    {error && <ErrorState message={error} retry={load} />}
    {!cases.length && !error ? <Empty title="Không có nội dung bị từ chối" text="Nếu bài viết hoặc media bị bộ lọc từ chối, hồ sơ và lựa chọn gửi yêu cầu xem lại sẽ hiện ở đây." /> : <div className="moderation-case-list">{cases.map((item) => <article className="moderation-appeal-card surface" key={item.id}>
      <div className="admin-summary"><span>{item.content_type} · {item.score}/100</span><span>{item.status === 'rejected' ? 'Bị từ chối' : item.status === 'appealed' ? 'Đang xem xét' : item.status === 'approved' ? 'Được duyệt lại' : 'Từ chối được giữ nguyên'}</span></div>
      <p>{item.content_snapshot || 'Nội dung media riêng tư.'}</p><p><b>Lý do:</b> {item.rationale}</p><a className="notification-post-link" href={item.policy_url} target="_blank" rel="noreferrer">Chính sách tham chiếu</a>
      {item.status === 'rejected' && <><label className="resolution-note">Vì sao bạn muốn yêu cầu xem lại?<textarea rows={3} maxLength={2000} value={messages[item.id] || ''} onChange={(event) => setMessages((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Bổ sung ngữ cảnh, trích dẫn, mục đích giáo dục/báo chí hoặc thông tin liên quan." /></label><button className="secondary-btn" disabled={busyId === item.id || (messages[item.id] || '').trim().length < 10} onClick={() => appeal(item)}>{busyId === item.id ? 'Đang gửi...' : 'Gửi yêu cầu xem lại'}</button></>}
      {item.status === 'appealed' && <p className="form-success">Yêu cầu của bạn đã được gửi; đang chờ quản trị viên xem xét.</p>}
      {item.resolution_note && <p><b>Kết quả xem xét:</b> {item.resolution_note}</p>}
    </article>)}</div>}
    {!error && cases.length > 0 && <button className="secondary-btn load-more" onClick={load}>Làm mới trạng thái</button>}
  </>;
}
