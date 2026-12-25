package app.bordo.travel;

import android.content.Context;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;

/** Abre a impressão do Android (que também salva em PDF) para o Livro de Bordo. */
@CapacitorPlugin(name = "BookPrinter")
public class BookPrinterPlugin extends Plugin {

    /** Milésimos de polegada; o próprio livro define as margens, estas valem se ele for ignorado */
    private static final PrintAttributes.Margins A4_MARGINS =
        new PrintAttributes.Margins(630, 709, 630, 787);

    /** Precisa continuar vivo até o fim da impressão, senão o Android o descarta no meio */
    private WebView printView;

    @PluginMethod
    public void print(PluginCall call) {
        String uri = call.getString("uri");
        String jobName = call.getString("jobName", "Livro de bordo");
        File file;
        try {
            file = new File(String.valueOf(Uri.parse(String.valueOf(uri)).getPath())).getCanonicalFile();
            File cache = getContext().getCacheDir().getCanonicalFile();
            if (!file.isFile() || !file.getPath().startsWith(cache.getPath() + File.separator)) {
                call.reject("Arquivo do livro não encontrado");
                return;
            }
        } catch (IOException e) {
            call.reject("Arquivo do livro não encontrado", e);
            return;
        }
        getActivity().runOnUiThread(() -> openPrintDialog(call, file, jobName));
    }

    private void openPrintDialog(PluginCall call, File file, String jobName) {
        discardPrintView();
        // A impressão exige o contexto da tela aberta, não o do aplicativo
        WebView view = new WebView(getActivity());
        printView = view;
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(false);
        settings.setAllowFileAccess(true);
        settings.setBlockNetworkLoads(true);
        view.setWebViewClient(
            new WebViewClient() {
                private boolean printed = false;

                @Override
                public void onPageFinished(WebView finished, String url) {
                    if (printed || finished != printView) return;
                    printed = true;
                    try {
                        PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                        PrintAttributes attributes = new PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                            .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                            .setMinMargins(A4_MARGINS)
                            .build();
                        manager.print(jobName, new BookAdapter(finished, jobName, file), attributes);
                        call.resolve();
                    } catch (RuntimeException e) {
                        discardPrintView();
                        call.reject("Não foi possível abrir a impressão", e);
                    }
                }

                @Override
                public boolean onRenderProcessGone(WebView gone, RenderProcessGoneDetail detail) {
                    // Sem isto, um livro grande demais para a memória fecharia o app inteiro
                    if (gone == printView) discardPrintView();
                    if (!printed) call.reject("Memória insuficiente para imprimir o livro");
                    return true;
                }
            }
        );
        view.loadUrl(Uri.fromFile(file).toString());
    }

    private void discardPrintView() {
        if (printView == null) return;
        printView.destroy();
        printView = null;
    }

    @Override
    protected void handleOnDestroy() {
        discardPrintView();
    }

    /** Repassa tudo ao adaptador do WebView e, no fim, libera a memória e apaga a cópia. */
    private class BookAdapter extends PrintDocumentAdapter {

        private final WebView view;
        private final PrintDocumentAdapter source;
        private final File file;

        BookAdapter(WebView view, String jobName, File file) {
            this.view = view;
            this.source = view.createPrintDocumentAdapter(jobName);
            this.file = file;
        }

        @Override
        public void onStart() {
            source.onStart();
        }

        @Override
        public void onLayout(
            PrintAttributes oldAttributes,
            PrintAttributes newAttributes,
            CancellationSignal cancellationSignal,
            LayoutResultCallback callback,
            Bundle extras
        ) {
            source.onLayout(oldAttributes, newAttributes, cancellationSignal, callback, extras);
        }

        @Override
        public void onWrite(
            PageRange[] pages,
            ParcelFileDescriptor destination,
            CancellationSignal cancellationSignal,
            WriteResultCallback callback
        ) {
            source.onWrite(pages, destination, cancellationSignal, callback);
        }

        @Override
        public void onFinish() {
            source.onFinish();
            // Outra impressão pode já ter tomado o lugar desta e reescrito o arquivo
            if (view != printView) return;
            discardPrintView();
            if (!file.delete()) file.deleteOnExit();
        }
    }
}
