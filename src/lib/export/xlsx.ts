// Tek sayfalı Excel çalışma kitabı (.xlsx) yazıcısı (saf). CSV'nin aksine kodlama, sütunlar ve hücre türleri dosyada
// yazılıdır, açan uygulama tahmin etmez. Parçaların ve öğelerin sırası ECMA-376'nındır. Dosyaya kimin, neyle ve ne zaman
// yazdığı girmez.
import { dayNumber } from '../journal/dates';
import { formatDateTr } from '../turkish';
import { XML_DECLARATION, escapeXml, openTag, type Attributes } from './xml';
import { zipFiles } from './zip';

// Sütunun değerleri: metin, satır kaydıran uzun metin, "YYYY-AA-GG" tarih ya da sayı.
export type ColumnKind = 'text' | 'longText' | 'date' | 'number';

export interface SheetColumn {
  readonly title: string;
  // Yaklaşık harf sayısı.
  readonly width: number;
  readonly kind: ColumnKind;
}

export interface Sheet {
  // Excel'in kuralı: en çok 31 harf, []:*?/\ yok.
  readonly name: string;
  // En çok 26.
  readonly columns: readonly SheetColumn[];
  // Her satırda sütun sayısı kadar değer; boş değerin hücresi yazılmaz.
  readonly rows: readonly (readonly string[])[];
}

// Ad alanları ve bağ türleri dosyaya yazılan adlardır, istek yapılmaz. İnternetsizlik denetimi bunları yalnızca tek başına
// bir dizgiyken geçirir; bu yüzden her biri bütün yazılır ve etiketle aynı şablona girmez.
const SPREADSHEET = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const CONTENT_TYPES = 'http://schemas.openxmlformats.org/package/2006/content-types';
const PACKAGE_RELATIONS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const DOCUMENT_RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const WORKBOOK_RELATION = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';
const WORKSHEET_RELATION = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet';
const STYLES_RELATION = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles';
const STRINGS_RELATION = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings';

const element = (name: string, attributes: Attributes, ...children: readonly string[]): string =>
  `${openTag(name, attributes)}${children.join('')}</${name}>`;

const contentTypes = (): string => {
  const kind = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const part = (name: string, type: string) => element('Override', { PartName: `/xl/${name}.xml`, ContentType: `${kind}.${type}+xml` });
  return element(
    'Types',
    { xmlns: CONTENT_TYPES },
    element('Default', { Extension: 'rels', ContentType: 'application/vnd.openxmlformats-package.relationships+xml' }),
    element('Default', { Extension: 'xml', ContentType: 'application/xml' }),
    part('workbook', 'sheet.main'),
    part('worksheets/sheet1', 'worksheet'),
    part('styles', 'styles'),
    part('sharedStrings', 'sharedStrings'),
  );
};

const relations = (...targets: readonly (readonly [type: string, target: string])[]): string =>
  element(
    'Relationships',
    { xmlns: PACKAGE_RELATIONS },
    ...targets.map(([Type, Target], index) => element('Relationship', { Id: `rId${index + 1}`, Type, Target })),
  );

// Hücre biçiminin cellXfs'teki sırası.
const STYLE = { text: 0, number: 0, header: 1, date: 2, longText: 3 } as const;

// Tarih, bölge ayarı ne olursa olsun gg.aa.yyyy görünür. İlk iki dolgu Excel'in kendisinindir, kullanılmasa da yazılır.
const styles = (): string => {
  const font = (bold: string) => `<font>${bold}<sz val="11"/><name val="Calibri"/><family val="2"/></font>`;
  return element(
    'styleSheet',
    { xmlns: SPREADSHEET },
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy"/></numFmts>',
    `<fonts count="2">${font('')}${font('<b/>')}</fonts>`,
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>',
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>',
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
    '<cellXfs count="4">',
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1"/></xf>',
    '</cellXfs>',
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
  );
};

// Excel'in bir hücreye sığdırdığı metin. Defterin metinleri çok daha kısadır; yalnızca atlastan düşmüş kaydın kimliğinin
// uzunluğu sınırsızdır. Sınırı aşan tek hücre, Excel'in bütün dosyayı bozuk saymasına yeter.
export const MAX_CELL_LENGTH = 32_767;

// Hücre metninin XML'i. Excel "_x0041_" yazımını harfe çevirir; kendi alt çizgisi kaçışlı yazılan metin olduğu gibi kalır.
const cellText = (value: string): string =>
  escapeXml(
    value
      .replace(/\r\n?/g, '\n')
      .slice(0, MAX_CELL_LENGTH)
      .replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_'),
  );

