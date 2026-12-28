// Kopyaların içerik ayrıntısı: satırlar sırayla, teker teker okunur (büyük dosyalar aynı anda bellekte durmasın).
import { useCallback, useEffect, useRef, useState } from 'react';

// unreadable: dosya okunamadı (geçici olabilir); too-large: boyut sınırından büyük; invalid: içeriği bu sürüm okuyamıyor.
export type CopyDetail = { kind: 'ok'; records: number } | { kind: 'unreadable' | 'too-large' | 'invalid' };

interface CopyFile {
  name: string;
  size: number;
}

// Adı ve boyutu aynı kalan dosyanın sonucu korunur.
const keyOf = ({ name, size }: CopyFile) => `${name}:${size}`;

// inspect kararlı olmalıdır; reddederse ya da fırlatırsa satır "okunamadı" sayılır ve sıra sürer. set: taze bir okumanın sonucunu yazar; forget: yeniden okutur.
export function useCopyDetails(files: readonly CopyFile[], inspect: (file: CopyFile) => Promise<CopyDetail>) {
  const [details, setDetails] = useState<ReadonlyMap<string, CopyDetail>>(new Map());
  // Süren okuma varken yenisi başlamaz. Sıradaki, o bitince o anki listeden seçilir: kalkan satır okunmaz, ekran
  // söküldüyse etki yeniden çalışmadığı için okuma da sürmez.
  const running = useRef(false);

  const next = files.find((file) => !details.has(keyOf(file)));
  const name = next?.name;
  const size = next?.size;

  const set = useCallback((file: CopyFile, detail: CopyDetail) => {
    setDetails((current) => new Map(current).set(keyOf(file), detail));
  }, []);

  // details bağımlılığı: her sonuçtan sonra sıradakine geçilir.
  useEffect(() => {
    if (name === undefined || size === undefined || running.current) {
      return;
    }
    running.current = true;
    // Çağrı söz zincirinin içindedir: eşzamanlı fırlatılan hata da redde döner.
    void Promise.resolve()
      .then(() => inspect({ name, size }))
      .catch((): CopyDetail => ({ kind: 'unreadable' }))
      .then((detail) => {
        running.current = false;
        set({ name, size }, detail);
      });
  }, [name, size, details, inspect, set]);

  const forget = useCallback((file: CopyFile) => {
    setDetails((current) => {
      const rest = new Map(current);
      rest.delete(keyOf(file));
      return rest;
    });
  }, []);

  return { detailOf: (file: CopyFile) => details.get(keyOf(file)), set, forget };
}
