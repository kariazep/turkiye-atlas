// Kılavuz ayrıştırıcısı: tanıdığı biçimler, reddettikleri ve docs/KULLANIM.md'nin o anki hâli. Sayılar dosyadan türetilir.
import { describe, expect, it } from 'vitest';
import guide from '../../docs/KULLANIM.md?raw';
import { strings } from '../strings';
import stringsSource from '../strings.ts?raw';
import { headingAnchor, parseHelpText, type HelpSpan } from './helpText';
import { atlasByPlate } from '../data/atlas';
import { parseCoordinates } from './coordinates';
import { NEAR_OPTIONS } from './corridor';
import { groupThousands } from './distance';
import { MAX_GPX_BYTES, MAX_GPX_POINTS } from './import/gpx';
import { DEFAULT_STAMP_THRESHOLD, MAX_LISTS, MAX_LIST_ITEMS, MAX_OWN_PLACES, MAX_TRIPS, STAMP_FOOD_OPTIONS, STAMP_PLACE_OPTIONS } from './journal/model';
import { LIST_SPREAD_KM } from './map/constants';
import { MAX_STOPS_PER_LINK } from './maps';
import { MAX_RECENT_SEARCHES } from './prefs/prefs';
import { MAX_ROUTE_STOPS } from './prefs/savedRoute';
import { QUIZ_LENGTH, QUIZ_MIN_PROVINCES } from './quiz';
import { MIN_TEXT_WORD_LENGTH } from './searchCore';
import { ROW_STEP } from './searchState';
import { toUpperTr } from './turkish';
import { STALE_AFTER_DAYS } from './version';

const plain = (text: string): HelpSpan => ({ text, strong: false });
const strong = (text: string): HelpSpan => ({ text, strong: true });

describe('tanınan biçimler', () => {
  it('ana başlık atlanır; giriş paragrafı başlıksız ilk bölümdür; ## bölüm açar', () => {
    expect(parseHelpText('# Ad\n\nGiriş.\n\n## Bir\nParagraf.\n\nİkinci.\n\n## İki\n- Madde\n')).toEqual([
      { title: null, blocks: [{ kind: 'paragraph', spans: [plain('Giriş.')] }] },
      {
        title: 'Bir',
        blocks: [
          { kind: 'paragraph', spans: [plain('Paragraf.')] },
          { kind: 'paragraph', spans: [plain('İkinci.')] },
        ],
      },
      { title: 'İki', blocks: [{ kind: 'list', items: [{ spans: [plain('Madde')], children: [] }] }] },
    ]);
  });

  it('giriş yoksa başlıksız bölüm oluşmaz; boş metin boş listedir', () => {
    expect(parseHelpText('# Ad\n## Bir\nMetin').map(({ title }) => title)).toEqual(['Bir']);
    expect(parseHelpText('')).toEqual([]);
  });

  it('iki boşluk girintili madde, üstündeki maddenin iç maddesidir', () => {
    expect(parseHelpText('- Bir\n  - a\n  - b\n- İki')).toEqual([
      {
        title: null,
        blocks: [
          {
            kind: 'list',
            items: [
              { spans: [plain('Bir')], children: [[plain('a')], [plain('b')]] },
              { spans: [plain('İki')], children: [] },
            ],
          },
        ],
      },
    ]);
  });

  it('kalın ayrı parçadır; ters tırnağın içi olduğu gibi düz metne karışır', () => {
    const spans = (text: string) => {
      const block = parseHelpText(text)[0].blocks[0];
      return block.kind === 'paragraph' ? block.spans : [];
    };
    expect(spans('Önce **kalın yazı** sonra.')).toEqual([plain('Önce '), strong('kalın yazı'), plain(' sonra.')]);
    expect(spans('**Baş** ve **son**')).toEqual([strong('Baş'), plain(' ve '), strong('son')]);
    expect(spans('Dosya (`a-….apk`) burada')).toEqual([plain('Dosya (a-….apk) burada')]);
    expect(spans('`**[x](y)**`')).toEqual([plain('**[x](y)**')]);
    expect(spans('**`dosya` adı**')).toEqual([strong('dosya adı')]);
  });

  it('alt alta satırlar tek paragraftır; Windows satır sonları da okunur', () => {
    expect(parseHelpText('Bir\r\niki\r\n\r\n- Madde\r\n')).toEqual(parseHelpText('Bir iki\n\n- Madde'));
  });

  it('biçime benzeyen sıradan metin reddedilmez', () => {
    for (const text of ['1.9.0 ile değişti.', 'Ayarlar > Yedek', '~5 km', '“2/56” (yerde) #1', "km_2 <3 3'te", '-5 derece']) {
      expect(parseHelpText(text)[0].blocks, text).toEqual([{ kind: 'paragraph', spans: [plain(text)] }]);
    }
  });
});

