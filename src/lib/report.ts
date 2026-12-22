// "Hata bildir": deponun yeni bildirim (issue) sayfasını kaydın adıyla doldurulmuş açan adres. Uygulama bu adrese
// istek yapmaz; bağlantı dokununca sistem tarayıcısında açılır.
const NEW_ISSUE_URL = 'https://github.com/kariazep/turkiye-atlas/issues/new';

// Adrese yalnızca il adı, kaydın adı ve kimliği yazılır; defterden, konumdan ya da cihazdan hiçbir bilgi eklenmez.
export function buildIssueUrl(provinceName: string, record: { id: string; name: string }): string {
  const title = `Kayıt: ${record.name} (${record.id})`;
  const body = `İl: ${provinceName}\nKayıt: ${record.name}\nSorun:\nKaynak:`;
  const url = new URL(NEW_ISSUE_URL);
  url.search = `title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  return url.href;
}
