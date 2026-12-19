export type ThemeMode = 'dark' | 'light' | 'system';

export type WallpaperPresetId = 'aurora' | 'lofi-night' | 'cyber-tech' | 'aurora-light' | 'custom' | 'none';

export type WallpaperSettings = {
  preset: WallpaperPresetId;
  customDataUrl: string | null;
  blur: number;
  overlay: number;
};

export type WallpaperPresetMeta = {
  id: Exclude<WallpaperPresetId, 'custom'>;
  name: string;
  description: string;
  preview: string | null;
};

export const WALLPAPER_PRESETS: WallpaperPresetMeta[] = [
  {
    id: 'aurora',
    name: 'Aurora Cực Quang',
    description: 'Tự thích ứng Sáng / Tối',
    preview: '/wallpapers/aurora-dark.jpg',
  },
  {
    id: 'lofi-night',
    name: 'Phố đêm Lo-fi',
    description: 'Ánh đèn bokeh dịu mắt',
    preview: '/wallpapers/lofi-night.jpg',
  },
  {
    id: 'cyber-tech',
    name: 'Tech Glass 3D',
    description: 'Kính 3D công nghệ',
    preview: '/wallpapers/cyber-tech.jpg',
  },
  {
    id: 'aurora-light',
    name: 'Ánh sáng Pastel',
    description: 'Sáng nhẹ thanh thoát',
    preview: '/wallpapers/aurora-light.jpg',
  },
  {
    id: 'none',
    name: 'Màu trơn tối giản',
    description: 'Không dùng ảnh nền',
    preview: null,
  },
];

export const DEFAULT_WALLPAPER: WallpaperSettings = {
  preset: 'aurora',
  customDataUrl: null,
  blur: 4,
  overlay: 46,
};

const THEME_STORAGE_KEY = 'kma-theme';
const WALLPAPER_STORAGE_KEY = 'kma-wallpaper';

export function getSavedTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // Ignore storage access errors.
  }
  return 'dark';
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return mode;
}

export function getSavedWallpaper(): WallpaperSettings {
  try {
    const raw = localStorage.getItem(WALLPAPER_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WALLPAPER };
    const parsed = JSON.parse(raw) as Partial<WallpaperSettings>;
    const validPresets: WallpaperPresetId[] = ['aurora', 'lofi-night', 'cyber-tech', 'aurora-light', 'custom', 'none'];
    const preset = validPresets.includes(parsed.preset as WallpaperPresetId)
      ? (parsed.preset as WallpaperPresetId)
      : DEFAULT_WALLPAPER.preset;
    const customDataUrl = typeof parsed.customDataUrl === 'string' && parsed.customDataUrl.startsWith('data:image/')
      ? parsed.customDataUrl
      : null;
    const blur = typeof parsed.blur === 'number' && Number.isFinite(parsed.blur)
      ? Math.max(0, Math.min(24, Math.round(parsed.blur)))
      : DEFAULT_WALLPAPER.blur;
    const overlay = typeof parsed.overlay === 'number' && Number.isFinite(parsed.overlay)
      ? Math.max(15, Math.min(85, Math.round(parsed.overlay)))
      : DEFAULT_WALLPAPER.overlay;
    return {
      preset: preset === 'custom' && !customDataUrl ? DEFAULT_WALLPAPER.preset : preset,
      customDataUrl,
      blur,
      overlay,
    };
  } catch {
    return { ...DEFAULT_WALLPAPER };
  }
}

export function resolveWallpaperUrl(settings: WallpaperSettings, resolvedTheme: 'light' | 'dark'): string | null {
  switch (settings.preset) {
    case 'none':
      return null;
    case 'custom':
      return settings.customDataUrl || (resolvedTheme === 'light' ? '/wallpapers/aurora-light.jpg' : '/wallpapers/aurora-dark.jpg');
    case 'aurora':
      return resolvedTheme === 'light' ? '/wallpapers/aurora-light.jpg' : '/wallpapers/aurora-dark.jpg';
    case 'aurora-light':
      return '/wallpapers/aurora-light.jpg';
    case 'lofi-night':
      return '/wallpapers/lofi-night.jpg';
    case 'cyber-tech':
      return '/wallpapers/cyber-tech.jpg';
    default:
      return null;
  }
}

export function applyWallpaper(settings: WallpaperSettings, themeMode: ThemeMode = getSavedTheme()) {
  const resolved = resolveTheme(themeMode);
  const url = resolveWallpaperUrl(settings, resolved);
  const root = document.documentElement;
  if (url) {
    root.dataset.wallpaper = 'on';
    root.style.setProperty('--wallpaper-image', `url("${url}")`);
  } else {
    root.dataset.wallpaper = 'off';
    root.style.setProperty('--wallpaper-image', 'none');
  }
  root.style.setProperty('--wallpaper-blur', `${settings.blur}px`);
  root.style.setProperty('--wallpaper-overlay', (settings.overlay / 100).toFixed(2));
  try {
    localStorage.setItem(WALLPAPER_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    throw new Error('Ảnh nền quá lớn để lưu trên trình duyệt. Hãy thử chọn ảnh nhỏ hơn.');
  }
}

export function applyTheme(mode: ThemeMode) {
  const resolved = resolveTheme(mode);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors.
  }
  try {
    applyWallpaper(getSavedWallpaper(), mode);
  } catch {
    // Ignore storage errors when only toggling theme.
  }
}

export function compressWallpaperFile(file: File, maxWidth = 1920): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WebP).'));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxWidth / Math.max(img.width, img.height, 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve(dataUrl);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Không thể xử lý ảnh nền.'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể đọc tệp ảnh này.'));
    };
    img.src = objectUrl;
  });
}

export function initTheme() {
  const mode = getSavedTheme();
  applyTheme(mode);
  const query = window.matchMedia?.('(prefers-color-scheme: light)');
  query?.addEventListener?.('change', () => {
    if (getSavedTheme() === 'system') {
      applyTheme('system');
    }
  });
}
