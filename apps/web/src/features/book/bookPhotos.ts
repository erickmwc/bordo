/** Lado maior da foto no livro: nítida na tela inteira do celular e leve para guardar e enviar. */
export const BOOK_PHOTO_MAX_SIDE = 1280;
const JPEG_QUALITY = 0.78;
/** Nitidez de impressão de fotografia */
export const PRINT_DPI = 300;
/** Capa em página inteira; mais que isto passa do que o Safari do iPhone consegue desenhar */
export const PRINT_COVER_MAX_SIDE = 3000;
/** Peso médio esperado de uma foto reduzida, só para a estimativa antes de montar */
const TYPICAL_PHOTO_BYTES = 250 * 1024;
/** O texto base64 ocupa um terço a mais que o arquivo */
const BASE64_GROWTH = 4 / 3;
const CITY_MAP_BYTES = 200 * 1024;
const BOOK_BASE_BYTES = 300 * 1024;

export interface BookPhotoFile {
  blob: Blob;
  width: number;
  height: number;
}

/** Tamanho final cabendo no limite, sem nunca ampliar. */
export function fitWithin(
  width: number,
  height: number,
  maxSide: number,
): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function estimateBookBytes(
  originalPhotoSizes: readonly number[],
  cityMapCount: number,
): number {
  return originalPhotoSizes.reduce(
    (sum, size) => sum + Math.min(size, TYPICAL_PHOTO_BYTES) * BASE64_GROWTH,
    BOOK_BASE_BYTES + cityMapCount * CITY_MAP_BYTES * BASE64_GROWTH,
  );
}

async function openPhoto<T>(
  original: Blob,
  read: (image: HTMLImageElement) => T | Promise<T>,
): Promise<T> {
  const url = URL.createObjectURL(original);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Formato de foto não reconhecido'));
      image.src = url;
    });
    return await read(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Largura e altura já na orientação certa, sem abrir a imagem inteira na memória. */
export function measurePhoto(original: Blob): Promise<{ width: number; height: number }> {
  return openPhoto(original, (image) => ({
    width: image.naturalWidth,
    height: image.naturalHeight,
  }));
}

/**
 * Cópia menor em JPEG, já na orientação certa. Redesenhar a imagem também descarta o EXIF: a
 * localização gravada pela câmera não vai para o livro. Falha se o navegador não abre o formato
 * (HEIC fora do Safari, por exemplo).
 */
export function shrinkPhoto(original: Blob, maxSide = BOOK_PHOTO_MAX_SIDE): Promise<BookPhotoFile> {
  return openPhoto(original, async (image) => {
    await image.decode();
    const { width, height } = fitWithin(image.naturalWidth, image.naturalHeight, maxSide);
    const canvas = document.createElement('canvas');
    try {
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Sem memória para reduzir a foto');
      // O JPEG não tem transparência: sem isto, o fundo de um PNG ficaria preto
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
      );
      if (!blob) throw new Error('Não foi possível gravar a foto reduzida');
      return { blob, width, height };
    } finally {
      // O Safari só devolve a memória da imagem quando a tela de desenho é zerada
      canvas.width = 0;
      canvas.height = 0;
    }
  });
}
