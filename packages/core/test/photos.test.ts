import { describe, expect, it } from 'vitest';
import { mirroredPhotoUrl } from '../src/index.js';

const PHOTO =
  'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/%C3%81gua.JPG/960px-%C3%81gua.JPG?utm_source=x';

describe('fotos no nosso servidor', () => {
  it('troca o endereço do Commons pelo da cópia, sem a parte de estatística', () => {
    expect(mirroredPhotoUrl(PHOTO, '/fotos')).toBe(
      '/fotos/commons/thumb/4/44/%C3%81gua.JPG/960px-%C3%81gua.JPG',
    );
  });

  it('sem servidor, mantém o endereço original', () => {
    expect(mirroredPhotoUrl(PHOTO, '')).toBe(PHOTO);
    expect(mirroredPhotoUrl(PHOTO, null)).toBe(PHOTO);
  });

  it('não mexe em capas protegidas, outros sites nem fotos do aparelho', () => {
    for (const url of [
      'https://upload.wikimedia.org/wikipedia/en/d/db/Poster.jpg',
      'https://covers.openlibrary.org/b/id/1-M.jpg',
      'blob:0190-foto',
      'data:image/png;base64,AAAA',
    ]) {
      expect(mirroredPhotoUrl(url, '/fotos')).toBe(url);
    }
  });
});
