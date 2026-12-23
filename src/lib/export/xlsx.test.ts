// Excel dosyası: parçaları, öğelerin sırası, hücre türleri, metnin kaçışı ve görünüşü. Dosya bağımsız okuyucuyla açılır.
import { describe, expect, it } from 'vitest';
import { readWorkbook, readZip, type ReadCell } from './xlsx.testHelper';
import { MAX_CELL_LENGTH, workbookBytes, type Sheet, type SheetColumn } from './xlsx';
import { childText, childrenNamed, type XmlElement } from './xml.testHelper';

const COLUMNS: SheetColumn[] = [
  { title: 'Ad', width: 30, kind: 'text' },
  { title: 'Tarih', width: 12, kind: 'date' },
  { title: 'Puan', width: 8, kind: 'number' },
  { title: 'Not', width: 60, kind: 'longText' },
];
const sheet = (rows: Sheet['rows'], part: Partial<Sheet> = {}): Sheet => ({ name: 'Defterim', columns: COLUMNS, rows, ...part });
const ROWS = [
  ['Şırnak', '2026-07-12', '5', 'İlk satır\nikinci satır'],
  ['Iğdır', '', '', ''],
  ['Şırnak', '1899-05-04', '4', 'Şırnak'],
];
const show = (cell: ReadCell | undefined) => (cell ? `${cell.kind}:${cell.value}` : undefined);
const cellsOf = (rows: Sheet['rows']) => readWorkbook(workbookBytes(sheet(rows))).rows.map((row) => row.map(show));
// Tek metin hücresinin geri okunan değeri.
const textBack = (text: string) => readWorkbook(workbookBytes(sheet([[text, '', '', '']]))).rows[1][0]?.value;

// ECMA-376'daki sıralar (yalnızca yazılanlar değil, komşuları da).
const ORDER: Readonly<Record<string, readonly string[]>> = {
  worksheet: ['sheetPr', 'dimension', 'sheetViews', 'sheetFormatPr', 'cols', 'sheetData', 'sheetProtection', 'autoFilter', 'mergeCells', 'pageMargins', 'pageSetup'],
  sheetView: ['pane', 'selection'],
  workbook: ['fileVersion', 'workbookPr', 'bookViews', 'sheets', 'externalReferences', 'definedNames', 'calcPr'],
  styleSheet: ['numFmts', 'fonts', 'fills', 'borders', 'cellStyleXfs', 'cellXfs', 'cellStyles', 'dxfs', 'tableStyles'],
  font: ['b', 'i', 'sz', 'color', 'name', 'family', 'scheme'],
  border: ['left', 'right', 'top', 'bottom', 'diagonal'],
};
function expectOrder(element: XmlElement) {
  const order = ORDER[element.name];
  if (order) {
    const places = element.children.map(({ name }) => order.indexOf(name));
    expect(places, element.name).not.toContain(-1);
    expect(places, element.name).toEqual([...new Set(places)].sort((a, b) => a - b));
  }
  element.children.forEach(expectOrder);
}

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const DOCUMENT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

