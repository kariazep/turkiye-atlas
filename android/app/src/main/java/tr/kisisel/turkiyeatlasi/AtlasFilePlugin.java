package tr.kisisel.turkiyeatlasi;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;

/**
 * Özel klasördeki bir dosyanın içeriğini diske zorlar (src/lib/journal/fileSync.ts). Dosya eklentisi yazdığını
 * zorlamaz; geri okuma işletim sistemi önbelleğinden gelebilir. Dosya yalnızca okumak için açılır: kesilmez, içeriği ve
 * boyu değişmez.
 */
@CapacitorPlugin(name = "AtlasFile")
public class AtlasFilePlugin extends Plugin {

    @PluginMethod
    public void sync(PluginCall call) {
        String name = call.getString("name");
        // Yalnızca özel klasördeki düz bir ad: başka bir klasöre çıkılamaz.
        if (name == null || name.isEmpty() || name.contains("/") || name.contains("\\") || name.equals(".") || name.equals("..")) {
            call.reject("Geçersiz dosya adı", "invalid-name");
            return;
        }
        File file = new File(getContext().getFilesDir(), name);
        if (!file.isFile()) {
            call.reject("Dosya yok", "missing");
            return;
        }
        // Akış her yolda kapanır.
        try (FileInputStream stream = new FileInputStream(file)) {
            stream.getFD().sync();
        } catch (Exception error) {
            call.reject("Dosya diske zorlanamadı", "sync-failed", error);
            return;
        }
        call.resolve();
    }
}
