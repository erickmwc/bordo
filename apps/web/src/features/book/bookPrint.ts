import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory } from '@capacitor/filesystem';
import { writeNativeFile } from '@/storage/saveFile';

/** Ponte com a impressão do Android (`BookPrinterPlugin.java`): o WebView não tem `print()`. */
interface BookPrinterPlugin {
  print(options: { uri: string; jobName: string }): Promise<void>;
}

const BookPrinter = registerPlugin<BookPrinterPlugin>('BookPrinter');

/** Abre a tela de impressão do aparelho, que também salva em PDF. */
export async function printBook(
  file: { blob: Blob; fileName: string },
  preview: HTMLIFrameElement,
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    // Nome fixo: se sobrar de uma impressão interrompida, a próxima o substitui
    const uri = await writeNativeFile('livro-para-imprimir.html', file.blob, Directory.Cache);
    await BookPrinter.print({ uri, jobName: file.fileName.replace(/\.html$/, '') });
    return;
  }
  const { contentWindow } = preview;
  if (!contentWindow) throw new Error('Prévia do livro indisponível');
  contentWindow.focus();
  contentWindow.print();
}