describe('dosyanın parçaları', () => {
  const bytes = workbookBytes(sheet(ROWS));
  const { parts, raw, sheetName } = readWorkbook(bytes);

  it('yalnızca bu yedi parça vardır: yazan uygulamanın, kişinin ve anın bilgisini taşıyan parça yoktur', () => {
    expect(readZip(bytes).map(({ name }) => name)).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/worksheets/sheet1.xml',
      'xl/styles.xml',
      'xl/sharedStrings.xml',
    ]);
    expect(raw).not.toMatch(/docProps|creator|Application|Türkiye Atlası/);
  });

  it('her parçanın türü yazılıdır; bağlar var olan parçaları gösterir', () => {
    const types = parts.get('[Content_Types].xml')!;
    const defaults = childrenNamed(types, 'Default').map(({ attributes }) => attributes.Extension);
    const overrides = new Map(childrenNamed(types, 'Override').map(({ attributes }) => [attributes.PartName.slice(1), attributes.ContentType]));
    expect(defaults).toEqual(['rels', 'xml']);
    const kind = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    expect(Object.fromEntries(overrides)).toEqual({
      'xl/workbook.xml': `${kind}sheet.main+xml`,
      'xl/worksheets/sheet1.xml': `${kind}worksheet+xml`,
      'xl/styles.xml': `${kind}styles+xml`,
      'xl/sharedStrings.xml': `${kind}sharedStrings+xml`,
    });
    const relations = (name: string) => parts.get(name)!.children.map(({ attributes }) => [attributes.Id, attributes.Type.replace(`${DOCUMENT}/`, ''), attributes.Target]);
    expect(relations('_rels/.rels')).toEqual([['rId1', 'officeDocument', 'xl/workbook.xml']]);
    expect(relations('xl/_rels/workbook.xml.rels')).toEqual([
      ['rId1', 'worksheet', 'worksheets/sheet1.xml'],
      ['rId2', 'styles', 'styles.xml'],
      ['rId3', 'sharedStrings', 'sharedStrings.xml'],
    ]);
  });

  it('ad alanları doğrudur; öğeler şemanın sırasındadır', () => {
    for (const name of ['xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/styles.xml', 'xl/sharedStrings.xml']) {
      expect(parts.get(name)!.attributes.xmlns, name).toBe(MAIN);
      expectOrder(parts.get(name)!);
    }
    expect(parts.get('[Content_Types].xml')!.attributes.xmlns).toBe('http://schemas.openxmlformats.org/package/2006/content-types');
    for (const name of ['_rels/.rels', 'xl/_rels/workbook.xml.rels']) {
      expect(parts.get(name)!.attributes.xmlns, name).toBe('http://schemas.openxmlformats.org/package/2006/relationships');
    }
    expect(parts.get('xl/workbook.xml')!.attributes['xmlns:r']).toBe(DOCUMENT);
    expect(sheetName).toBe('Defterim');
  });

  it('aynı girdi aynı baytları verir; girdi değişmez', () => {
    const before = JSON.stringify(ROWS);
    expect(workbookBytes(sheet(structuredClone(ROWS)))).toEqual(bytes);
    expect(JSON.stringify(ROWS)).toBe(before);
  });
});

