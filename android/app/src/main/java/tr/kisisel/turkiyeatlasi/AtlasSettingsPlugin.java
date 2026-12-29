package tr.kisisel.turkiyeatlasi;

import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Telefonun iki ayar sayfasını açar (src/lib/phoneSettings/plugin.ts): uygulamanın kendi sayfası ve konum ayarları. Girdi
 * almaz, izin istemez. Niyetlere bayrak eklenmez: sayfa uygulamanın kendi görevinde, etkinliğin üstünde açılır ve "geri"
 * uygulamaya döner. Yeni görev bayrağı, Ayarlar'ın önceden açık görevini öne getirip "geri"yi oraya götürebilirdi.
 */
@CapacitorPlugin(name = "AtlasSettings")
public class AtlasSettingsPlugin extends Plugin {

    private static final String UNAVAILABLE = "settings-unavailable";

    @PluginMethod
    public void openApp(PluginCall call) {
        Uri address = Uri.fromParts("package", getContext().getPackageName(), null);
        open(call, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, address));
    }

    @PluginMethod
    public void openLocation(PluginCall call) {
        open(call, new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
    }

    // Sayfası olmayan ya da açtırmayan telefonda hata yakalanır; yakalanmazsa uygulama kapanırdı.
    private void open(PluginCall call, Intent intent) {
        try {
            getActivity().startActivity(intent);
        } catch (Exception error) {
            call.reject("Ayarlar açılamadı", UNAVAILABLE, error);
            return;
        }
        call.resolve();
    }
}
