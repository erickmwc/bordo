import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { FileSource, PMTiles, Protocol } from 'pmtiles';
import maplibregl from 'maplibre-gl';

const OPFS_FOLDER = 'bordo-pmtiles';

let protocolInstance: Protocol | null = null;
const registeredArchives = new Map<string, PMTiles>();

/**
 * Registra o protocolo `pmtiles://` no MapLibre uma única vez.
 */
export function ensurePMTilesProtocol(): Protocol {
  if (!protocolInstance) {
    protocolInstance = new Protocol();
    maplibregl.addProtocol('pmtiles', protocolInstance.tile);
  }
  return protocolInstance;
}

async function getOpfsFolder(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(OPFS_FOLDER, { create: true });
}

/**
 * Salva um pacote `.pmtiles` no OPFS (web) ou no Capacitor Filesystem (Android),
 * com fallback transparente para memória/Blob caso OPFS não esteja disponível.
 */
export async function saveOfflinePackFile(fileName: string, blob: Blob): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const base64 = await blobToBase64(blob);
    await Filesystem.writeFile({
      path: `${OPFS_FOLDER}/${fileName}`,
      data: base64,
      directory: Directory.Data,
      recursive: true,
    });
    return `cap://${OPFS_FOLDER}/${fileName}`;
  }

  if (typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function') {
    const dir = await getOpfsFolder();
    const handle = await dir.getFileHandle(fileName, { create: true });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return `opfs://${OPFS_FOLDER}/${fileName}`;
  }

  throw new Error('OPFS indisponível neste navegador');
}

/**
 * Lê um arquivo `.pmtiles` salvo localmente como `File` para uso com `FileSource` do PMTiles.
 */
export async function loadOfflinePackFile(localPath: string): Promise<File | null> {
  if (localPath.startsWith('opfs://')) {
    const fileName = localPath.split('/').pop();
    if (!fileName) return null;
    try {
      const dir = await getOpfsFolder();
      const handle = await dir.getFileHandle(fileName);
      return await handle.getFile();
    } catch {
      return null;
    }
  }

  if (localPath.startsWith('cap://') && Capacitor.isNativePlatform()) {
    const relPath = localPath.replace(/^cap:\/\//, '');
    try {
      const res = await Filesystem.readFile({
        path: relPath,
        directory: Directory.Data,
      });
      const raw = typeof res.data === 'string' ? base64ToUint8Array(res.data) : new Uint8Array();
      return new File([raw.buffer as ArrayBuffer], relPath.split('/').pop() || 'pack.pmtiles', {
        type: 'application/vnd.pmtiles',
      });
    } catch {
      return null;
    }
  }

  return null;
}

export async function deleteOfflinePackFile(localPath: string): Promise<void> {
  registeredArchives.delete(localPath);
  if (localPath.startsWith('opfs://')) {
    const fileName = localPath.split('/').pop();
    if (!fileName) return;
    try {
      const dir = await getOpfsFolder();
      await dir.removeEntry(fileName);
    } catch {
      // Arquivo já removido
    }
    return;
  }

  if (localPath.startsWith('cap://') && Capacitor.isNativePlatform()) {
    try {
      await Filesystem.deleteFile({
        path: localPath.replace(/^cap:\/\//, ''),
        directory: Directory.Data,
      });
    } catch {
      // Ignorar
    }
  }
}

/**
 * Abre e registra um arquivo `.pmtiles` local no protocolo `pmtiles://` do MapLibre
 * utilizando `PMTiles` + `FileSource` (100% offline, leitura por byte-range local).
 */
export async function mountLocalPMTilesArchive(
  packKey: string,
  localPath: string,
): Promise<string | null> {
  const protocol = ensurePMTilesProtocol();
  const virtualUrl = `https://bordo.offline/${packKey}.pmtiles`;

  if (registeredArchives.has(virtualUrl)) {
    return `pmtiles://${virtualUrl}`;
  }

  const file = await loadOfflinePackFile(localPath);
  if (!file) return null;

  const source = new FileSource(file);
  const keyAwareSource = {
    getKey: () => virtualUrl,
    getBytes: source.getBytes.bind(source),
  };
  const keyedArchive = new PMTiles(keyAwareSource);
  protocol.add(keyedArchive);
  registeredArchives.set(virtualUrl, keyedArchive);

  return `pmtiles://${virtualUrl}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      resolve(res.includes(',') ? res.split(',')[1]! : res);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
