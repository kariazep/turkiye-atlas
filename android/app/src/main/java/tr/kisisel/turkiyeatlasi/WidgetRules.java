package tr.kisisel.turkiyeatlasi;

import java.util.Collections;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Ana ekran widget'ının Android'den bağımsız kuralları: hangi boyda ve hangi hâlde ne görünür, bugünün satırı hangisidir,
 * hangi tema geçerlidir, hangi dosya adı ve adres kabul edilir. Sayı ve cümle üretmez; onları uygulama özet dosyasına
 * hazır yazar (src/lib/widget/types.ts).
 */
final class WidgetRules {

    /** Uygulamanın kendi şeması; dokunuş bu önekle başlar (src/lib/widget/openFromWidget.ts yalnızca bunu kabul eder). */
    static final String ADDRESS_PREFIX = "tr.kisisel.turkiyeatlasi://widget/";
    static final String MAP_ADDRESS = ADDRESS_PREFIX + "harita";

    /** Uygulamanın çizdiği harita resminin ölçüsü. */
    static final int MAP_WIDTH = 600;
    static final int MAP_HEIGHT = 259;

    private static final Pattern MAP_FILE = Pattern.compile("harita-(acik|koyu)-[a-z0-9]{1,64}\\.png");
    private static final Pattern RECORD_ROUTE = Pattern.compile("il/[1-9][0-9]?/(yer|lezzet|mekan)/[^/?#\\s]{1,200}");

    private WidgetRules() {}

    /**
     * Boylar ve sığdıkları en küçük ölçü (dp). Android 12 ve üstü, bu ölçülerden widget'a sığanlar içinde ölçüsü
     * widget'ınkine en yakın olanı seçer; hiçbiri sığmazsa alanı en küçük olanı. Yalnızca eşiklerin kendisi yazılır,
     * öteki yön 1'dir: böylece yan çevrilmiş telefonda çok alçalan widget da genişliğine göre seçilir. Son ikisinin
     * yerleşimi aynıdır: kaydın adının ikinci satırı ancak 176 dp'den sonra, altındaki satırı kırpmadan sığar.
     */
    enum Size {
        SMALL(1, 1),
        WIDE_LOW(250, 1),
        WIDE(250, 150),
        WIDE_TALL(250, 176);

        final int minWidth;
        final int minHeight;

        Size(int minWidth, int minHeight) {
            this.minWidth = minWidth;
            this.minHeight = minHeight;
        }
    }

    /** Android 12'den eskisinde ölçüden yerleşim. Ölçü henüz bilinmiyorsa (0) tanım dosyasındaki en küçük başlangıç boyu. */
    static Size size(int widthDp, int heightDp) {
        if (widthDp <= 0 || heightDp <= 0) {
            return Size.WIDE_LOW;
        }
        if (widthDp < Size.WIDE.minWidth) {
            return Size.SMALL;
        }
        if (heightDp < Size.WIDE.minHeight) {
            return Size.WIDE_LOW;
        }
        return heightDp < Size.WIDE_TALL.minHeight ? Size.WIDE : Size.WIDE_TALL;
    }

    enum Theme {
        LIGHT,
        DARK,
        SYSTEM
    }

    /** Ayarlar'daki seçim. Tanınmayan değerde telefonun teması geçerlidir. */
    static Theme theme(String value) {
        if ("light".equals(value)) {
            return Theme.LIGHT;
        }
        return "dark".equals(value) ? Theme.DARK : Theme.SYSTEM;
    }

    /** Günün kaydı, bir gün için. */
    static final class Day {

        final String date;
        final String name;
        final String meta;
        final String route;

        Day(String date, String name, String meta, String route) {
            this.date = date;
            this.name = name;
            this.meta = meta;
            this.route = route;
        }

        // Eksik ya da bozuk satır yok sayılır; o gün "listede yok" olur.
        private boolean isWhole() {
            return date != null && name != null && !name.isEmpty() && meta != null && route != null && RECORD_ROUTE.matcher(route).matches();
        }
    }

    /** ozet.json'un içeriği. */
    static final class Summary {

        final Theme theme;
        final String count;
        final String total;
        final String caption;
        final String totalShort;
        final String countSpoken;
        final String mapLight;
        final String mapDark;
        final String dayLabel;
        final List<Day> days;

        Summary(
            Theme theme,
            String count,
            String total,
            String caption,
            String totalShort,
            String countSpoken,
            String mapLight,
            String mapDark,
            String dayLabel,
            List<Day> days
        ) {
            this.theme = theme;
            this.count = count;
            this.total = total;
            this.caption = caption;
            this.totalShort = totalShort;
            this.countSpoken = countSpoken;
            this.mapLight = mapLight;
            this.mapDark = mapDark;
            this.dayLabel = dayLabel;
            this.days = Collections.unmodifiableList(days);
        }
    }

    /** Bugünün satırı; listede yoksa (60 gün geçti ya da telefonun tarihi geride) null. */
    static Day dayOf(List<Day> days, String today) {
        for (Day day : days) {
            if (day != null && day.isWhole() && day.date.equals(today)) {
                return day;
            }
        }
        return null;
    }

    /** Bir boyda neyin görüneceği. */
    static final class Screen {

        /** Özet okunamadı: yalnızca "Hazırlamak için uygulamayı aç." görünür ve her yer uygulamayı açar. */
        final boolean unprepared;
        /** Harita; resmi okunamadıysa yalnızca sayı ve kayıt kalır. */
        final boolean map;
        /** Sayının yanındaki yazı: genişte "/ 81", küçükte "/ 81 il". */
        final String total;
        /** Günün kaydının alanı ve bugünün satırı. Alan var, satır yoksa adın yerinde uygulamayı açtıran cümle durur. */
        final boolean dayArea;
        final Day day;
        /** Adın en çok kaç satır olduğu. Onun yerine geçen cümle her boyda bölünebilir ki sonu görünsün. */
        final int nameLines;
        /** Geniş boyun ayrıntıları: "ilde iz bıraktın", çizgi, üst etiket ve kaydın alt satırı. */
        final boolean details;
        final boolean meta;

        private Screen(Summary summary, Size size, Day day, boolean mapReadable) {
            unprepared = summary == null;
            map = !unprepared && mapReadable;
            total = unprepared ? "" : size == Size.SMALL ? summary.totalShort : summary.total;
            dayArea = !unprepared && size != Size.SMALL;
            this.day = dayArea ? day : null;
            nameLines = day != null && size != Size.WIDE_TALL ? 1 : 2;
            details = !unprepared && (size == Size.WIDE || size == Size.WIDE_TALL);
            meta = details && day != null;
        }
    }

    /** summary: okunamadıysa null. mapReadable: seçili temanın gerektirdiği her resim okunabildi. */
    static Screen screen(Summary summary, Size size, String today, boolean mapReadable) {
        return new Screen(summary, size, summary == null ? null : dayOf(summary.days, today), mapReadable);
    }

    /** Özetteki resim adı yalnızca kendi klasöründeki bir haritayı gösterebilir. */
    static boolean isMapFile(String name) {
        return name != null && MAP_FILE.matcher(name).matches();
    }

    /** Beklenenden büyük resmin kaçta bire okunacağı (ikinin kuvveti). */
    static int sampleSize(int width, int height) {
        int sample = 1;
        while (width / sample > MAP_WIDTH || height / sample > MAP_HEIGHT) {
            sample *= 2;
        }
        return sample;
    }

    /** Uygulamayı açan niyetin verisi bir widget dokunuşu mu. */
    static boolean isWidgetAddress(String address) {
        return address != null && address.startsWith(ADDRESS_PREFIX);
    }
}
