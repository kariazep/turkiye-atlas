// Atlas içerik dosyalarını (./<plaka>-<ad>.json) derleme sırasında yükler.
// Henüz hiç dosya yoksa boş kayıt döner. Doğruluk, validate.test.ts ve `npm run validate:atlas` ile denetlenir.
import type { AtlasFile } from './types.ts';

// Dosya yolu → içerik (ör. "./23-elazig.json").
export const atlasFilesByPath: Readonly<Record<string, AtlasFile>> = import.meta.glob<AtlasFile>('./*.json', {
  eager: true,
  import: 'default',
});

function byPlate(files: Readonly<Record<string, AtlasFile>>): Readonly<Record<number, AtlasFile>> {
  const result: Record<number, AtlasFile> = {};
  for (const [path, file] of Object.entries(files)) {
    if (result[file.province] !== undefined) {
      throw new Error(`Aynı il için birden fazla atlas dosyası var: ${path}`);
    }
    result[file.province] = file;
  }
  return Object.freeze(result);
}

// Plaka → içerik.
export const atlasByPlate: Readonly<Record<number, AtlasFile>> = byPlate(atlasFilesByPath);
