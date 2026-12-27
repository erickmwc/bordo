import { Capacitor } from '@capacitor/core';
import { mirroredPhotoUrl } from '@bordo/core';

/**
 * Endereços dos servidores opcionais do Bordo.
 *
 * O site publicado e o APK são estáticos: não há PocketBase nem serviço de tiles por trás deles.
 * Só existe servidor quando ele foi configurado na compilação (`VITE_*`) ou quando o app roda em
 * `http://` pelo `pnpm rodar`, que repassa `/pb` e `/tiles`. `null` = recurso indisponível, e a
 * interface não o oferece (nunca enviar e-mail e senha para um endereço que não é nosso servidor).
 */
function resolveServiceUrl(configured: string | undefined, localPath: string): string | null {
  const explicit = configured?.trim();
  if (explicit) return explicit.replace(/\/$/, '');
  if (Capacitor.isNativePlatform() || window.location.protocol !== 'http:') return null;
  return `${window.location.origin}${localPath}`;
}

export const POCKETBASE_URL = resolveServiceUrl(import.meta.env.VITE_POCKETBASE_URL, '/pb');
export const TILES_SERVICE_URL = resolveServiceUrl(import.meta.env.VITE_TILES_SERVICE_URL, '/tiles');

const PUBLIC_SITE_URL = 'https://erickmwc.github.io/bordo';

/**
 * Pasta dos mapas prontos publicada junto com o site. O APK não os embute (são centenas de MB):
 * baixa do site publicado.
 */
export const OFFLINE_MAPS_BASE_URL =
  import.meta.env.VITE_OFFLINE_MAPS_URL?.trim().replace(/\/$/, '') ||
  (Capacitor.isNativePlatform()
    ? `${PUBLIC_SITE_URL}/offline-maps`
    : `${import.meta.env.BASE_URL}offline-maps`);

/**
 * Cópia das fotos dos guias. Só o site do nosso servidor tem uma (`/fotos`); no GitHub Pages e no
 * APK, em branco, as fotos vêm da Wikimedia.
 */
export const PHOTOS_BASE_URL = import.meta.env.VITE_FOTOS_URL?.trim() || null;

export function photoSrc(url: string): string {
  return mirroredPhotoUrl(url, PHOTOS_BASE_URL);
}
