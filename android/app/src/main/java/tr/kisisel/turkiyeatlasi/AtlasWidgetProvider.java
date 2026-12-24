package tr.kisisel.turkiyeatlasi;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Ana ekran widget'ı: gidilen illerin haritası, il sayacı ve günün kaydı. Uygulamanın yazdığı özeti (src/lib/widget/) okur
 * ve gösterir; hiçbir şey hesaplamaz, hiçbir dosyayı değiştirmez. Neyin görüneceği WidgetRules'tadır.
 */
public class AtlasWidgetProvider extends AppWidgetProvider {

    private static final String FOLDER = "widget";
    // Yazım yarıda kaldıysa yeni özet, adı henüz değiştirilmemiş ikinci dosyadadır.
    private static final String[] SUMMARY_FILES = { "ozet.json", "ozet.yeni.json" };
    private static final int SUMMARY_VERSION = 1;

    private static final int REQUEST_APP = 0;
    private static final int REQUEST_MAP = 1;
    private static final int REQUEST_DAY = 2;

    // Okuma ve çizim birlikte sıralanır: sistemin yenilemesi ile uygulamanınki aynı anda gelirse, eski özeti okumuş olan
    // yenisinin üstüne çizemez.
    private static final Object LOCK = new Object();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        try {
            draw(context, manager, widgetIds);
        } catch (Exception error) {
            // Widget eski hâliyle kalır; yakalanmayan hata uygulamayı düşürürdü. Sonraki yenileme yeniden dener.
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int widgetId, Bundle options) {
        try {
            draw(context, manager, new int[] { widgetId });
        } catch (Exception error) {
            // onUpdate'teki gibi.
        }
    }

    /** Ana ekrandaki bütün widget'ları özetten yeniden çizer; hatayı çağırana verir. */
    static void refresh(Context context, AppWidgetManager manager) {
        draw(context, manager, widgetIds(context, manager));
    }

    static int[] widgetIds(Context context, AppWidgetManager manager) {
        return manager.getAppWidgetIds(new ComponentName(context, AtlasWidgetProvider.class));
    }

    private static void draw(Context context, AppWidgetManager manager, int[] widgetIds) {
        if (widgetIds.length == 0) {
            return;
        }
        synchronized (LOCK) {
            Source source = Source.read(new File(context.getFilesDir(), FOLDER));
            String today = LocalDate.now().toString();
            for (int widgetId : widgetIds) {
                manager.updateAppWidget(widgetId, everySize(context, manager, widgetId, source, today));
            }
        }
    }