describe('içindekiler', () => {
  const DOC = '## İçindekiler\n\n- [Bir](#bir)\n- [İki, üç](#i\u0307ki-üç)\n\n## Bir\nMetin.\n\n## İki, üç\nMetin.\n';

  it('maddenin tamamı belge içi bağlantıysa blok içindekilerdir', () => {
    expect(parseHelpText(DOC)[0]).toEqual({
      title: 'İçindekiler',
      blocks: [
        {
          kind: 'contents',
          entries: [
            { title: 'Bir', anchor: 'bir' },
            { title: 'İki, üç', anchor: 'i\u0307ki-üç' },
          ],
        },
      ],
    });
  });

  it('çapa GitHub’ınkidir: yerelsiz küçük harf, noktalama atılır, boşluk tire olur', () => {
    expect(headingAnchor('İşaretleme ve not')).toBe('i\u0307şaretleme-ve-not');
    expect(headingAnchor("Ana ekran widget'ı")).toBe('ana-ekran-widgetı');
    expect(headingAnchor('Damga, yıl ve hedef nasıl sayılır')).toBe('damga-yıl-ve-hedef-nasıl-sayılır');
    expect(headingAnchor('a_b - c 2')).toBe('a_b---c-2');
  });

  const contents = (list: string, rest = '## Bir\nMetin.\n\n## İki\nMetin.') => `## İçindekiler\n\n${list}\n\n${rest}\n`;

  it.each([
    ['bağlantıdan sonra düz madde', contents('- [Bir](#bir)\n- İki'), 'satır 4: bağlantı maddesi düz maddeyle karışmış'],
    ['düz maddeden sonra bağlantı', contents('- İki\n- [Bir](#bir)'), 'satır 4: bağlantı maddesi düz maddeyle karışmış'],
    ['boş satırla ayrılmış düz madde', contents('- [Bir](#bir)\n\n- İki'), 'satır 5: bağlantı maddesi düz maddeyle karışmış'],
    ['bağlantının alt maddesi', contents('- [Bir](#bir)\n  - alt'), 'satır 4'],
    ['bağlantının altına taşan metin', contents('- [Bir](#bir)\ndevamı'), 'satır 4'],
    ['olmayan başlık', contents('- [Üç](#üç)'), 'satır 3: bu adda ## başlığı yok'],
    ['aynı başlık iki kez bağlanmış', contents('- [Bir](#bir)\n- [Bir](#bir)'), 'satır 4: aynı başlık iki kez'],
    ['aynı adda iki bölüm', contents('- [Bir](#bir)', '## Bir\nMetin.\n\n## Bir\nMetin.'), 'satır 3: bu adda birden çok ## başlığı var'],
    ['uymayan çapa', contents('- [Bir](#iki)'), 'satır 3: çapa "#bir" olmalı'],
    ['yerele göre çevrilmiş çapa', contents('- [İki](#iki)'), 'satır 3: çapa "#i\u0307ki" olmalı'],
    ['dış bağlantı', contents('- [Bir](https://example.org)'), 'satır 3: tanınmayan biçim'],
    ['bağlantının yanında metin', contents('- [Bir](#bir) bölümü'), 'satır 3: tanınmayan biçim'],
    ['satır içi köşeli ayraç', contents('- Bkz. [Bir]'), 'satır 3: tanınmayan biçim'],
    ['paragrafta belge içi bağlantı', contents('[Bir](#bir)'), 'satır 3: tanınmayan biçim'],
    ['kendi bölümüne bağlantı', contents('- [İçindekiler](#i\u0307çindekiler)'), 'satır 3: bağlantı kendi bölümünü gösteriyor'],
    ['aynı çapayı üreten iki ad', contents('- [Bir](#bir)', '## Bir\nMetin.\n\n## Bir!\nMetin.'), 'satır 3: başka bir ## başlığı da aynı çapayı üretiyor'],
    ['paragrafla aynı bölümde', contents('Giriş.\n\n- [Bir](#bir)'), 'satır 5: içindekiler bölümünün tek bloğu değil'],
    ['düz listeyle aynı bölümde', contents('- [Bir](#bir)\n\nMetin.\n\n- düz'), 'satır 3: içindekiler bölümünün tek bloğu değil'],
    ['başlıksız giriş bölümünde', '- [Bir](#bir)\n\n## Bir\nMetin.\n', 'satır 1: içindekiler başlıksız giriş bölümünde'],
  ])('%s hata verir', (_name, text, message) => {
    expect(() => parseHelpText(text)).toThrow(`Kılavuz, ${message}`);
  });

  it('kılavuzun içindekileri öteki bütün bölümlerdir, aynı sırayla; çapalar GitHub’ınkidir', () => {
    const sections = parseHelpText(guide);
    expect(sections[1].title).toBe('İçindekiler');
    expect(sections[1].blocks).toHaveLength(1);
    const [block] = sections[1].blocks;
    const entries = block.kind === 'contents' ? block.entries : [];
    const titles = guide
      .split('\n')
      .filter((line) => line.startsWith('## ') && line !== '## İçindekiler')
      .map((line) => line.slice(3));
    expect(entries).toEqual(titles.map((title) => ({ title, anchor: headingAnchor(title) })));
    // GitHub'ın ürettiği çapalar, sabit: işlev değişirse kendi çıktısıyla karşılaştırma bunu yakalamazdı.
    expect(entries.map(({ anchor }) => anchor)).toEqual([
      'kurma-ve-güncelleme',
      'ekranlar',
      'harita-görünümü',
      'kayıt-sayfasında-ne-var',
      'i\u0307şaretleme-ve-not',
      'geziler-ve-listeler',
      'kendi-yerin',
      'başka-uygulamadan-yer-alma',
      'kapandı-notu',
      'sıralama',
      'yarışma',
      'damga-yıl-ve-hedef-nasıl-sayılır',
      'yakınımda-ve-konum-izni',
      'haritalar-ve-yol-tarifi',
      'arama',
      'görünüm',
      'ana-ekran-widgetı',
      'yardım-ve-tanıtım',
      'paylaşma-ve-dışa-aktarma',
      'yedek-alma-alışkanlığı',
      'uygulamanın-saklamadıkları',
      'sorun-olursa',
    ]);
  });
});

describe('desteklenmeyen biçim', () => {
  it.each([
    ['tablo satırı', '| a | b |'],
    ['kenarsız tablo satırı', 'a | b'],
    ['bağlantı', 'Bkz. [sayfa](https://example.org)'],
    ['başvurulu bağlantı', 'Bkz. [sayfa][1]'],
    ['çıplak adres', 'Bkz. https://example.org'],
    ['görsel', '![harita](harita.png)'],
    ['numaralı liste', '1. Bir'],
    ['parantezli numaralı liste', '2) İki'],
    ['üçüncü düzey başlık', '### Alt'],
    ['altıncı düzey başlık', '###### Alt'],
    ['boşluksuz başlık', '##Alt'],
    ['boş başlık', '## '],
    ['başlıkta kalın', '## **Alt**'],
    ['ikinci ana başlık', '# Bir daha'],
    ['yıldızlı madde', '* Madde'],
    ['artılı madde', '+ Madde'],
    ['boş madde', '-'],
    ['alıntı', '> Alıntı'],
    ['kod bloğu', '```'],
    ['girintili metin', '    kod'],
    ['ayraç', '---'],
    ['altı çizili başlık', '==='],
    ['HTML', 'Bir <b>iki</b>'],
    ['HTML yorumu', '<!-- not -->'],
    ['HTML varlığı', 'Bir&nbsp;iki'],
    ['eğik', 'Bir *iki* üç'],
    ['alt çizgili eğik', 'Bir _iki_ üç'],
    ['alt çizgili kalın', '__Bir__'],
    ['üstü çizili', '~~Bir~~'],
    ['kaçış', 'Bir \\* iki'],
    ['kapanmayan kalın', '**Bir'],
    ['kapanmayan ters tırnak', 'Bir `iki'],
  ])('%s hata verir; hata satırı ve metni söyler', (_name, line) => {
    const error = () => parseHelpText(`# Ad\n\nGiriş.\n\n${line}\n`);
    expect(error).toThrow('satır 5');
    expect(error).toThrow(line.trimEnd());
  });

  it.each([
    ['üçüncü düzey madde', '- Bir\n  - a\n    - x'],
    ['üstü olmayan iç madde', 'Paragraf\n  - a'],
    ['dört boşluk girintili iç madde', '- Bir\n    - a'],
    ['maddenin alt satıra taşması', '- Bir\ndevamı'],
    ['maddenin içinde numaralı liste', '- Bir\n- 1. iki'],
    ['iç maddede bağlantı', '- Bir\n  - [a](b)'],
    ['iç içe tek satırda madde', '- - a'],
  ])('%s hata verir', (_name, text) => {
    expect(() => parseHelpText(text)).toThrow('Kılavuz, satır');
  });
});

