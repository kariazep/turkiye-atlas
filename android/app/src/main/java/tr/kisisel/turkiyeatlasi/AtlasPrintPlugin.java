package tr.kisisel.turkiyeatlasi;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintJob;
import android.print.PrintManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Uygulamanın açık sayfasını Android'in yazdırma ekranında açar (src/lib/print/print.ts). İzin istemez. Öğrenilebilen
 * tek şey ekranın açıldığıdır: kullanıcının yazıcı mı, PDF mi seçtiği ya da vazgeçtiği bilinmez.
 */
@CapacitorPlugin(name = "AtlasPrint")
public class AtlasPrintPlugin extends Plugin {

    private static final String UNAVAILABLE = "print-unavailable";

    @PluginMethod
    public void print(PluginCall call) {
        String jobName = call.getString("jobName");
        if (jobName == null || jobName.trim().isEmpty()) {
            call.reject("Yazdırma işinin adı yok", UNAVAILABLE);
            return;
        }
        // Yöntemler Capacitor'ın kendi iş parçacığında çalışır; WebView'e ve yazdırma ekranına yalnızca ana iş
        // parçacığından dokunulur.
        getBridge().executeOnMainThread(() -> openPrintScreen(call, jobName));
    }

    // Bağdaştırıcı sayfayı yazdırma ekranı isteyince okur. WebView uygulamanın kendisininkidir ve köprü onu tutar;
    // yalnızca yazdırmak için açılan bir WebView gibi iş bitmeden bellekten silinmez, ayrıca saklamak gerekmez.
    private void openPrintScreen(PluginCall call, String jobName) {
        try {
            PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
            PrintJob job = null;
            if (manager != null) {
                PrintDocumentAdapter document = getBridge().getWebView().createPrintDocumentAdapter(jobName);
                PrintAttributes paper = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build();
                job = manager.print(jobName, document, paper);
            }
            // Yazdırma hizmeti olmayan telefonda ekran açılmaz, iş de dönmez.
            if (job == null) {
                call.reject("Yazdırma ekranı açılmadı", UNAVAILABLE);
                return;
            }
        } catch (Exception error) {
            // Ana iş parçacığında yakalanmayan hata uygulamayı kapatırdı.
            call.reject("Yazdırma ekranı açılamadı", UNAVAILABLE, error);
            return;
        }
        call.resolve();
    }
}