// Ortak metinler: her metin bir kez saklanır, hücre sırasını yazar.
function createStrings() {
  const indexes = new Map<string, number>();
  let references = 0;
  return {
    add(text: string): number {
      const index = indexes.get(text) ?? indexes.size;
      indexes.set(text, index);
      references += 1;
      return index;
    },
    xml(): string {
      // Baştaki ve sondaki boşluk ile satır sonu ancak istenirse korunur.
      const items = Array.from(indexes.keys(), (text) => `<si><t${/^\s|\s$|\n/.test(text) ? ' xml:space="preserve"' : ''}>${text}</t></si>`);
      return element('sst', { xmlns: SPREADSHEET, count: String(references), uniqueCount: String(indexes.size) }, items.join(''));
    },
  };
}

// Excel'in gün sayısı: 1 Mart 1900 61'dir. Öncesi yazılmaz: Excel olmayan 29 Şubat 1900'ü sayar, gün bir kayardı.
const FIRST_DATE = '1900-03-01';
const dateSerial = (date: string): number => dayNumber(date) + 25_569;

const columnName = (index: number): string => String.fromCharCode(65 + index);

// text: metnin ortak metinlerdeki sırasını verir.
function sheetXml({ columns, rows }: Sheet, range: string, text: (value: string) => number): string {
  const textCell = (ref: string, style: number, value: string): string => {
    const xml = cellText(value);
    return xml === '' ? '' : `<c r="${ref}" s="${style}" t="s"><v>${text(xml)}</v></c>`;
  };
  const cell = (kind: ColumnKind, ref: string, value: string): string => {
    if (value === '') {
      return '';
    }
    if (kind === 'number') {
      return `<c r="${ref}"><v>${value}</v></c>`;
    }
    if (kind === 'date') {
      return value < FIRST_DATE ? textCell(ref, STYLE.text, formatDateTr(value)) : `<c r="${ref}" s="${STYLE.date}"><v>${dateSerial(value)}</v></c>`;
    }
    return textCell(ref, STYLE[kind], value);
  };
  const row = (number: number, cells: readonly string[]): string => `<row r="${number}">${cells.join('')}</row>`;
  return element(
    'worksheet',
    { xmlns: SPREADSHEET },
    element('dimension', { ref: range }),
    '<sheetViews><sheetView tabSelected="1" workbookViewId="0">',
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>',
    '</sheetView></sheetViews>',
    '<sheetFormatPr defaultRowHeight="15"/>',
    '<cols>',
    ...columns.map(({ width }, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`),
    '</cols>',
    '<sheetData>',
    row(1, columns.map(({ title }, index) => textCell(`${columnName(index)}1`, STYLE.header, title))),
    // Uzun dizi tek çağrının bağımsız değişkeni olamaz.
    rows.map((values, index) => row(index + 2, columns.map(({ kind }, column) => cell(kind, `${columnName(column)}${index + 2}`, values[column])))).join(''),
    '</sheetData>',
    element('autoFilter', { ref: range }),
  );
}

// Süzgecin alanı Excel'in kendi yazdığı gibi gizli adla da yazılır.
function workbookXml(name: string, lastColumn: string, lastRow: number): string {
  return element(
    'workbook',
    { xmlns: SPREADSHEET, 'xmlns:r': DOCUMENT_RELATIONS },
    '<bookViews><workbookView/></bookViews>',
    `<sheets>${element('sheet', { name, sheetId: '1', 'r:id': 'rId1' })}</sheets>`,
    '<definedNames>',
    element(
      'definedName',
      { name: '_xlnm._FilterDatabase', localSheetId: '0', hidden: '1' },
      escapeXml(`'${name.replaceAll("'", "''")}'!$A$1:$${lastColumn}$${lastRow}`),
    ),
    '</definedNames>',
  );
}

// Dosyanın baytları. İlk satır başlıktır: kalın, dondurulmuş ve süzgeçli.
export function workbookBytes(sheet: Sheet): Uint8Array<ArrayBuffer> {
  const lastColumn = columnName(sheet.columns.length - 1);
  const lastRow = sheet.rows.length + 1;
  const strings = createStrings();
  const page = sheetXml(sheet, `A1:${lastColumn}${lastRow}`, strings.add);
  const parts: [name: string, xml: string][] = [
    ['[Content_Types].xml', contentTypes()],
    ['_rels/.rels', relations([WORKBOOK_RELATION, 'xl/workbook.xml'])],
    ['xl/workbook.xml', workbookXml(sheet.name, lastColumn, lastRow)],
    [
      'xl/_rels/workbook.xml.rels',
      relations([WORKSHEET_RELATION, 'worksheets/sheet1.xml'], [STYLES_RELATION, 'styles.xml'], [STRINGS_RELATION, 'sharedStrings.xml']),
    ],
    ['xl/worksheets/sheet1.xml', page],
    ['xl/styles.xml', styles()],
    ['xl/sharedStrings.xml', strings.xml()],
  ];
  const encoder = new TextEncoder();
  return zipFiles(parts.map(([name, xml]) => ({ name, bytes: encoder.encode(`${XML_DECLARATION}\n${xml}`) })));
}