    // Android 12'den beri yerleşimlerin hepsi birden verilir, ölçüye uyanı ana ekran seçer. Eskisinde ölçü sorulur: dik
    // tutulan telefonda en dar ve en yüksek, yan çevrilmişte en geniş ve en alçak değer geçerlidir.
    private static RemoteViews everySize(Context context, AppWidgetManager manager, int widgetId, Source source, String today) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Map<SizeF, RemoteViews> views = new HashMap<>();
            for (WidgetRules.Size size : WidgetRules.Size.values()) {
                views.put(new SizeF(size.minWidth, size.minHeight), oneSize(context, source, size, today));
            }
            return new RemoteViews(views);
        }
        Bundle options = manager.getAppWidgetOptions(widgetId);
        WidgetRules.Size portrait = WidgetRules.size(
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH),
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
        );
        WidgetRules.Size landscape = WidgetRules.size(
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH),
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
        );
        RemoteViews upright = oneSize(context, source, portrait, today);
        return landscape == portrait ? upright : new RemoteViews(oneSize(context, source, landscape, today), upright);
    }

    // Ana ekran, yerleşimi değişmeyen widget'ı baştan kurmaz, yeni değerleri eskisinin üstüne yazar. Bu yüzden değişebilen
    // her değer her seferinde yazılır; yazılmayan renkler için de sabit takımın yerleşim kimliği ayrıdır (layout).
    private static RemoteViews oneSize(Context context, Source source, WidgetRules.Size size, String today) {
        WidgetRules.Summary summary = source.summary;
        WidgetRules.Screen screen = WidgetRules.screen(summary, size, today, source.hasMaps());
        if (screen.unprepared) {
            return unprepared(context);
        }
        Palette palette = Palette.of(summary.theme);
        RemoteViews views = new RemoteViews(context.getPackageName(), layout(size, palette != null));
        views.setTextViewText(R.id.widget_count, summary.count);
        views.setTextViewText(R.id.widget_total, screen.total);
        views.setViewVisibility(R.id.widget_map, screen.map ? View.VISIBLE : View.GONE);
        if (screen.map && source.light != null) {
            views.setImageViewBitmap(R.id.widget_map_light, source.light);
        }
        if (screen.map && source.dark != null) {
            views.setImageViewBitmap(R.id.widget_map_dark, source.dark);
        }
        if (size == WidgetRules.Size.SMALL) {
            views.setViewVisibility(R.id.widget_counter, View.VISIBLE);
            views.setViewVisibility(R.id.widget_message, View.GONE);
        }
        // Harita ve sayı: günün kaydı dışında kalan her yer.
        views.setContentDescription(android.R.id.background, summary.countSpoken);
        views.setOnClickPendingIntent(android.R.id.background, openAddress(context, REQUEST_MAP, WidgetRules.MAP_ADDRESS));
        if (screen.dayArea) {
            WidgetRules.Day day = screen.day;
            views.setTextViewText(R.id.widget_name, day == null ? context.getString(R.string.widget_renew) : day.name);
            views.setOnClickPendingIntent(
                R.id.widget_day,
                day == null ? openApp(context) : openAddress(context, REQUEST_DAY, WidgetRules.ADDRESS_PREFIX + day.route)
            );
            if (!screen.details) {
                // Kaydın adı alçak boyda tek satırdır; onun yerine geçen cümle bölünebilir ki sonu görünsün.
                views.setInt(R.id.widget_name, "setMaxLines", day == null ? 2 : 1);
            }
        }
        if (screen.details) {
            views.setTextViewText(R.id.widget_caption, summary.caption);
            views.setTextViewText(R.id.widget_day_label, summary.dayLabel);
            views.setTextViewText(R.id.widget_meta, screen.meta ? screen.day.meta : "");
            views.setViewVisibility(R.id.widget_meta, screen.meta ? View.VISIBLE : View.GONE);
        }
        if (palette != null) {
            paint(context, views, palette, screen);
        }
        return views;
    }

    // Özet yokken seçili tema da bilinmez; renkler telefonun temasından gelir. Üç boyda aynı yerleşim kullanılır.
    private static RemoteViews unprepared(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), layout(WidgetRules.Size.SMALL, false));
        views.setViewVisibility(R.id.widget_map, View.GONE);
        views.setViewVisibility(R.id.widget_counter, View.GONE);
        views.setViewVisibility(R.id.widget_message, View.VISIBLE);
        views.setContentDescription(android.R.id.background, context.getString(R.string.widget_prepare));
        views.setOnClickPendingIntent(android.R.id.background, openApp(context));
        return views;
    }

    // "Telefonla aynı"da renk ve haritanın hangisinin görüneceği yerleşimden, telefonun gündüz ya da gece kaynağından gelir;
    // "Açık" ve "Koyu"da Java yazar. İkisi aynı dosyadır, kimlikleri ayrıdır: tema seçimi değişince ana ekran yerleşimi
    // baştan kurar, eski takımın renkleri üstünde kalmaz.
    private static int layout(WidgetRules.Size size, boolean fixed) {
        switch (size) {
            case WIDE:
                return fixed ? R.layout.widget_wide_fixed : R.layout.widget_wide;
            case WIDE_LOW:
                return fixed ? R.layout.widget_wide_low_fixed : R.layout.widget_wide_low;
            default:
                return fixed ? R.layout.widget_small_fixed : R.layout.widget_small;
        }
    }

    private static void paint(Context context, RemoteViews views, Palette palette, WidgetRules.Screen screen) {
        int ink = context.getColor(palette.ink);
        int muted = context.getColor(palette.inkMuted);
        views.setInt(android.R.id.background, "setBackgroundResource", palette.background);
        views.setViewVisibility(R.id.widget_map_light, palette == Palette.LIGHT ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_map_dark, palette == Palette.DARK ? View.VISIBLE : View.GONE);
        views.setTextColor(R.id.widget_count, ink);
        views.setTextColor(R.id.widget_total, muted);
        if (screen.dayArea) {
            views.setTextColor(R.id.widget_name, ink);
        }
        if (screen.details) {
            views.setTextColor(R.id.widget_caption, muted);
            views.setInt(R.id.widget_divider, "setBackgroundColor", context.getColor(palette.divider));
            views.setTextColor(R.id.widget_day_label, muted);
            views.setTextColor(R.id.widget_meta, muted);
        }
    }

    // Uygulamayı kendi simgesiyle açılmış gibi açar: açıksa kaldığı yerden sürer.
    private static PendingIntent openApp(Context context) {
        Intent intent = new Intent(Intent.ACTION_MAIN);
        intent.addCategory(Intent.CATEGORY_LAUNCHER);
        return open(context, REQUEST_APP, intent);
    }

    private static PendingIntent openAddress(Context context, int request, String address) {
        return open(context, request, new Intent(Intent.ACTION_VIEW, Uri.parse(address)));
    }

    private static PendingIntent open(Context context, int request, Intent intent) {
        intent.setClass(context, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, request, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Seçili tema "Açık" ya da "Koyu" iken yazılan sabit renk takımı (src/theme.css). */
    private enum Palette {
        LIGHT(
            R.drawable.widget_acik_background,
            R.color.widget_acik_ink,
            R.color.widget_acik_ink_muted,
            R.color.widget_acik_divider
        ),
        DARK(R.drawable.widget_koyu_background, R.color.widget_koyu_ink, R.color.widget_koyu_ink_muted, R.color.widget_koyu_divider);

        final int background;
        final int ink;
        final int inkMuted;
        final int divider;

        Palette(int background, int ink, int inkMuted, int divider) {
            this.background = background;
            this.ink = ink;
            this.inkMuted = inkMuted;
            this.divider = divider;
        }

        // Telefonun teması geçerliyse null: hiçbir renk yazılmaz.
        static Palette of(WidgetRules.Theme theme) {
            switch (theme) {
                case LIGHT:
                    return LIGHT;
                case DARK:
                    return DARK;
                default:
                    return null;
            }
        }
    }

    /** Klasörden okunanlar: özet ve seçili temanın gerektirdiği resimler. */
    private static final class Source {

        final WidgetRules.Summary summary;
        final Bitmap light;
        final Bitmap dark;

        private Source(WidgetRules.Summary summary, Bitmap light, Bitmap dark) {
            this.summary = summary;
            this.light = light;
            this.dark = dark;
        }

        boolean hasMaps() {
            return (
                summary != null &&
                (light != null || summary.theme == WidgetRules.Theme.DARK) &&
                (dark != null || summary.theme == WidgetRules.Theme.LIGHT)
            );
        }

        // Özet ya da andığı resim bulunamazsa araya uygulamanın yazımı girmiş olabilir: bir kez baştan okunur.
        static Source read(File folder) {
            Source first = readOnce(folder);
            return first.hasMaps() ? first : readOnce(folder);
        }

        private static Source readOnce(File folder) {
            WidgetRules.Summary summary = readSummary(folder);
            if (summary == null) {
                return new Source(null, null, null);
            }
            return new Source(
                summary,
                summary.theme == WidgetRules.Theme.DARK ? null : readMap(folder, summary.mapLight),
                summary.theme == WidgetRules.Theme.LIGHT ? null : readMap(folder, summary.mapDark)
            );
        }

        private static WidgetRules.Summary readSummary(File folder) {
            for (String name : SUMMARY_FILES) {
                try {
                    byte[] bytes = Files.readAllBytes(new File(folder, name).toPath());
                    return parse(new String(bytes, StandardCharsets.UTF_8));
                } catch (IOException | JSONException error) {
                    // Dosya yok ya da yarım: sıradakine bakılır.
                }
            }
            return null;
        }

        // Biçimi tanınmayan özet okunmaz (null); alanı eksik olan bozuk sayılır.
        private static WidgetRules.Summary parse(String text) throws JSONException {
            JSONObject json = new JSONObject(text);
            if (json.getInt("v") != SUMMARY_VERSION) {
                return null;
            }
            List<WidgetRules.Day> days = new ArrayList<>();
            JSONArray rows = json.getJSONArray("days");
            for (int index = 0; index < rows.length(); index++) {
                JSONObject row = rows.optJSONObject(index);
                if (row != null) {
                    days.add(new WidgetRules.Day(row.optString("date"), row.optString("name"), row.optString("meta"), row.optString("route")));
                }
            }
            return new WidgetRules.Summary(
                WidgetRules.theme(json.getString("theme")),
                json.getString("count"),
                json.getString("total"),
                json.getString("caption"),
                json.getString("totalShort"),
                json.getString("countSpoken"),
                json.getString("mapLight"),
                json.getString("mapDark"),
                json.getString("dayLabel"),
                days
            );
        }

        private static Bitmap readMap(File folder, String name) {
            if (!WidgetRules.isMapFile(name)) {
                return null;
            }
            String path = new File(folder, name).getPath();
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(path, options);
            if (options.outWidth <= 0 || options.outHeight <= 0) {
                return null;
            }
            options.inJustDecodeBounds = false;
            options.inSampleSize = WidgetRules.sampleSize(options.outWidth, options.outHeight);
            // Resim noktası noktasına okunur; ekranın yoğunluğuna göre büyütülmez.
            options.inScaled = false;
            return BitmapFactory.decodeFile(path, options);
        }
    }
}
