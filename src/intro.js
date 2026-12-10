export const introStorageKey = 'account-desk-intro-v1';
export const templatePhotoToken = 'template';

export const defaultIntro = Object.freeze({
  enabled: true,
  kicker: 'WELCOME BACK',
  title: 'Account Desk',
  backgroundColor: '#000000',
  photo: templatePhotoToken,
  photoOpacity: 0.72,
  photoFit: 'contain',
  photoOnIntro: false,
});

export const colorPresets = Object.freeze([
  ['', 'Thema'],
  ['#000000', 'Zwart'],
  ['#060A13', 'Kobalt'],
  ['#08080A', 'Noir'],
  ['#0B0607', 'Rood'],
  ['#09141C', 'Middernacht'],
]);

const hexPattern = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const rasterPhotoPattern = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i;
const maxPhotoChars = 3_500_000;

export function normalizeHexColor(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  const match = hexPattern.exec(trimmed);
  if (!match) return '';
  const hex = match[1].toUpperCase();
  if (hex.length === 3) {
    return '#' + hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  }
  return '#' + hex;
}

export function normalizePhoto(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxPhotoChars) return '';
  if (trimmed === templatePhotoToken) return templatePhotoToken;
  return rasterPhotoPattern.test(trimmed) ? trimmed : '';
}

export function resolvePhotoUrl(photo, templateUrl = '') {
  if (photo === templatePhotoToken) return templateUrl || '';
  return normalizePhoto(photo);
}

export function normalizeIntro(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const enabled = typeof input.enabled === 'boolean' ? input.enabled : defaultIntro.enabled;
  const kicker = typeof input.kicker === 'string' ? input.kicker.trim().slice(0, 60) : defaultIntro.kicker;
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 60) : defaultIntro.title;
  const backgroundColor = input.backgroundColor === undefined
    ? defaultIntro.backgroundColor
    : normalizeHexColor(input.backgroundColor);
  const photo = input.photo === undefined ? defaultIntro.photo : normalizePhoto(input.photo);
  const rawOpacity = Number(input.photoOpacity);
  const photoOpacity = Number.isFinite(rawOpacity)
    ? Math.round(Math.min(1, Math.max(0.1, rawOpacity)) * 100) / 100
    : defaultIntro.photoOpacity;
  const photoFit = input.photoFit === 'cover' || input.photoFit === 'contain'
    ? input.photoFit
    : (photo === templatePhotoToken ? 'contain' : 'cover');
  const photoOnIntro = typeof input.photoOnIntro === 'boolean' ? input.photoOnIntro : defaultIntro.photoOnIntro;

  return {
    enabled,
    kicker,
    title,
    backgroundColor,
    photo,
    photoOpacity,
    photoFit,
    photoOnIntro,
  };
}

export function contrastInk(hexColor) {
  const normalized = normalizeHexColor(hexColor);
  if (!normalized) return '#FFFFFF';
  const r = parseInt(normalized.slice(1, 3), 16) / 255;
  const g = parseInt(normalized.slice(3, 5), 16) / 255;
  const b = parseInt(normalized.slice(5, 7), 16) / 255;
  const linear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return luminance > 0.48 ? '#0A0F1A' : '#FFFFFF';
}

export function introGreeting(config) {
  const title = config.title.trim();
  const kicker = config.kicker.trim();
  if (!title || title === defaultIntro.title) return '';
  if (!kicker) return title;
  const formattedKicker = kicker === kicker.toUpperCase()
    ? kicker[0] + kicker.slice(1).toLowerCase()
    : kicker;
  return `${formattedKicker}, ${title}.`;
}

export function loadIntro(storage = globalThis.localStorage) {
  try {
    const stored = storage?.getItem(introStorageKey);
    if (!stored) return normalizeIntro(defaultIntro);
    return normalizeIntro(JSON.parse(stored));
  } catch {
    return normalizeIntro(defaultIntro);
  }
}

export function saveIntro(config, storage = globalThis.localStorage) {
  const normalized = normalizeIntro(config);
  try {
    storage?.setItem(introStorageKey, JSON.stringify(normalized));
    return { ok: true, config: normalized };
  } catch {
    return {
      ok: false,
      config: normalized,
      error: 'Kon instellingen niet opslaan in de browseropslag. Probeer een kleinere foto.',
    };
  }
}

export async function compressPhotoFile(file, maxDimension = 1600) {
  if (!file || !(file instanceof Blob)) throw new Error('Kies een geldig afbeeldingsbestand.');
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Alleen afbeeldingsbestanden (JPG, PNG, WebP) worden ondersteund.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Deze foto is groter dan 20 MB. Kies een kleiner bestand.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('De gekozen afbeelding kon niet worden gelezen.'));
      image.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Afbeelding verwerken wordt niet ondersteund door deze browser.');
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.82, 0.68, 0.52];
    for (const quality of qualities) {
      const webp = canvas.toDataURL('image/webp', quality);
      const candidate = webp.startsWith('data:image/webp;') ? webp : canvas.toDataURL('image/jpeg', quality);
      if (candidate.length <= 1_400_000) return candidate;
    }
    return canvas.toDataURL('image/jpeg', 0.45);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
