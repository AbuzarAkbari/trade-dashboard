import test from 'node:test';
import assert from 'node:assert/strict';
import {
  contrastInk,
  defaultIntro,
  introGreeting,
  introStorageKey,
  loadIntro,
  normalizeHexColor,
  normalizeIntro,
  normalizePhoto,
  resolvePhotoUrl,
  saveIntro,
  templatePhotoToken,
} from '../src/intro.js';

function memoryStorage(failOnSet = false) {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      if (failOnSet) throw new Error('QuotaExceededError');
      map.set(key, String(value));
    },
  };
}

test('normaliseert standaardwaarden, kleuren, foto en dekking veilig', () => {
  assert.deepEqual(normalizeIntro(null), { ...defaultIntro });
  assert.equal(normalizeHexColor(' #0f8 '), '#00FF88');
  assert.equal(normalizeHexColor('#1a2b3c'), '#1A2B3C');
  assert.equal(normalizeHexColor('rgb(0,0,0)'), '');
  assert.equal(normalizeHexColor('#12345'), '');

  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
  assert.equal(normalizePhoto(templatePhotoToken), templatePhotoToken);
  assert.equal(normalizePhoto(validPng), validPng);
  assert.equal(normalizePhoto('data:image/svg+xml;base64,PHN2Zz4='), '');
  assert.equal(normalizePhoto('javascript:alert(1)'), '');
  assert.equal(resolvePhotoUrl(templatePhotoToken, 'data:image/jpeg;base64,ABC='), 'data:image/jpeg;base64,ABC=');
  assert.equal(resolvePhotoUrl('', 'data:image/jpeg;base64,ABC='), '');
  assert.equal(resolvePhotoUrl(validPng, 'data:image/jpeg;base64,ABC='), validPng);

  const cleaned = normalizeIntro({
    enabled: false,
    kicker: '  WELKOM TERUG  ',
    title: '  Abuzar  ',
    backgroundColor: '#abc',
    photo: validPng,
    photoOpacity: 2.5,
    photoFit: 'contain',
    photoOnIntro: true,
  });
  assert.deepEqual(cleaned, {
    enabled: false,
    kicker: 'WELKOM TERUG',
    title: 'Abuzar',
    backgroundColor: '#AABBCC',
    photo: validPng,
    photoOpacity: 1,
    photoFit: 'contain',
    photoOnIntro: true,
  });
});

test('kiest contrasterende tekstkleur en persoonlijke begroeting', () => {
  assert.equal(contrastInk('#060A13'), '#FFFFFF');
  assert.equal(contrastInk('#F4F6FA'), '#0A0F1A');
  assert.equal(introGreeting(defaultIntro), '');
  assert.equal(introGreeting(normalizeIntro({ kicker: 'WELCOME BACK', title: 'Enzo' })), 'Welcome back, Enzo.');
  assert.equal(introGreeting(normalizeIntro({ kicker: '', title: 'Abuzar' })), 'Abuzar');
});

test('bewaart en laadt instellingen in opslag en vangt opslagfouten netjes op', () => {
  const storage = memoryStorage();
  const saved = saveIntro({ kicker: 'GOEDEMORGEN', title: 'Abuzar', backgroundColor: '#09141C' }, storage);
  assert.equal(saved.ok, true);
  assert.ok(storage.getItem(introStorageKey));
  assert.deepEqual(loadIntro(storage), {
    ...defaultIntro,
    kicker: 'GOEDEMORGEN',
    title: 'Abuzar',
    backgroundColor: '#09141C',
  });

  const failed = saveIntro({ title: 'Abuzar' }, memoryStorage(true));
  assert.equal(failed.ok, false);
  assert.match(failed.error, /browseropslag/i);
});
