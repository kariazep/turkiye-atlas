// Betiklerin günlüğe bastığı dış metin (OpenStreetMap adları ve etiketleri) için.
// Denetim karakterleri ve satır sonları boşluk olur; yoksa satır başında sahte bir iş akışı komutu ("::error") oluşabilir.
// Eski "##[komut]" biçimini GitHub koşucusu satırın her yerinde arar; o dizi de bölünür.
export const logText = (text: string): string => text.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replaceAll('##[', '## [');
