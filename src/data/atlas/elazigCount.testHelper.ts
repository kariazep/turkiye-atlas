// Elazığ'ın kayıt sayıları, dosyanın metninden: kaydın kendi satırında duran ve yalnızca o bölümde bulunan alanlar sayılır.
// Yüklenen veriden ve uygulamanın sayaçlarından bağımsızdır; Elazığ'a kayıt eklenince beklenti de değişir.
import text from './23-elazig.json?raw';

const lines = (field: string, value = '') => text.match(new RegExp(`^ {6}"${field}": ${value}`, 'gm'))?.length ?? 0;

// Tescil türü yalnızca lezzette, adres yalnızca mekânda, ilçe yerde ve mekânda yazılıdır.
const [foods, venues, districts] = [lines('registrationType'), lines('address'), lines('district')];
if (foods === 0 || venues === 0 || districts <= venues) {
  throw new Error('Elazığ dosyasının kayıtları okunamadı');
}

export const ELAZIG_COUNT = {
  places: districts - venues,
  foods,
  venues,
  total: districts + foods,
  // Konumu yazılı yerler ve mekânlar.
  located: lines('lat', '\\d'),
} as const;
