// Ada göre arama listesinin (data-raw/osm/<plaka>-aranan.txt) saf ayrıştırıcısı.
// Her satır bir düzenli ifade parçasıdır; boş satırlar ve # ile başlayanlar yok sayılır.

// Overpass sorgusunu bozabilecek ya da çok baytlı harflerde sorun çıkaran karakterler.
// Köşeli parantez bilerek yasak: Türkçe harfler (ş|s) biçiminde yazılır.
const FORBIDDEN = [
  ['"', 'çift tırnak'],
  ['\\', 'ters eğik çizgi'],
  ['[', 'köşeli parantez'],
  [']', 'köşeli parantez'],
];

/**
 * Metni satırlara böler ve geçerli parçaları döndürür.
 * Geçersiz bir parça varsa satır numarasını anan bir Error fırlatır.
 * @param {string} text
 * @returns {string[]}
 */
export function parseNameFragments(text) {
  const fragments = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    // Bölmeden sonra kalan tek başına satır başı da yeni satır sayılır.
    if (/[\r\n]/.test(line)) throw new Error(`${index + 1}. satırda yeni satır karakteri var`);
    for (const [char, label] of FORBIDDEN) {
      if (line.includes(char)) throw new Error(`${index + 1}. satırda izin verilmeyen karakter var (${label}): ${line}`);
    }
    fragments.push(line);
  });
  return fragments;
}
