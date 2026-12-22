import { Capacitor } from '@capacitor/core';

/**
 * Abre a navegação externa até uma parada:
 * - No Android (Capacitor): intent `geo:` para o usuário escolher Google Maps ou Organic Maps.
 * - Na web: URL de direções do Google Maps (sem SDK nem API paga).
 */
export function openExternalNavigation(lat: number, lng: number, label?: string): void {
  const safeLabel = label ? label.replace(/[()]/g, '').trim() : '';
  const encodedLabel = safeLabel ? encodeURIComponent(safeLabel) : '';
  if (Capacitor.isNativePlatform()) {
    const geoUrl = encodedLabel
      ? `geo:${lat},${lng}?q=${lat},${lng}(${encodedLabel})`
      : `geo:${lat},${lng}?q=${lat},${lng}`;
    window.location.href = geoUrl;
    return;
  }

  const webUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  window.open(webUrl, '_blank', 'noopener,noreferrer');
}
