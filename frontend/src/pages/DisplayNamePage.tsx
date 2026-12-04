import { Check, ImagePlus, LoaderCircle, UserRound, X } from 'lucide-react';
import { FormEvent, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../App';
import { Avatar } from '../components/Avatar';
import { AvatarCropDialog } from '../components/AvatarCropDialog';
import type { Media, User } from '../types';

const RESERVED_TERMS = [
  'admin', 'administrator', 'moderator', 'mod', 'official', 'verified',
  'doctor', 'professor', 'phd', 'mba', 'master', 'bachelor', 'thạc', 'sĩ', 'tiến', 'giáo', 'giảng',
  'fuck', 'shit', 'bitch', 'bastard', 'asshole', 'địt', 'đụ', 'đéo', 'đm', 'dm', 'lồn', 'cặc', 'buồi', 'cc',
];

export function DisplayNamePage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const avatarInput = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!user) return null;

  const name = displayName.trim();
  const tokens = name.toLocaleLowerCase().split(/[._]+/).filter(Boolean);
  const hasValidLength = name.length >= 6 && name.length <= 16;
  const hasAllowedCharacters = /^[a-z0-9._]+$/i.test(name) && /[a-z0-9]/i.test(name);
  const hasNoSpaces = !/\s/.test(name);
  const hasNoReservedTerms = !tokens.some((token) => RESERVED_TERMS.includes(token) || /^(dr|prof|mr|mrs|ms)/.test(token));
  const phone = phoneNumber.trim();
  const phoneDigits = phone.replace(/\D/g, '');
  const phoneValid = !phone || (/^\+?[0-9().\- ]+$/.test(phone) && phoneDigits.length >= 7 && phoneDigits.length <= 15);
  const checks = [
    { label: 'Tên dài từ 6 đến 16 ký tự', valid: hasValidLength },
    { label: 'Chỉ dùng chữ, số, dấu chấm (.) hoặc gạch dưới (_)', valid: hasAllowedCharacters },
    { label: 'Không có khoảng trắng ở giữa', valid: Boolean(name) && hasNoSpaces },
    { label: 'Không dùng chức danh, học vị hoặc từ cấm cơ bản', valid: Boolean(name) && hasNoReservedTerms }
  ];
  const allValid = checks.every((check) => check.valid) && phoneValid;

  const cropAvatar = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Hãy chọn tệp ảnh hợp lệ.');
      return;
    }
    setError('');
    setAvatarFile(file);
  };

  const uploadAvatar = async (blob: Blob) => {
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', blob, 'avatar.jpg');
      const uploaded = await api<Media>('/media', { method: 'POST', body });
      if (uploaded.moderation_score != null) {
        setAvatarUrl(uploaded.url);
        setAvatarFile(null);
      } else {
        await api(`/media/${uploaded.id}`, { method: 'DELETE' });
        throw new Error('Không nhận được kết quả kiểm duyệt ảnh. Ảnh đại diện chưa được lưu.');
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !allValid) return;
    setBusy(true);
    setError('');
    try {
      const updated = await api<User>('/users/me/display-name', {
        method: 'PATCH',
        body: JSON.stringify({
          display_name: name,
          phone_number: phone || null,
          avatar_url: avatarUrl,
        }),
      });
      setUser(updated);
      navigate('/', { replace: true });
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page display-name-page">
      <div className="auth-glow one" /><div className="auth-glow two" />
      <section className="auth-card-wrap">
        <div className="auth-card display-name-card">
          <div className="display-name-icon"><UserRound /></div>
          <p className="eyebrow">HOÀN TẤT HỒ SƠ</p>
          <h1>Thiết lập hồ sơ</h1>
          <p className="display-name-intro">Chọn tên mọi người sẽ thấy. Username @{user.username} không thay đổi. Ảnh đại diện và số điện thoại đều tùy chọn; số điện thoại luôn riêng tư. Bộ lọc từ cấm là cơ bản và không thể nhận diện mọi cách viết biến thể.</p>
          <form onSubmit={submit}>
            <div className="onboarding-avatar">
              <Avatar user={{ ...user, avatar_url: avatarUrl || user.avatar_url }} size={82} />
              <div>
                <b>Ảnh đại diện <span>(không bắt buộc)</span></b>
                <button type="button" className="secondary-btn" onClick={() => avatarInput.current?.click()} disabled={busy}>
                  <ImagePlus size={16} /> {avatarUrl ? 'Đổi ảnh' : 'Tải ảnh lên'}
                </button>
                {avatarUrl && <button type="button" className="text-btn" onClick={() => setAvatarUrl(null)} disabled={busy}>Xóa ảnh đã chọn</button>}
              </div>
              <input ref={avatarInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(event) => { cropAvatar(event.target.files?.[0]); event.currentTarget.value = ''; }} />
            </div>

            <label htmlFor="display-name">Tên hiển thị <span className="required-mark">Bắt buộc</span></label>
            <input
              id="display-name"
              name="display_name"
              autoFocus
              maxLength={16}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Ví dụ: linh.nguyen hoặc Linh_27"
              aria-describedby="display-name-checks"
            />
            <ul className="display-name-checks" id="display-name-checks">
              {checks.map(({ label, valid }) => (
                <li key={label} className={!name ? 'pending' : valid ? 'valid' : 'invalid'}>
                  {valid ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
                  <span>{label}</span>
                </li>
              ))}
            </ul>
            <p className="display-name-count">{name.length}/16</p>

            <label htmlFor="phone-number">Số điện thoại <span>(không bắt buộc)</span></label>
            <input
              id="phone-number"
              name="phone_number"
              type="tel"
              autoComplete="tel"
              value={phoneNumber}
              onChange={(event) => setPhoneNumber(event.target.value)}
              placeholder="Ví dụ: +84 912 345 678"
              aria-describedby="phone-check"
            />
            <p id="phone-check" className={`onboarding-phone-check ${phoneValid ? phone ? 'valid' : 'pending' : 'invalid'}`}>
              {phoneValid ? <Check size={15} /> : <X size={15} />}
              {phone ? phoneValid ? 'Định dạng số điện thoại hợp lệ' : 'Nhập 7–15 chữ số, có thể dùng dấu +, dấu cách, ngoặc hoặc gạch ngang' : 'Có thể thêm sau trong Cài đặt'}
            </p>
            {!phone && <p className="onboarding-privacy">Số điện thoại không hiển thị công khai.</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="auth-submit" disabled={busy || !allValid}>
              {busy ? <LoaderCircle className="spin" /> : <><span>Lưu và tiếp tục</span><Check /></>}
            </button>
          </form>
        </div>
      </section>
      {avatarFile && <AvatarCropDialog file={avatarFile} busy={busy} onCancel={() => setAvatarFile(null)} onSave={uploadAvatar} />}
    </main>
  );
}
