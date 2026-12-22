import { Capacitor } from '@capacitor/core';
import { ScreenBrightness } from '@capacitor-community/screen-brightness';

let savedBrightness: number | null = null;
let isBoosted = false;

/**
 * Eleva o brilho nativo da tela para 100% (cartão de embarque / QR code) no Android/iOS.
 * Retorna `true` quando o brilho de hardware foi ajustado nativamente; na web retorna `false`
 * para que a interface exiba o fallback visual de alto contraste.
 */
export async function enableMaxScreenBrightness(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return false;
  }

  try {
    if (!isBoosted) {
      const current = await ScreenBrightness.getBrightness();
      savedBrightness = typeof current.brightness === 'number' ? current.brightness : -1;
    }
    await ScreenBrightness.setBrightness({ brightness: 1.0 });
    isBoosted = true;
    return true;
  } catch {
    return false;
  }
}

/**
 * Restaura o brilho original da tela ao sair do modo cartão de embarque ou fechar o documento.
 * No Android, o valor `-1` devolve o controle ao brilho configurado pelo sistema.
 */
export async function restoreScreenBrightness(): Promise<void> {
  if (!Capacitor.isNativePlatform() || !isBoosted) {
    return;
  }

  const target = savedBrightness !== null ? savedBrightness : -1;
  savedBrightness = null;
  isBoosted = false;

  try {
    await ScreenBrightness.setBrightness({ brightness: target });
  } catch {
    // Falha silenciosa caso o aparelho bloqueie a restauração
  }
}
