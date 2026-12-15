import { useState } from 'react';
import { ArrowLeft, CheckCircle2, LoaderCircle, ShieldAlert, ShieldCheck, Upload, XCircle } from 'lucide-react';

type Result = {
  filename: string;
  decision: 'APPROVED' | 'REJECTED';
  category?: string | null;
  reason?: string | null;
};

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1';

export function ModerationResultsPage() {
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!files.length || busy) return;
    setBusy(true);
    setError('');
    setResults([]);
    try {
      const body = new FormData();
      files.forEach((file) => body.append('files', file));
      const response = await fetch(`${API_URL}/moderation-check/images`, { method: 'POST', body });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = typeof payload.detail === 'string' ? payload.detail : 'Không thể kiểm tra ảnh.';
        throw new Error(detail);
      }
      setResults(payload as Result[]);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => { setFiles([]); setResults([]); setError(''); };
  const approvedCount = results.filter((result) => result.decision === 'APPROVED').length;
  const rejectedCount = results.length - approvedCount;

  return <main className="moderation-standalone">
    <header className="moderation-standalone-header">
      <a href="/" aria-label="Quay lại website"><ArrowLeft size={18} /> Quay lại website</a>
      <span><ShieldCheck size={20} /> KIỂM DUYỆT RIÊNG</span>
    </header>
    <section className="moderation-standalone-card">
      <p className="eyebrow">KIỂM TRA ẢNH</p>
      <h1>Kết quả kiểm duyệt</h1>
      <p className="moderation-standalone-description">Chọn tối đa 10 ảnh để kiểm tra riêng. Ảnh chỉ được gửi để kiểm duyệt, không đăng lên website và kết quả không được lưu thành lịch sử.</p>
      <label className="moderation-file-picker">
        <Upload size={20} />
        <span>{files.length ? `${files.length} ảnh đã chọn` : 'Chọn ảnh để kiểm tra'}</span>
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={(event) => { setFiles(Array.from(event.target.files || []).slice(0, 10)); setResults([]); setError(''); }} />
      </label>
      {files.length > 0 && <ul className="moderation-file-list">{files.map((file, index) => <li key={`${file.name}-${index}`}>{file.name}</li>)}</ul>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="moderation-standalone-actions">
        <button className="primary-btn" onClick={submit} disabled={!files.length || busy}>
          {busy ? <><LoaderCircle className="spin" size={17} /> Đang kiểm tra...</> : 'Kiểm tra ảnh'}
        </button>
        {(results.length > 0 || error) && <button className="secondary-btn" onClick={reset}>Xóa kết quả</button>}
      </div>
      {results.length > 0 && <section className="moderation-results" aria-live="polite">
        <div className="moderation-summary"><span><ShieldCheck size={17} /> Được duyệt: {approvedCount}</span><span><ShieldAlert size={17} /> Bị từ chối: {rejectedCount}</span></div>
        {results.map((result, index) => <article className={`moderation-result ${result.decision.toLowerCase()}`} key={`${result.filename}-${index}`}>
          {result.decision === 'APPROVED' ? <CheckCircle2 /> : <XCircle />}
          <div><b>{result.filename}</b><strong>{result.decision === 'APPROVED' ? 'ĐƯỢC DUYỆT' : 'BỊ TỪ CHỐI'}</strong>
            {result.decision === 'REJECTED' && <small>{result.category || 'Vi phạm tiêu chuẩn'}{result.reason ? ` · ${result.reason}` : ''}</small>}
          </div>
        </article>)}
      </section>}
    </section>
  </main>;
}
