import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';

/** Múltiplo de 3 bytes, para que os pedaços em base64 possam ser concatenados. */
const NATIVE_CHUNK_BYTES = 3 * 512 * 1024;

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result ?? '');
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Falha ao ler o arquivo'));
    reader.readAsDataURL(blob);
  });
}

/** Grava em pedaços: converter um mapa inteiro para base64 de uma vez derruba o app no Android. */
export async function writeNativeFile(
  path: string,
  blob: Blob,
  directory: Directory,
): Promise<string> {
  const first = await blobToBase64(blob.slice(0, NATIVE_CHUNK_BYTES));
  const { uri } = await Filesystem.writeFile({ path, data: first, directory, recursive: true });
  for (let start = NATIVE_CHUNK_BYTES; start < blob.size; start += NATIVE_CHUNK_BYTES) {
    const data = await blobToBase64(blob.slice(start, start + NATIVE_CHUNK_BYTES));
    await Filesystem.appendFile({ path, data, directory });
  }
  return uri;
}

/**
 * Entrega um arquivo ao usuário. No navegador é um download; no APK o WebView ignora downloads,
 * então ele vai para Documentos/Bordo. Devolve a pasta no aparelho, ou `null` no navegador.
 */
export async function saveFileForUser(fileName: string, blob: Blob): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    await writeNativeFile(`Bordo/${fileName}`, blob, Directory.Documents);
    return `Documentos/Bordo/${fileName}`;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Revogar na hora cancela o download em alguns navegadores
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return null;
}