describe('hücreler', () => {
  it('metin, tarih ve sayı kendi türündedir; boş değerin hücresi yazılmaz; yinelenen metin bir kez saklanır', () => {
    expect(cellsOf(ROWS)).toEqual([
      ['text:Ad', 'text:Tarih', 'text:Puan', 'text:Not'],
      ['text:Şırnak', 'date:2026-07-12', 'number:5', 'text:İlk satır\nikinci satır'],
      ['text:Iğdır', undefined, undefined, undefined],
      ['text:Şırnak', 'text:04.05.1899', 'number:4', 'text:Şırnak'],
    ]);
    const { parts } = readWorkbook(workbookBytes(sheet(ROWS)));
    expect(parts.get('xl/sharedStrings.xml')!.attributes).toMatchObject({ count: '10', uniqueCount: '8' });
  });

  it('tarih Excel’in gün sayısıdır; 01.03.1900’den önceki tarih metindir', () => {
    const serialOf = (date: string) => {
      const { parts } = readWorkbook(workbookBytes(sheet([['', date, '', '']])));
      const [data] = childrenNamed(parts.get('xl/worksheets/sheet1.xml')!, 'sheetData');
      const [cell] = data.children[1].children;
      return cell.attributes.t === undefined ? childText(cell, 'v') : undefined;
    };
    // Bilinen değerler: Excel'de 1 Mart 1900 61, 1 Ocak 1970 25569, 1 Ocak 2000 36526'dır.
    expect(['1900-03-01', '1970-01-01', '2000-01-01', '2024-02-29', '2026-07-12', '9999-12-31'].map(serialOf)).toEqual(['61', '25569', '36526', '45351', '46215', '2958465']);
    expect(['1900-02-28', '1900-01-01', '0001-01-01'].map(serialOf)).toEqual([undefined, undefined, undefined]);
    expect(cellsOf([['', '1900-02-28', '', ''], ['', '0001-01-01', '', '']]).slice(1).map((row) => row[1])).toEqual(['text:28.02.1900', 'text:01.01.0001']);
  });

  it('formüle benzeyen metin olduğu gibi metindir; dosyada formül öğesi yoktur', () => {
    for (const text of ['=1+1', '+90', '-', '@biri', '\tsekme', '=HYPERLINK("http://x";"y")', '12', '12.07.2026', 'TRUE']) {
      const { rows, raw } = readWorkbook(workbookBytes(sheet([[text, '', '', text]])));
      expect([rows[1][0], rows[1][3]].map(show)).toEqual([`text:${text}`, `text:${text}`]);
      expect(raw).not.toMatch(/<f[ >]/);
    }
  });

  it('Türkçe harf, emoji, tırnak, işaret, boşluk ve satır sonu aynen geçer', () => {
    for (const text of ['ığüşöç İĞÜŞÖÇ âîû 🏔️👨‍👩‍👧 “kıvrık” — son ', '<b>&amp;"\'</b>', '  baştaki', '\n', 'a\n\nb', ']]>', ' ']) {
      expect(textBack(text), JSON.stringify(text)).toBe(text);
    }
  });

  it('satır başı satır sonuna çevrilir; XML’de yeri olmayan karakterler atılır, geriye bir şey kalmazsa hücre yazılmaz', () => {
    expect(textBack('a\r\nb\rc\n')).toBe('a\nb\nc\n');
    expect(textBack('a\u0000\u0008\u000b\u001fb\ufffe\uffff\ud83cc')).toBe('abc');
    expect(cellsOf([['\u0001', '', '', '\ud83c']])[1]).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('Excel’in kaçış yazımına benzeyen metin harfe dönmez', () => {
    for (const text of ['_x0041_', 'a_x000D_b', '_x005F_x0041_', '__x0041_x0041_', '_x41_']) {
      expect(textBack(text), text).toBe(text);
    }
  });

  it('hücre Excel’in sınırını aşmaz', () => {
    expect(MAX_CELL_LENGTH).toBe(32_767);
    expect(textBack('ş'.repeat(MAX_CELL_LENGTH))).toHaveLength(MAX_CELL_LENGTH);
    // Kesik yeri çift birimli harfin ortasına düşerse harf bütünüyle gider.
    expect(textBack(`${'a'.repeat(MAX_CELL_LENGTH - 1)}🏔️`)).toBe('a'.repeat(MAX_CELL_LENGTH - 1));
  });
});

describe('görünüş', () => {
  it('başlık kalın, yalnızca uzun metin satır kaydırır, genişlikler sütunlarındır', () => {
    const { rows, widths } = readWorkbook(workbookBytes(sheet(ROWS)));
    expect(rows[0].map((cell) => [cell?.bold, cell?.wrap])).toEqual(COLUMNS.map(() => [true, false]));
    expect(rows.slice(1).flat().some((cell) => cell?.bold)).toBe(false);
    expect(rows[1].map((cell) => cell?.wrap)).toEqual([false, false, false, true]);
    expect(widths).toEqual([30, 12, 8, 60]);
  });

  it('başlık satırı dondurulmuştur; süzgeç bütün satırları kapsar', () => {
    for (const [rows, range] of [[ROWS, 'A1:D4'], [[], 'A1:D1']] as const) {
      const { parts } = readWorkbook(workbookBytes(sheet(rows, { name: "Ali'nin defteri" })));
      const page = parts.get('xl/worksheets/sheet1.xml')!;
      const [view] = childrenNamed(childrenNamed(page, 'sheetViews')[0], 'sheetView');
      expect(childrenNamed(view, 'pane')[0].attributes).toEqual({ ySplit: '1', topLeftCell: 'A2', activePane: 'bottomLeft', state: 'frozen' });
      expect(childrenNamed(page, 'autoFilter')[0].attributes).toEqual({ ref: range });
      expect(childrenNamed(page, 'dimension')[0].attributes).toEqual({ ref: range });
      // Excel süzgecin alanını gizli adla da yazar; sayfa adındaki kesme işareti ikilenir.
      const [name] = childrenNamed(childrenNamed(parts.get('xl/workbook.xml')!, 'definedNames')[0], 'definedName');
      expect(name).toMatchObject({
        attributes: { name: '_xlnm._FilterDatabase', localSheetId: '0', hidden: '1' },
        text: `'Ali''nin defteri'!${range.replace(/([A-Z])(\d+)/g, '$$$1$$$2')}`,
      });
    }
  });
});