describe('docs/KULLANIM.md', () => {
  const lines = guide.split('\n');
  const starting = (prefix: string) => lines.filter((line) => line.startsWith(prefix));

  const section = (title: string) => guide.split(`## ${title}\n`)[1].split('\n## ')[0];

  it('dosyanın tamamı tanınır: başlıksız giriş, sonra her ## için bir bölüm', () => {
    const sections = parseHelpText(guide);
    expect(starting('## ').length).toBeGreaterThan(0);
    expect(sections.map(({ title }) => title)).toEqual([null, ...starting('## ').map((line) => line.slice(3).trim())]);
    expect(sections[0].blocks.every(({ kind }) => kind === 'paragraph')).toBe(true);
    expect(sections.every(({ blocks }) => blocks.length > 0)).toBe(true);
  });

  it('hiçbir madde kaybolmaz: madde ve iç madde sayısı dosyadakiyle aynıdır', () => {
    const blocks = parseHelpText(guide).flatMap((part) => part.blocks);
    const items = blocks.flatMap((block) => (block.kind === 'list' ? block.items : []));
    const entries = blocks.flatMap((block) => (block.kind === 'contents' ? block.entries : []));
    expect(items.length + entries.length).toBe(starting('- ').length);
    expect(items.flatMap(({ children }) => children)).toHaveLength(starting('  - ').length);
  });

  it('eskiyen cümleler kalmaz: arama yalnızca adda değildir, son aramalar telefonda durur', () => {
    expect(guide).not.toMatch(/Yalnızca adlar aranır/i);
    expect(guide).not.toMatch(/arama metni[^.]*unutulur/i);
    expect(guide).not.toContain('Ara ve Defterim satırlarına yalnızca simge eklenir');
    expect(guide).not.toContain('Konum yoksa listeler ada göre sıralanır');
    const notKept = guide.slice(guide.indexOf('## Uygulamanın saklamadıkları'), guide.indexOf('## Sorun olursa'));
    expect(notKept).toContain(`son ${MAX_RECENT_SEARCHES}'i telefonda kalır`);
    expect(notKept).toContain(`“${strings.search.clearRecent}” ile silinir`);
  });

  it('silinen aramaların ve rota duraklarının önceki kopyada bir süre kalabildiğini söyler', () => {
    expect(section('Uygulamanın saklamadıkları')).toMatch(
      /yedek dosyasına girmez\. Temizlediğin aramalar ve Rotam'dan çıkardığın duraklar[^.]*bir sonraki ayar, arama ya da rota değişikliğine kadar[^.]*önceki kopyada kalabilir; bu kopya telefondan çıkmaz, uygulamayı silince silinir\./,
    );
  });

  it('haritayı bugünkü hâliyle anlatır: yaklaşma, düğmelerin adları, saklanmayanlar', () => {
    expect(guide).not.toMatch(/Bir ile dokununca il sayfası açılır/i);
    const { zoomOut, wholeProvince, showAll, selectedLabel, hereLabel, countLabel, unlocated } = strings.mapView;
    const missing = (title: string, names: string[]) => names.filter((name) => !section(title).includes(name));
    expect(missing('Harita görünümü', [zoomOut, wholeProvince, showAll, selectedLabel, hereLabel(3), countLabel(27, 5), unlocated(2)])).toEqual([]);
    expect(section('Harita görünümü')).toContain(`${LIST_SPREAD_KM * 1000} metre`);
    const { openProvinceMap, backToTurkey, neighbors } = strings.map;
    const { list, map } = strings.viewToggle;
    expect(missing('Ekranlar', [openProvinceMap, backToTurkey, toUpperTr(neighbors), `“${list}” ve “${map}”`])).toEqual([]);
    expect(missing('Haritalar ve yol tarifi', [strings.record.openInOtherMap])).toEqual([]);
    expect(section('Uygulamanın saklamadıkları')).toMatch(/“Harita” görünümü, haritadaki yaklaşma[^.]*unutulur/);
  });

  it('Rotam ve Yol üstü: düğmelerin adları, sınırlar; rota yedeğe girmez, güzergâh yaklaşıktır, konum gönderilmez', () => {
    const missing = (title: string, names: string[]) => names.filter((name) => !section(title).includes(`“${name}”`));
    const { itinerary, corridor } = strings;
    const buttons = [itinerary.addStops, itinerary.sort, itinerary.startLabel, ...Object.values(itinerary.starts), itinerary.removeVisited, itinerary.journalLink(6)];
    const choices = [corridor.from, corridor.to, corridor.addProvince, corridor.backToSuggestion, corridor.nearLabel];
    expect(missing('Ekranlar', [...buttons, ...choices])).toEqual([]);
    expect(section('Ekranlar')).toContain(`en çok ${MAX_ROUTE_STOPS} durak`);
    expect(section('Ekranlar')).toContain(`${NEAR_OPTIONS.slice(0, -1).join(', ')} ya da ${NEAR_OPTIONS.at(-1)} km`);
    expect(section('Ekranlar')).toMatch(/Güzergâh yaklaşıktır/);
    expect(missing('Haritalar ve yol tarifi', [itinerary.openInMaps, itinerary.linkPart(1, 1, MAX_STOPS_PER_LINK)])).toEqual([]);
    expect(section('Haritalar ve yol tarifi')).toMatch(/O anda bulunduğun yeri uygulama hiçbir durumda göndermez/);
    expect(section('Yedek alma alışkanlığı')).toMatch(/Rotam yedeğe girmez/);
    expect(section('Uygulamanın saklamadıkları')).toMatch(/Yol üstü seçimlerin uygulama kapanınca unutulur/);
    expect(section('Uygulamanın saklamadıkları')).toMatch(/rotan telefonda kalır[^.]*yedeğe girmez[^.]*silersen gider/);
  });

  it('Pasaport, İstatistik ve yıl özeti: ekrandaki adlar, eşik basamakları; sayının atlasın kendisinden olduğu', () => {
    const { passport, stats, goal, yearSummary, province } = strings;
    const screens = section('Ekranlar');
    // Örnekteki payda atlastaki kale sayısıdır; atlasa kale eklenince kılavuzdaki iki sayı da değiştirilir.
    const castles = Object.values(atlasByPlate).flatMap(({ places }) => places).filter(({ kind }) => kind === 'kale').length;
    const names = [
      ...[passport.changeThreshold, passport.placesPart(3, 5), passport.foodsPart(1, 3), passport.neededLabel, passport.firstVisitLabel],
      ...[stats.undated, stats.share(9, castles), goal.set, goal.reached, goal.names.provinces, goal.names.places, goal.names.foods],
      ...[yearSummary.topRatedLabel, province.stampLeft(2, 1), province.stamped('14.11.2026')],
    ];
    expect(names.filter((name) => !screens.includes(`“${name}”`))).toEqual([]);
    for (const title of [passport.title, stats.title, 'Yıl özeti', 'İlin pasaport sayfası']) {
      expect(screens).toContain(`\n- **${title}**`);
    }
    // Defterim'in başındaki kutular ve bölüm.
    expect(screens).toContain('“BUGÜN GEÇMİŞTE”');
    expect(screens).toContain(`${castles}, atlastaki kale sayısıdır; Türkiye'deki bütün kalelerin sayısı değildir`);
  });

  it('damganın, yılın ve hedefin sayım kuralları açıkça yazar', () => {
    const rules = section('Damga, yıl ve hedef nasıl sayılır');
    const { places, foods } = DEFAULT_STAMP_THRESHOLD;
    const options = (values: readonly number[]) => `${values.slice(0, -1).join(', ')} ya da ${values.at(-1)}`;
    expect(rules).toContain(`${places} yere gidip ${foods} lezzet`);
    expect(rules).toContain(`yer ${options(STAMP_PLACE_OPTIONS)}, lezzet ${options(STAMP_FOOD_OPTIONS)}`);
    expect(rules).toMatch(/Eşiği yükseltince bazı damgalar kalkabilir[^.]*aynı tarihle geri gelir/);
    expect(rules).toMatch(/\*\*Damganın tarihi\*\* gereken sayıya ulaştığın gündür/);
    expect(rules).toMatch(/\*\*Yeni il\*\*, ilk kaydı o yıl olan ildir/);
    expect(rules).toMatch(/\*\*Tarihi bilinmeyen ziyaret\*\* damgaya ve toplamlara sayılır; yıllara ve hedefe sayılmaz/);
  });

  it('tarihsiz ziyaret, kutlama ve hareket: çipin adı, silinen tarihin ne zaman geri gelmediği, kutlamanın çıkmadığı yerler', () => {
    const marking = section('İşaretleme ve not');
    expect(marking).toContain(`“${strings.mark.noDate}”`);
    expect(marking).toContain(`“${strings.mark.unknownDate}”`);
    expect(marking).toMatch(/form kapandıktan sonra silinen tarih geri gelmez/);
    expect(marking).toContain(`“${strings.celebration.title('Gaziantep')}”`);
    expect(marking).toMatch(/eşiği değiştirince[^.]*yedeği geri yükleyince[^.]*çıkmaz/);
    const { motionLabel, motions } = strings.settings.appearance;
    expect(section('Görünüm')).toContain(`**${motionLabel}**: “${motions.normal}” ya da “${motions.reduced}”`);
  });

  it('Geziler, gezi sayfası, gezinin rotası ve Listelerim: ekrandaki adlar ve sınırlar', () => {
    const { trips, lists, tripRoute } = strings;
    const screens = section('Ekranlar');
    const names = [
      ...[trips.title, trips.create, trips.calendar.timeline, trips.edit, trips.form.delete, strings.formSheet.save],
      ...[tripRoute.create, tripRoute.move, lists.title, lists.again, lists.readyLabel],
    ];
    expect(names.filter((name) => !screens.includes(`“${name}”`))).toEqual([]);
    for (const title of [trips.title, 'Gezi sayfası', lists.title]) {
      expect(screens).toContain(`\n- **${title}**`);
    }
    expect(screens).toContain(`En çok ${MAX_TRIPS} gezi`);
    expect(screens).toContain(`En çok ${MAX_LISTS} liste, bir listede en çok ${MAX_LIST_ITEMS} kayıt`);
    expect(screens).toContain('altı kutu');
    expect(section('Kayıt sayfasında ne var')).toContain(`“${lists.addToList}” ya da “${lists.editLists}”`);
    expect(section('Arama')).toMatch(/“Liste”: yalnızca seçtiğin listedeki kayıtları gösterir/);
  });

  it('il sayfasının yüzdesi yer ve lezzetten hesaplanır, mekân ayrıca sayılır', () => {
    expect(section('Ekranlar')).toMatch(/çubuk ilin yüzdesidir: yalnızca gezdiğin yerlerden ve tattığın lezzetlerden hesaplanır, gittiğin mekânlar yalnızca satırda sayılır\./);
  });

  it('ziyaretin geziye nasıl girdiği, nasıl çıkarıldığı, çakışan geziler ve silinen geziden kalanlar açıkça yazar', () => {
    const { mark, trips } = strings;
    const rules = section('Geziler ve listeler');
    expect(rules).toMatch(/geziye kendiliğinden girer\*\*: tarihi hangi gezinin günlerine düşüyorsa o gezidedir/);
    expect([mark.tripLabel, mark.noTrip, trips.undatedTitle, trips.link, trips.unlink].filter((name) => !rules.includes(`“${name}”`))).toEqual([]);
    expect(rules).toContain(mark.tripByDate('').trim());
    expect(rules).toMatch(/bir ziyaret tek geziye girer[^:]*geç başlayan gezi alır; aynı gün başladılarsa erken biten/);
    expect(rules).toMatch(/\*\*Geziyi silince\*\*[^.]*silinir; ziyaretlerin, puanların ve notların durur/);
    expect(rules).toMatch(/Listeyi silince kayıtların ve ziyaretlerin durur/);
  });

  it('Rotam yedeğe girmez, gezinin rotası girer: üç yerde de aynı şey yazar', () => {
    expect(section('Ekranlar')).toMatch(/Rotam tek rotadır ve yedeğe girmez, gezinin rotası[^.]*yedeğe girer/);
    expect(section('Yedek alma alışkanlığı')).toMatch(/\*\*Rotam yedeğe girmez\.\*\*.*\*\*Gezinin rotası yedeğe girer\*\*/);
    const answer = strings.faq.items.find(({ question }) => question === 'Rotam yedeğe giriyor mu?')?.answer;
    expect(answer).toMatch(/^Hayır\..*Bir gezinin rotası ise yedeğe girer/);
  });

  it('kendi yerin: düğmelerin adları, koordinatın yazılışı, neye sayılıp neye sayılmadığı, noktanın ne zaman saklandığı', () => {
    const { ownPlace, lists } = strings;
    const rules = section('Kendi yerin');
    const names = [ownPlace.add, ownPlace.addFromSearch, ...Object.values(ownPlace.types), ownPlace.point.locate, ownPlace.point.remove, ownPlace.edit, ownPlace.delete, lists.ownPlaces];
    expect(names.filter((name) => !rules.includes(`“${name}”`))).toEqual([]);
    expect(rules).toContain(`En çok ${MAX_OWN_PLACES} yer`);
    const example = /“(\d[^”]*)” gibi yazılır/.exec(rules)?.[1] ?? '';
    expect(parseCoordinates(example)).toMatchObject({ ok: true });
    expect(rules).toMatch(/yalnızca formda “Kaydet”e ya da içe alırken “ekle”ye basınca[^.]*defterine yazılır ve yedeğe girer/);
    expect(rules).toMatch(/\*\*Neye sayılır\*\*[^.]*sayaçlarına[^.]*boyanmasına[^.]*yıl özetine, hedefe ve gezilere/);
    expect(rules).toMatch(/\*\*Neye sayılmaz\*\*: damgaya, [^.]*ilerlemesine/);
    expect(section('Damga, yıl ve hedef nasıl sayılır')).toMatch(/kendi eklediğin yerler[^.]*sayılmaz/);
    expect(section('Haritalar ve yol tarifi')).toMatch(/Kendi eklediğin yerde Google'a adı değil, yazdığın ya da dosyadan aldığın koordinat gider/);
  });

  it('dosyadan yer alma: ekrandaki adlar, biçim ve sınırlar, neyin alınmadığı, benzer noktalar, geri alma, yedek ve KML', () => {
    const { exports: exported, importPlaces, ownPlace } = strings;
    const rules = section('Başka uygulamadan yer alma');
    const names = [
      ...[exported.title, importPlaces.section.label, importPlaces.section.choose, ...Object.values(ownPlace.types)],
      ...[importPlaces.add(9), importPlaces.undo(9), importPlaces.showAdded(9), importPlaces.atBorder],
    ];
    expect(names.filter((name) => !rules.includes(`“${name}”`))).toEqual([]);
    expect(rules).toContain(`en çok ${MAX_GPX_BYTES / 1024 / 1024} MB`);
    expect(rules).toContain(`en çok ${groupThousands(MAX_GPX_POINTS)} olabilir`);
    expect(rules).toContain(`en çok ${MAX_OWN_PLACES} yer`);
    expect(rules).toMatch(/yalnızca GPX/);
    expect(rules).toMatch(/Rotalar, izler, notlar, tarihler ve bağlantılar alınmaz/);
    expect(rules).toMatch(/\*\*Benzer noktalar\*\*[^.]*aynı adlı[^.]*200 metre[^.]*seçili gelmez/);
    // Ekrandaki cümleyle aynı: seçilen tür sonradan değişmez.
    expect(importPlaces.typeHint).toMatch(/sonra değiştiremezsin/);
    expect(rules).toMatch(/Seçtiğin tür hepsine uygulanır ve sonra değiştirilemez\./);
    expect(rules).toMatch(/Arada düzenlediğin, işaretlediğin, listeye ya da rotaya koyduğun yer kalır/);
    expect(rules).toMatch(/İkisi de sen yeni bir dosya seçene, yedek geri yükleyene ya da uygulama kapanana kadar durur; geri alınabilecek yer kalmadıysa çıkmaz/);
    expect(rules).toMatch(/defterine yazılır ve yedeğe girer/);
    expect(rules).toMatch(/\*\*KML neden alınmaz\*\*: Google My Maps haritalarını KML ve KMZ olarak verir, GPX vermez\./);
    // Hata metinlerindeki sınırlar da okuyucununkidir.
    expect(importPlaces.errors['too-large']).toContain(`${MAX_GPX_BYTES / 1024 / 1024} MB`);
    expect(importPlaces.errors['too-many-points']).toContain(groupThousands(MAX_GPX_POINTS));
  });

  it('rozetler ekrandaki adlarla yazar; listelerden gelen bilgi yalnızca içeriği tamamlanan illerle sınırlı anlatılmaz', () => {
    const { record, province } = strings;
    const rules = section('Kayıt sayfasında ne var');
    const badges = rules.split('\n').find((line) => line.startsWith('- **Rozetler**')) ?? '';
    const names = [record.badges['ab-tescil'], record.badges.jeopark, record.badges['turizm-koyu'], ...Object.values(province.badges)];
    expect(names.filter((name) => !badges.includes(`“${name}”`))).toEqual([]);
    // Bölümün başı: tescil künyesi, ücret, rozet, geçici kapalılık ve ilin mevsimi her ilde olabilir; ötekiler
    // tamamlanan illerdedir.
    const everywhere = rules.split('.').find((sentence) => sentence.includes('her ilde')) ?? '';
    for (const part of ['Tescil künyesi', 'ücret', 'Müzekart', 'rozetler', `“${record.statuses['gecici-kapali']}”`, '“Ne zaman gidilir”']) {
      expect(everywhere, part).toContain(part);
    }
    const practical = section('Arama').split('\n').find((line) => line.includes('“MEVSİM VE PRATİK BİLGİ”')) ?? '';
    expect(practical).toContain(`“${record.fees.ucretsiz.text}” ve “${record.museumCardAccepted.text}” her ilde çıkabilir`);
  });

  it('kapandı notu, sıralama ve yarışma: ekrandaki adlar, sınırlar ve doğru yanıtın dayanağı', () => {
    const { ranking, quiz } = strings;
    const { closedNote } = strings.record;
    const missing = (title: string, names: string[]) => names.filter((name) => !section(title).includes(`“${name}”`));
    expect(missing('Kapandı notu', [closedNote.mark, closedNote.unmark, closedNote.tag, strings.record.reportIssue])).toEqual([]);
    expect(section('Kapandı notu')).toMatch(/Ziyaretlerin, puanların, sayıların ve damgaların değişmez/);
    expect(
      missing('Sıralama', [
        ...[ranking.create, ranking.open, ranking.question, ranking.equal, ranking.later, ranking.topLabel, ranking.showAll],
        ...[ranking.waiting(3), ranking.resume, ranking.askAgain, ranking.delete, ranking.obstacles.mixed],
      ]),
    ).toEqual([]);
    expect(missing('Yarışma', [...Object.values(quiz.questions), ...Object.values(quiz.scopes), quiz.skip])).toEqual([]);
    expect(section('Yarışma')).toContain(`${QUIZ_LENGTH} soru`);
    expect(section('Yarışma')).toContain(`gittiğin il ${QUIZ_MIN_PROVINCES} olunca`);
    expect(section('Yarışma')).toMatch(/Doğru yanıt, tescilin ve atlasın ilidir/);
    expect(section('Yarışma')).toMatch(/telefonda saklanır, yedeğe girmez/);
    expect(missing('Ekranlar', [strings.ownPlace.add, ranking.sectionLabel, quiz.title, closedNote.tag, strings.ownPlace.tag])).toEqual([]);
  });

  it('paylaşma ve dışa aktarma: ekrandaki adlar; dosyanın yedek olmadığı, neyin nereye girdiği, nasıl açılacağı', () => {
    const { card, exports: exportText, book } = strings;
    const { tableSection, pointsSection } = exportText;
    const rules = section('Paylaşma ve dışa aktarma');
    const names = [
      ...[card.fromMap, card.fromSection, exportText.title, tableSection.share, tableSection.notes, tableSection.companions],
      ...[pointsSection.share, pointsSection.setLabel, pointsSection.own, book.fromSection, book.notes, book.companions, book.narrative, book.print],
    ];
    expect(names.filter((name) => !rules.includes(`“${name}”`))).toEqual([]);
    expect(rules).toMatch(/\*\*Bu dosyalar yedek değildir\*\*: dışa aktardığın dosya geri yüklenmez, defterini geri getirmez\. Uygulama tabloyu, PDF'i ve kartı geri okumaz\./);
    // Harita noktaları içe alınabilir, defter onunla geri gelmez; iki bölüm birbirini adıyla anar.
    expect(rules).toMatch(/dosyasından yalnızca noktalar alınabilir[^.]*kendi yerin olarak eklenir; ziyaret, puan ve not gelmez\. Defterini geri getirebilen, yedek ile uygulamanın telefonda tuttuğu eski kopyalardır/);
    expect(rules).toContain('“Başka uygulamadan yer alma” bölümü');
    expect(section('Başka uygulamadan yer alma')).toMatch(
      new RegExp(`“${pointsSection.share}” ile verdiği dosya da alınır, ama yedeğin yerini tutmaz; ayrıntısı “Paylaşma ve dışa aktarma” bölümünde`),
    );
    expect(rules).toMatch(/\*\*Gönderdiğin dosya geri alınamaz\*\*/);
    expect(rules).toMatch(/en çok altı damgan.*Yer adı, not, puan ve konum yoktur/);
    // Tabloda anahtarsız girenler ve hiç girmeyen.
    expect(rules).toMatch(/Kendi yerlerinin adı ve ilçesi, gezilerinin ve listelerinin adı, lezzette “Nerede” bilgisi hep girer; bunların anahtarı yoktur\. Konum tabloya hiç girmez\./);
    expect(rules).toMatch(/\*\*Excel'de açmak\*\*: tablo bir Excel dosyasıdır \(\.xlsx\)\..*Google E-Tablolar.*süzer ve sıralarsın/);
    expect(rules).not.toMatch(/CSV|noktalı virgül|ayırıcı/);
    expect(rules).toMatch(/\*\*Noktaların bir kısmı tam yeri göstermez\*\*/);
    expect(rules).toMatch(/\*\*Kendi yerlerin\*\* yalnızca “[^”]*” anahtarını açarsan.*kapalı gelir.*evin gibi.*Google Haritalar'dan.*kapalı bırak/);
    expect(rules).toMatch(/\*\*Haritada açmak\*\*.*Organic Maps ya da OsmAnd/);
    expect(rules).toMatch(/“PDF olarak kaydet”i seç.*bulut hizmetidir/);
    // Kitap: iki giriş, anahtarların ilk hâli, tarihi bilinmeyen ziyaret ve hiç girmeyenler.
    expect(rules).toMatch(/\*\*Gezi kitabı\*\* \(yıl özetinin ve gezi sayfasının sonunda, “Kitabını hazırla”\)/);
    expect(rules).toMatch(/“Notlarım” açık, “Kiminle” ve “Atlasın anlatımı” kapalı gelir\. “Notlarım” gezinin notunu da kapsar[^.]*\. Kapattığın bilgi kitaba hiç girmez/);
    expect(rules).toMatch(/Kitapta karşılığı olmayan anahtar çıkmaz: [^.]*yalnızca kendi yerlerin varsa “Atlasın anlatımı”\./);
    expect(rules).toMatch(/Tarihi bilinmeyen ziyaret yılın kitabına girmez, sayısı kapakta yazar; gezisinin kitabında en sondadır/);
    expect(rules).toMatch(/konumu ve formuna yazdığın not girmez\. Lezzetteki “Nerede” bilgisi de girmez/);
    expect(guide).not.toMatch(/tek sayfa|PDF olarak yazdır/);
    expect(rules).toMatch(/\*\*Hiçbirine girmeyenler\*\*: kendi yerlerinin formuna yazdığın notlar, o anda bulunduğun yer/);
    const { items } = strings.faq;
    expect(items.find(({ question }) => question === 'Tabloyu geri yükleyebilir miyim?')?.answer).toMatch(
      /^Hayır\..*yedek değildir; uygulama tabloyu ve PDF'i geri okumaz\..*yalnızca noktalar alınabilir[^.]*ziyaret, puan ve not gelmez\..*“Yedek al”/,
    );
    // Ekranlardaki girişler.
    const screens = section('Ekranlar');
    expect([card.fromMap, strings.share.sectionLabel, strings.settings.exportLabel].filter((name) => !screens.includes(`“${name}”`))).toEqual([]);
    expect(section('Uygulamanın saklamadıkları')).toMatch(/Paylaştığın dosyanın bir kopyası[^.]*geçici klasöründe kalır; bir günden eski kopyalar sonraki paylaşmada ya da yedek almada silinir/);
  });

  it('sık sorulanlar koşulları yazar: eski kopyadan geri getirme, karttaki il adları, ziyareti geziden ayırma', () => {
    const { faq, copies, mark, settings } = strings;
    const answer = (asked: string) => faq.items.find(({ question }) => question === asked)?.answer ?? '';
    const restore = answer('Tabloyu geri yükleyebilir miyim?');
    expect(restore).toContain(`“${settings.backup}” ile aldığın dosyadan ya da “${copies.title}” ekranındaki okunabilen bir kopyadan`);
    expect(restore).toMatch(/uygulamayı kaldırınca gider; yedeğin yerini tutmaz\./);
    expect(answer('Paylaştığım kartta ne görünüyor?')).toMatch(/gezi kartında gezinin adı da yazar\. Gezide en çok altı il varsa haritada sığan il adları/);
    const trip = answer('Ziyaretim neden yanlış gezide?');
    expect(trip).toContain(`“${mark.tripLabel}” alanından`);
    expect(trip).toContain(`tarihi bir geziye düşüyorsa “${mark.noTrip}” onu geziden çıkarır`);
    expect(trip).toContain(`tarihi hiçbir geziye düşmüyorsa “${mark.tripByDate(undefined)}” seçeneğiyle`);
  });

  it('Ayarlar’ın bölümleri ekrandaki sırayla yazar', () => {
    const { settings } = strings;
    const labels = [settings.backupLabel, settings.exportLabel, settings.appearance.label, settings.homeScreen.label, settings.help.label, settings.sourcesLabel, settings.whatsNewLink, settings.versionLabel];
    expect(section('Ekranlar')).toContain(`Ayarlar'da sırayla ${labels.slice(0, -1).map((label) => `“${label}”`).join(', ')} ve “${labels.at(-1)}” durur`);
  });

  it('widget: ekleme, iki boy, ne zaman yenilendiği, 60 gün, ana ekranı gören herkes, kaldırma; ekrandaki adlarla', () => {
    const { homeScreen, appearance } = strings.settings;
    const widget = section("Ana ekran widget'ı");
    expect([homeScreen.label, homeScreen.add, strings.discover.dailyLabel].filter((name) => !widget.includes(`“${name}”`))).toEqual([]);
    for (const title of ['Ekleme', 'İki boy', 'Ne zaman yenilenir', '60 gün', 'Kaldırma']) {
      expect(widget).toContain(`- **${title}**: `);
    }
    expect(widget).toMatch(/elle ekleme tarifi yazar; adımlar telefondan telefona biraz değişebilir/);
    expect(widget).toMatch(/uygulamayı açınca ve defterin değişince hemen\. .*yaklaşık üç saatte bir/);
    expect(widget).toMatch(/uygulamayı son açtığın günden başlayarak 60 günün kaydı/);
    expect(widget).toMatch(/\*\*Ana ekranını gören herkes\*\* gittiğin illeri ve günün kaydını görebilir\./);
    expect(widget).toMatch(/Ziyaret tarihi, puan, not, kiminle gittiğin ve konum widget'a hiç girmez/);
    expect(widget).toMatch(/kaldır; defterin değişmez\. [^.]*sonraki açılışında silinir/);
    expect([appearance.themeLabel, appearance.textSizeLabel, appearance.contrastLabel].filter((name) => !widget.includes(name))).toEqual([]);
    // Saklama satırı.
    expect(section('Uygulamanın saklamadıkları')).toMatch(/Ana ekranda widget varken[^.]*uygulamanın kendi klasöründe ayrıca durur[^.]*\. Yedeğe girmez, widget'ı kaldırdıktan sonraki açılışta silinir\./);
  });

  it('kurulum: sürüm sayfasının yeri; telefon engellerse uygulama silinmez, önce yedek alınır; Android kuralı tarihiyle', () => {
    const install = section('Kurma ve güncelleme');
    expect(install).toMatch(new RegExp(`“${strings.settings.newVersion.link}” [^.]*tarayıcıda açar\\. Sayfadaki numara [^.]*büyükse`));
    expect(install).toMatch(/yeni sürüm çıktığını bilmez, haber vermez/);
    expect(install).toMatch(/engellerse\*\* uygulamayı silme, kayıtların da silinir\. İlk iş yedek al;/);
    expect(install).toMatch(/30 Eylül 2026'da Brezilya, Endonezya, Singapur ve Tayland'da, kurala katılan uygulama mağazalarından[^.]*elle indirip kurmak o aşamada kapsam dışı\./);
    expect(install).toMatch(/2027'de bütün dünyaya[^.]*ayını söylemiyor\. Türkiye için gün açıklanmadı\./);
    expect(install).toMatch(/kayıtsız uygulama yalnızca [^.]*“gelişmiş akış” açıkken ya da bilgisayardan geliştirici aracıyla \(ADB\) kurulup güncellenebilir\. Bu yollar denenmedi, adımları burada yazmıyor\./);
    expect(install).not.toMatch(/Ocak 2027|Mart 2027|yedi mağaza/);
    expect(install).toContain('28.12.2026');
    const answer = strings.faq.items.find(({ question }) => question === 'Telefonum güncellemeyi engellerse ne yapayım?')?.answer;
    expect(answer).toMatch(/^Uygulamayı silme, .*Önce Ayarlar'dan yedek al.*Türkiye için gün açıklanmadı\. .*“Kurma ve güncelleme”/);
    // Telefon ayarı ya da Google hesabı için yönlendirme yoktur.
    for (const text of [install, answer]) {
      expect(text).not.toMatch(/Geliştirici seçenekleri|Google hesabı|Play Protect/i);
    }
  });

  it('Android’in paylaşma menüsü her yerde aynı adla anılır', () => {
    expect(section('Yedek alma alışkanlığı')).toContain("Android'in paylaşma menüsü açılır");
    for (const text of [guide, stringsSource]) {
      expect(text).not.toMatch(/payla(?:şım|şma) sayfası/i);
    }
  });

  it('yedek bölümü hangi sürümün hangi yedeği açtığını, yedeğe girenleri anlatır; eski biçim cümlesi kalmaz', () => {
    const backup = section('Yedek alma alışkanlığı');
    expect(backup).toMatch(/1\.15\.0'dan bu yana defterin biçimi değişmedi; o sürümden beri aldığın yedekleri bugünkü sürüm açar\./);
    expect(backup).toMatch(/1\.15\.0'da ve sonrasında aldığın yedeği 1\.14\.0 de açar[^.]*göstermez ama silmez/);
    expect(backup).toMatch(/1\.14\.0, 5 MB'tan büyük ya da ileri tarihli kayıt taşıyan bir yedeği kabul etmez\./);
    expect(backup).toContain("1.13.0 ve öncesi, 1.14.0'da ve sonrasında aldığın yedeği açamaz");
    expect(backup).toMatch(/Kendi yerlerin, sıralamaların ve kapandı notların da yedeğe girer\*\*[^.]*koordinatı da dosyadadır/);
    expect(backup).toMatch(/Gezilerin ve listelerin yedeğe girer\*\*, geri yükleme onları da değiştirir/);
    expect(backup).toMatch(/Hedeflerin ve damga eşiğin yedeğe girer/);
    expect(backup).toMatch(/geri yükleme onları da değiştirir/);
    expect(backup).not.toMatch(/1\.14\.0 ile defterin biçimi|1\.13\.0'da aldığın yedeği/);
  });

  it('“Eski kopyalar” maddesi: üç tür, bağlantının ve düğmelerin adları, silinmediği ve yedeğin yerini tutmadığı', () => {
    const { copies, settings } = strings;
    const item = section('Yedek alma alışkanlığı').split('\n').find((line) => line.startsWith('- **Eski kopyalar**')) ?? '';
    const names = [...Object.values(copies.kinds), copies.link(2), copies.share, copies.delete, settings.restore];
    expect(names.filter((name) => !item.includes(`“${name}”`))).toEqual([]);
    expect(item).toMatch(/kendiliğinden silmez, ama uygulamayı kaldırırsan giderler; yedeğin yerini tutmazlar/);
    expect(item).toMatch(/kopya yazılamazsa geri yükleme yapılmaz/);
  });

  it('düğmesi ya da bölümü koşula bağlı olanların koşulu yazar', () => {
    expect(section('Kayıt sayfasında ne var')).toMatch(/“Başka harita uygulamasında aç” yalnızca kaydın kesin konumu biliniyorsa çıkar/);
    expect(section('Kayıt sayfasında ne var')).toContain('“Nerede yenir” ve “Ne yenir” yalnızca atlasta birbirine bağlı lezzet ve mekân varsa görünür');
    expect(section('Ekranlar')).toMatch(/Kaydı olan gezinin[^.]*noktalar için en az bir yer ya da mekân gerekir/);
    expect(section('Yakınımda ve konum izni')).toMatch(/elde bir konum yokken[^.]*“Konum ayarlarını aç” çıkar/);
    expect(section('Sorun olursa')).toMatch(/Yakınımda'da bu düğmeler yalnızca elde bir konum yokken görünür/);
  });

  it('kapalı izin ve kapalı konum için ayar düğmeleri ekrandaki adlarla yazar', () => {
    const { openAppSettings, openLocationSettings } = strings.nearby;
    for (const title of ['Yakınımda ve konum izni', 'Kendi yerin', 'Sorun olursa']) {
      expect([openAppSettings, openLocationSettings].filter((name) => !section(title).includes(`“${name}”`)), title).toEqual([]);
    }
  });

  it('sürümün derleme tarihi ve yaş satırı anlatılır', () => {
    expect(section('Kurma ve güncelleme')).toContain(`derleme tarihi yazar; sürüm ${STALE_AFTER_DAYS} günü doldurunca`);
  });

  it('“GÜNÜN KAYDI” konum yokken üstte, konum gelince sonuçların altındadır', () => {
    expect(section('Ekranlar')).toContain(`“${strings.discover.dailyLabel}” 81 ilden`);
    expect(section('Ekranlar')).toMatch(/konum yokken ekranın başında, konum gelince sonuçların altında durur/);
  });

  it('bütün illerde içerik olduğu için “içeriği tamamlanan iller” sınırı kılavuzda kalmaz', () => {
    expect(Object.values(atlasByPlate)).toHaveLength(81);
    expect(guide).not.toMatch(/içeriği (?:tamamlanan|hazır|olmayan)|tamamlandıkça|şimdilik/i);
  });

  it('Arama bölümü sonuç gruplarını, sıralamaları ve sayıları ekrandaki adlarıyla yazar', () => {
    const search = guide.slice(guide.indexOf('## Arama'), guide.indexOf('## Görünüm'));
    const { byRelevance, byName, byDistance, byProvince, byPriority } = strings.sortOptions;
    const names = [
      ...Object.values(strings.search.tierLists).map(toUpperTr),
      ...[byRelevance, byName, byDistance, byProvince, byPriority],
      toUpperTr(strings.search.practicalLabel),
      strings.search.showMore(ROW_STEP),
      strings.search.clearRecent,
    ];
    expect(names.filter((name) => !search.includes(`“${name}”`))).toEqual([]);
    expect(search).toContain(`en az ${MIN_TEXT_WORD_LENGTH} harfli`);
    expect(search).toContain(`en çok ${MAX_RECENT_SEARCHES} tane`);
  });
});
