import {
  Bot,
  Camera,
  Check,
  ChevronRight,
  Image as ImageIcon,
  ImageOff,
  ImagePlus,
  KeyRound,
  LoaderCircle,
  Monitor,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import { FormEvent, useRef, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../App';
import { Avatar } from '../components/Avatar';
import { AvatarCropDialog } from '../components/AvatarCropDialog';
import {
  applyTheme,
  applyWallpaper,
  compressWallpaperFile,
  DEFAULT_WALLPAPER,
  getSavedTheme,
  getSavedWallpaper,
  resolveTheme,
  WALLPAPER_PRESETS,
  type ThemeMode,
  type WallpaperPresetId,
  type WallpaperSettings,
} from '../theme';
import type { Media, User } from '../types';

export function SettingsPage() {
  const { user, setUser, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [googleApiKey, setGoogleApiKey] = useState('');
  const [notice, setNotice] = useState('');
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());
  const [wallpaper, setWallpaper] = useState<WallpaperSettings>(() => getSavedWallpaper());
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const avatarInput = useRef<HTMLInputElement>(null);
  const wallpaperInput = useRef<HTMLInputElement>(null);
  if (!user) return null;

  const resolvedTheme = resolveTheme(theme);

  const persistUser = (next: User) => {
    setUser(next);
    localStorage.setItem('user', JSON.stringify(next));
  };

  const changeTheme = (next: ThemeMode) => {
    setTheme(next);
    applyTheme(next);
    setNotice(
      next === 'light'
        ? 'Đã chuyển sang giao diện sáng.'
        : next === 'dark'
          ? 'Đã chuyển sang giao diện tối.'
          : 'Đã chuyển giao diện theo thiết lập hệ thống.',
    );
  };

  const updateWallpaper = (next: WallpaperSettings, feedback?: string) => {
    try {
      applyWallpaper(next, theme);
      setWallpaper(next);
      if (feedback) setNotice(feedback);
    } catch (reason) {
      setNotice((reason as Error).message);
    }
  };

  const selectWallpaperPreset = (preset: WallpaperPresetId) => {
    const next: WallpaperSettings = { ...wallpaper, preset };
    updateWallpaper(
      next,
      preset === 'none' ? 'Đã tắt ảnh nền toàn trang.' : 'Đã cập nhật ảnh nền cho toàn bộ giao diện.',
    );
  };

  const handleWallpaperUpload = async (file?: File) => {
    if (!file || wallpaperBusy) return;
    setWallpaperBusy(true);
    setNotice('');
    try {
      const dataUrl = await compressWallpaperFile(file);
      const next: WallpaperSettings = { ...wallpaper, preset: 'custom', customDataUrl: dataUrl };
      updateWallpaper(next, 'Đã áp dụng ảnh nền tùy chỉnh cho toàn bộ giao diện.');
    } catch (reason) {
      setNotice((reason as Error).message);
    } finally {
      setWallpaperBusy(false);
    }
  };

  const resetWallpaper = () => {
    updateWallpaper({ ...DEFAULT_WALLPAPER }, 'Đã đặt lại ảnh nền Aurora mặc định.');
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setNotice('');
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const next = await api<User>('/users/me', { method: 'PATCH', body: JSON.stringify(values) });
      persistUser(next); setNotice('Đã lưu thay đổi.');
    } catch (reason) {
      setNotice((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveApiKey = async (remove = false) => {
    if (!remove && !googleApiKey.trim()) return;
    setKeyBusy(true); setNotice('');
    try {
      const next = await api<User>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ google_api_key: remove ? '' : googleApiKey.trim() }),
      });
      persistUser(next);
      setGoogleApiKey('');
      setNotice(remove ? 'Đã xóa Google API key.' : 'Đã mã hóa và lưu Google API key.');
    } catch (reason) {
      setNotice((reason as Error).message);
    } finally {
      setKeyBusy(false);
    }
  };

  const toggleAi = async () => {
    setAiBusy(true); setNotice('');
    try {
      const next = await api<User>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ ai_assistant_enabled: !user.ai_assistant_enabled }),
      });
      persistUser(next);
      setNotice(next.ai_assistant_enabled ? 'Đã bật AI Assistant.' : 'Đã tắt AI Assistant.');
    } catch (reason) {
      setNotice((reason as Error).message);
    } finally {
      setAiBusy(false);
    }
  };

  const togglePrivacy = async () => {
    setPrivacyBusy(true); setNotice('');
    try {
      const next = await api<User>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ is_private: !user.is_private }),
      });
      persistUser(next);
      setNotice(
        next.is_private
          ? 'Đã bật tài khoản riêng tư (chỉ người theo dõi thấy bài viết của bạn).'
          : 'Đã chuyển tài khoản sang chế độ công khai.',
      );
    } catch (reason) {
      setNotice((reason as Error).message);
    } finally {
      setPrivacyBusy(false);
    }
  };

  const updateAvatar = async (blob: Blob) => {
    setAvatarBusy(true); setNotice('');
    let uploaded: Media | null = null;
    try {
      const body = new FormData();
      body.append('file', blob, 'avatar.jpg');
      uploaded = await api<Media>('/media?purpose=avatar', { method: 'POST', body });
      const next = await api<User>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ avatar_url: uploaded.url }),
      });
      persistUser(next);
      setAvatarFile(null);
      setNotice('Đã cập nhật ảnh đại diện.');
    } catch (reason) {
      if (uploaded) await api(`/media/${uploaded.id}`, { method: 'DELETE' }).catch(() => undefined);
      setNotice((reason as Error).message);
    } finally {
      setAvatarBusy(false);
    }
  };

  const deactivate = async () => {
    if (!confirm('Tạm vô hiệu hóa tài khoản? Bạn có thể kích hoạt lại bằng cách đăng nhập.')) return;
    await api('/users/me', { method: 'DELETE' }); logout();
  };

  return <>
    <div className="page-header"><p className="eyebrow">TÀI KHOẢN CỦA BẠN</p><h1>Cài đặt</h1></div>
    <section className="settings-card surface"><form onSubmit={save}>
      <div className="avatar-setting">
        <div className="avatar-picker">
          <button type="button" className="avatar-picker-trigger" onClick={() => setAvatarMenuOpen((open) => !open)} aria-label="Mở tùy chọn ảnh đại diện">
            <Avatar user={user} size={74} /><i><Camera /></i>
          </button>
          {avatarMenuOpen && <div className="avatar-picker-menu"><button type="button" onClick={() => { setAvatarMenuOpen(false); avatarInput.current?.click(); }}><Camera /> Thay đổi ảnh đại diện</button></div>}
          <input
            ref={avatarInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            hidden
            onChange={(event) => { const file = event.target.files?.[0]; if (file) setAvatarFile(file); event.currentTarget.value = ''; }}
          />
        </div>
        <span><b>Ảnh đại diện</b><small>Nhấp vào ảnh để tải lên và căn chỉnh</small></span>
      </div>
      <div className="form-grid">
        <label>Tên hiển thị<input name="display_name" defaultValue={user.display_name} /></label>
        <label>Username<input name="username" defaultValue={user.username} /></label>
        <label className="full">Giới thiệu<textarea name="bio" rows={4} maxLength={500} defaultValue={user.bio || ''} /></label>
        <label className="full">Website<input name="website" defaultValue={user.website || ''} placeholder="https://..." /></label>
      </div>
      <button className="primary-btn save-btn" disabled={busy}>{busy && <LoaderCircle className="spin" />} Lưu thay đổi</button>
    </form></section>
    <section className="api-key-card surface">
      <div className="ai-setting-icon"><KeyRound /></div>
      <div className="api-key-content">
        <b>Google Gemini API key</b>
        <small>Key riêng của bạn dùng cho viết, hỏi đáp, tóm tắt và fact-check bằng Gemini.</small>
        <div className="api-key-form">
          <input
            type="password"
            autoComplete="off"
            value={googleApiKey}
            onChange={(event) => setGoogleApiKey(event.target.value)}
            placeholder={user.has_google_api_key ? 'Đã cấu hình — nhập key mới để thay thế' : 'Nhập Google API key'}
            aria-label="Google API key"
          />
          <button className="primary-btn" disabled={keyBusy || !googleApiKey.trim()} onClick={() => saveApiKey()}>
            {keyBusy ? <LoaderCircle className="spin" /> : 'Lưu key'}
          </button>
          {user.has_google_api_key && <button className="text-btn danger" disabled={keyBusy} onClick={() => saveApiKey(true)}>Xóa key</button>}
        </div>
        <em>Key được mã hóa trước khi lưu và không bao giờ được gửi lại về trình duyệt.</em>
      </div>
    </section>
    <section className="ai-setting-card surface">
      <div className="ai-setting-icon"><Bot /></div>
      <div><b>AI Assistant</b><small>Trò chuyện với Gemini để tạo caption theo phong cách bạn muốn từ nội dung ảnh do Florence-2-large nhận diện.</small><em>Mô tả ảnh chạy bằng model Hugging Face trên máy chủ.</em></div>
      <button className={user.ai_assistant_enabled ? 'toggle-switch active' : 'toggle-switch'} onClick={toggleAi} disabled={aiBusy} role="switch" aria-checked={Boolean(user.ai_assistant_enabled)} aria-label="Bật hoặc tắt AI Assistant"><span /></button>
    </section>
    <section className="ai-setting-card surface">
      <div className="ai-setting-icon theme-icon">{theme === 'light' ? <Sun /> : theme === 'system' ? <Monitor /> : <Moon />}</div>
      <div>
        <b>Giao diện hiển thị</b>
        <small>Chọn chế độ sáng, tối hoặc tự động theo thiết lập hệ điều hành.</small>
      </div>
      <div className="theme-segmented" role="radiogroup" aria-label="Chế độ giao diện">
        <button type="button" role="radio" aria-checked={theme === 'dark'} className={theme === 'dark' ? 'active' : ''} onClick={() => changeTheme('dark')}><Moon size={14} /> Tối</button>
        <button type="button" role="radio" aria-checked={theme === 'light'} className={theme === 'light' ? 'active' : ''} onClick={() => changeTheme('light')}><Sun size={14} /> Sáng</button>
        <button type="button" role="radio" aria-checked={theme === 'system'} className={theme === 'system' ? 'active' : ''} onClick={() => changeTheme('system')}><Monitor size={14} /> Hệ thống</button>
      </div>
    </section>
    <section className="wallpaper-setting-card surface">
      <div className="wallpaper-setting-head">
        <div className="ai-setting-icon wallpaper-icon"><ImageIcon /></div>
        <div>
          <b>Ảnh nền toàn ứng dụng</b>
          <small>Áp dụng đồng bộ trên tất cả các màn hình (Đăng nhập, Bảng tin, Trang cá nhân, Shorts, Cài đặt...).</small>
        </div>
      </div>

      <div className="wallpaper-preset-grid" role="radiogroup" aria-label="Chọn ảnh nền giao diện">
        {WALLPAPER_PRESETS.map((item) => {
          const active = wallpaper.preset === item.id;
          const previewSrc = item.id === 'aurora' && resolvedTheme === 'light'
            ? '/wallpapers/aurora-light.jpg'
            : item.preview;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={`wallpaper-preset-tile ${active ? 'active' : ''}`}
              onClick={() => selectWallpaperPreset(item.id)}
            >
              <div className="wallpaper-thumb">
                {previewSrc ? <img src={previewSrc} alt={item.name} /> : <ImageOff size={20} />}
                {active && <span className="wallpaper-thumb-check"><Check size={13} /></span>}
              </div>
              <span>
                <strong>{item.name}</strong>
                <small>{item.description}</small>
              </span>
            </button>
          );
        })}

        {wallpaper.customDataUrl && (
          <button
            type="button"
            role="radio"
            aria-checked={wallpaper.preset === 'custom'}
            className={`wallpaper-preset-tile ${wallpaper.preset === 'custom' ? 'active' : ''}`}
            onClick={() => selectWallpaperPreset('custom')}
          >
            <div className="wallpaper-thumb">
              <img src={wallpaper.customDataUrl} alt="Ảnh nền tùy chỉnh" />
              {wallpaper.preset === 'custom' && <span className="wallpaper-thumb-check"><Check size={13} /></span>}
            </div>
            <span>
              <strong>Ảnh riêng của bạn</strong>
              <small>Đã tải lên từ thiết bị</small>
            </span>
          </button>
        )}
      </div>

      <div className="wallpaper-actions-row">
        <button
          type="button"
          className="secondary-btn"
          disabled={wallpaperBusy}
          onClick={() => wallpaperInput.current?.click()}
        >
          {wallpaperBusy ? <LoaderCircle className="spin" size={15} /> : <ImagePlus size={15} />}
          {wallpaper.customDataUrl ? 'Đổi ảnh từ máy' : 'Tải ảnh nền từ máy'}
        </button>
        <input
          ref={wallpaperInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) handleWallpaperUpload(file);
            event.currentTarget.value = '';
          }}
        />
        {wallpaper.customDataUrl && (
          <button
            type="button"
            className="text-btn danger"
            onClick={() =>
              updateWallpaper(
                { ...wallpaper, preset: wallpaper.preset === 'custom' ? 'aurora' : wallpaper.preset, customDataUrl: null },
                'Đã xóa ảnh nền tùy chỉnh.',
              )
            }
          >
            <Trash2 size={14} /> Xóa ảnh riêng
          </button>
        )}
        <button type="button" className="text-btn" onClick={resetWallpaper}>
          <RotateCcw size={14} /> Mặc định
        </button>
      </div>

      {wallpaper.preset !== 'none' && (
        <div className="wallpaper-sliders">
          <label className="wallpaper-slider-label">
            <span>Độ mờ ảnh nền <b>{wallpaper.blur}px</b></span>
            <input
              type="range"
              min={0}
              max={24}
              step={1}
              value={wallpaper.blur}
              onChange={(event) => updateWallpaper({ ...wallpaper, blur: Number(event.target.value) })}
            />
          </label>
          <label className="wallpaper-slider-label">
            <span>Độ phủ nền (dễ đọc chữ) <b>{wallpaper.overlay}%</b></span>
            <input
              type="range"
              min={15}
              max={85}
              step={1}
              value={wallpaper.overlay}
              onChange={(event) => updateWallpaper({ ...wallpaper, overlay: Number(event.target.value) })}
            />
          </label>
        </div>
      )}
    </section>
    <section className="ai-setting-card surface">
      <div className="ai-setting-icon privacy-icon"><ShieldCheck /></div>
      <div>
        <b>Tài khoản riêng tư</b>
        <small>{user.is_private ? 'Chỉ những người đang theo dõi bạn mới xem được bài viết.' : 'Mọi người đều có thể xem trang cá nhân và bài viết của bạn.'}</small>
      </div>
      <button className={user.is_private ? 'toggle-switch active' : 'toggle-switch'} onClick={togglePrivacy} disabled={privacyBusy} role="switch" aria-checked={Boolean(user.is_private)} aria-label="Bật hoặc tắt tài khoản riêng tư"><span /></button>
    </section>
    {notice && <p className="settings-notice settings-page-notice" role="status">{notice}</p>}
    <section className="settings-links surface">
      <button className="danger" onClick={deactivate}><Trash2 /><span><b>Vô hiệu hóa tài khoản</b><small>Ẩn hồ sơ và nội dung của bạn</small></span><ChevronRight /></button>
    </section>
    {avatarFile && <AvatarCropDialog file={avatarFile} busy={avatarBusy} onCancel={() => setAvatarFile(null)} onSave={updateAvatar} />}
  </>;
}
