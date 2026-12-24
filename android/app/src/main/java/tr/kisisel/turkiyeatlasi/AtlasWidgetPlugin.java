package tr.kisisel.turkiyeatlasi;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Uygulamanın ana ekran widget'ıyla konuşması (src/lib/widget/plugin.ts): kaç widget var, yeniden çiz, eklemeyi sor. Girdi
 * almaz, izin istemez. Yakalanmayan hata uygulamayı düşürürdü; hepsi widget-unavailable koduyla döner.
 */
@CapacitorPlugin(name = "AtlasWidget")
public class AtlasWidgetPlugin extends Plugin {

    private static final String UNAVAILABLE = "widget-unavailable";

    @PluginMethod
    public void status(PluginCall call) {
        JSObject status = new JSObject();
        try {
            // Widget desteği olmayan cihazda yönetici yoktur.
            AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
            status.put("count", manager == null ? 0 : AtlasWidgetProvider.widgetIds(getContext(), manager).length);
            status.put("canPin", manager != null && manager.isRequestPinAppWidgetSupported());
        } catch (Exception error) {
            call.reject("Widget durumu okunamadı", UNAVAILABLE, error);
            return;
        }
        call.resolve(status);
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
            if (manager != null) {
                AtlasWidgetProvider.refresh(getContext(), manager);
            }
        } catch (Exception error) {
            call.reject("Widget yenilenemedi", UNAVAILABLE, error);
            return;
        }
        call.resolve();
    }

    // Android'in ekleme sorusunu açar. Kullanıcının onayladığı ya da vazgeçtiği buradan bilinmez.
    @PluginMethod
    public void pin(PluginCall call) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
            ComponentName widget = new ComponentName(getContext(), AtlasWidgetProvider.class);
            if (manager == null || !manager.isRequestPinAppWidgetSupported() || !manager.requestPinAppWidget(widget, null, null)) {
                call.reject("Widget ekleme sorusu açılmadı", UNAVAILABLE);
                return;
            }
        } catch (Exception error) {
            call.reject("Widget ekleme sorusu açılamadı", UNAVAILABLE, error);
            return;
        }
        call.resolve();
    }
}
