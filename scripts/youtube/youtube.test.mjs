import { describe, expect, it } from 'vitest';
import {
  SHORT_TERM_MAX_LENGTH,
  foldTr,
  isTurkishSuffix,
  matchesTerms,
  parseTerms,
  pickVideo,
  redact,
  validateChannels,
} from './youtube.mjs';

describe('foldTr', () => {
  it('İ, I, ı ve i harflerini i yapar', () => {
    expect(foldTr('İSTANBUL ILGAZ ılık iz')).toBe('istanbul ilgaz ilik iz');
  });

  it('ç ğ ö ş ü ve şapkalı harfleri düz ASCII yapar', () => {
    expect(foldTr('Çağ Göğüs Şükür Ümit âlî kûl')).toBe('cag gogus sukur umit ali kul');
  });

  it('noktalama ve boşluk dizilerini tek boşluğa indirir', () => {
    expect(foldTr("  Elazığ'da — Harput!! (2024)  ")).toBe('elazig da harput 2024');
  });
});

describe('matchesTerms', () => {
  const terms = ['Elazığ', 'Harput', 'Hazar Gölü', 'Palu'];
  const hits = (text, list) => matchesTerms(text, list).length > 0;

  it('kesme işaretinden sonra ek alan adı eşler', () => {
    expect(matchesTerms("Elazığ'da ne yenir? Harput'ta kahvaltı", terms)).toEqual(['Elazığ', 'Harput']);
  });

  it('büyük harfle yazılmış adı eşler', () => {
    expect(matchesTerms('ELAZIĞ SOKAK LEZZETLERİ', terms)).toEqual(['Elazığ']);
  });

  it('söz öbeğini bütün olarak eşler, yarım öbeği eşlemez', () => {
    expect(matchesTerms('HAZAR GÖLÜ kıyısında balık', terms)).toEqual(['Hazar Gölü']);
    expect(matchesTerms('Hazar kıyısında bir göl', terms)).toEqual([]);
  });

  it('başka bir sözcüğün içinde ya da ek olmayan devamla geçen terimi eşlemez', () => {
    expect(matchesTerms('Paluze tatlısı', terms)).toEqual([]);
    expect(matchesTerms('Keharput ve Elazığspor', terms)).toEqual([]);
  });

  it('terimleri özgün yazımıyla ve listedeki sırayla döndürür, tekrar etmez', () => {
    expect(matchesTerms('palu elazig Elazığ ELAZIG', terms)).toEqual(['Elazığ', 'Palu']);
  });

  it('boş terimi ve boş metni yok sayar', () => {
    expect(matchesTerms('Elazığ', ['', '  ', '—'])).toEqual([]);
    expect(matchesTerms('', terms)).toEqual([]);
  });

  describe('kesme işaretsiz Türkçe ekler (F1-02 açık noktası)', () => {
    it.each([
      'Elazığlı',
      'Elazığlılar',
      'Elazığlıyız',
      'elazıglı',
      'ELAZIĞLI',
      'Elazığda',
      'Elazığdan',
      'Elazığdaki',
      'Elazığa',
      'Elazığı',
      'Elazığın',
      'Elazığımız',
      "Elazığ'da",
      "Elazığ’da",
      'ELAZIĞ',
      'elazig',
    ])('"%s" Elazığ ile eşleşir', (text) => {
      expect(matchesTerms(text, ['Elazığ'])).toEqual(['Elazığ']);
    });

    it.each(['Erzurumlu', 'Erzurumlularla', 'Erzurumdaki', 'Erzuruma', "Erzurum'un"])('"%s" Erzurum ile eşleşir', (text) => {
      expect(hits(text, ['Erzurum'])).toBe(true);
    });

    it.each(['Malatyalı', 'Malatyanın', 'Malatyaya', 'Malatyadan', 'Malatyası'])('"%s" Malatya ile eşleşir', (text) => {
      expect(hits(text, ['Malatya'])).toBe(true);
    });

    it.each(['IĞDIR', 'ığdır', 'Iğdırlı', 'Iğdırlılar', 'İĞDIR'])('"%s" Iğdır ile eşleşir (i/İ/ı farkı yok)', (text) => {
      expect(hits(text, ['Iğdır'])).toBe(true);
    });

    it('şapkalı yazım şapkasızla eşleşir', () => {
      expect(hits('Hakkari yolunda', ['Hakkâri'])).toBe(true);
      expect(hits("HAKKÂRİ'DE", ['Hakkâri'])).toBe(true);
    });

    it('Türkçe ek olmayan devam eşleşmez', () => {
      expect(hits('Malatyaspor maçı', ['Malatya'])).toBe(false);
      expect(hits('çıldırdım', ['Çıldır'])).toBe(false);
      expect(hits('çıldırır', ['Çıldır'])).toBe(false);
    });

    it('çok sözcüklü terimin son sözcüğüne ek gelebilir, öncekiler tam eşleşmeli', () => {
      expect(hits('Van Gölünde gün batımı', ['Van Gölü'])).toBe(true);
      expect(hits("Van Gölü'nün kıyısı", ['Van Gölü'])).toBe(true);
      expect(hits('Cağ kebabını denedik', ['Cağ kebabı'])).toBe(true);
      expect(hits('Vanlı Gölü', ['Van Gölü'])).toBe(false);
      expect(hits('Van Gölgesi', ['Van Gölü'])).toBe(false);
    });
  });

  describe('kısa terimler (yalnız ünsüzle başlayan yer ekleri)', () => {
    it('kısa terim sınırı 4 harftir (Kars da kısa sayılır)', () => {
      expect(SHORT_TERM_MAX_LENGTH).toBe(4);
    });

    it.each(['Van Gölü', "Van'da", 'Vanlı', 'VAN', "Van'a", 'Vandaki', 'Vanlılar', 'Vandan'])('"%s" Van ile eşleşir', (text) => {
      expect(matchesTerms(text, ['Van'])).toEqual(['Van']);
    });

    it.each(['Vanilya', 'Kervan', 'minivan', 'Vana', 'vanadyum', 'Vandal', 'vantilatör', 'Kervansaray'])(
      '"%s" Van ile eşleşmez',
      (text) => {
        expect(matchesTerms(text, ['Van'])).toEqual([]);
      },
    );

    it.each(["Muş'ta", 'Muşlu', 'MUŞ', 'Muşluyum', "Muş'un", 'Muşta'])('"%s" Muş ile eşleşir', (text) => {
      expect(matchesTerms(text, ['Muş'])).toEqual(['Muş']);
    });

    it.each(['Muşamba', 'Musa', 'biliyor musun', 'duydunuz musunuz', 'müşteri', 'musluk', 'muşmula', 'Mustafa'])(
      '"%s" Muş ile eşleşmez',
      (text) => {
        expect(matchesTerms(text, ['Muş'])).toEqual([]);
      },
    );

    it.each(["Kars'ta", 'Karslı', 'KARS', 'Karslılar', "Kars'ın", 'Karsta'])('"%s" Kars ile eşleşir', (text) => {
      expect(matchesTerms(text, ['Kars'])).toEqual(['Kars']);
    });

    it.each(['Karsiyaka', 'Karşıyaka', 'karşı', 'karşısında', 'KARŞI', 'karst', 'Karsan'])('"%s" Kars ile eşleşmez', (text) => {
      expect(matchesTerms(text, ['Kars'])).toEqual([]);
    });

    it('Ağrı: kesme işaretli ve -lı ekli yazım eşleşir; "baş ağrısı" eşleşmez', () => {
      expect(hits("Ağrı'da kahvaltı", ['Ağrı'])).toBe(true);
      expect(hits('Ağrılı dostlar', ['Ağrı'])).toBe(true);
      expect(hits('baş ağrısı', ['Ağrı'])).toBe(false);
      expect(hits('agriculture', ['Ağrı'])).toBe(false);
    });

    it('Palu: "Paluze" eşleşmez, "Paluda" eşleşir', () => {
      expect(hits('Paluze', ['Palu'])).toBe(false);
      expect(hits('Paluda balık', ['Palu'])).toBe(true);
    });

    it('çok sözcüklü kısa olmayan öbekte (Ani Harabeleri) tek başına "ani" eşleşmez', () => {
      expect(hits('ani bir karar', ['Ani Harabeleri'])).toBe(false);
      expect(hits('Ani Harabelerinde', ['Ani Harabeleri'])).toBe(true);
    });
  });
});

describe('isTurkishSuffix', () => {
  it('boş devam her terimde geçerlidir', () => {
    expect(isTurkishSuffix('')).toBe(true);
    expect(isTurkishSuffix('', { short: true })).toBe(true);
  });

  it('uzun terimde ünlüyle başlayan ekler de geçerlidir', () => {
    for (const rest of ['li', 'lu', 'lar', 'da', 'dan', 'daki', 'a', 'ya', 'i', 'yi', 'in', 'nin', 'imiz', 'si', 'liyim', 'lularla', 'nde']) {
      expect(isTurkishSuffix(rest), rest).toBe(true);
    }
  });

  it('kısa terimde ilk ek -lı ya da -da/-ta olmalı', () => {
    for (const rest of ['li', 'lu', 'da', 'ta', 'dan', 'daki', 'lilar', 'luyum']) {
      expect(isTurkishSuffix(rest, { short: true }), rest).toBe(true);
    }
    for (const rest of ['a', 'i', 'un', 'unuz', 'iyaka', 'isinda', 'lar', 'si', 'amba', 'ilya', 'tafa', 'teri', 'luk']) {
      expect(isTurkishSuffix(rest, { short: true }), rest).toBe(false);
    }
  });

  it('ek olmayan parçaları reddeder', () => {
    for (const rest of ['spor', 'ze', 'x', 'l', 'dal', 'ilya', 'gogh']) {
      expect(isTurkishSuffix(rest), rest).toBe(false);
    }
  });
});

describe('parseTerms', () => {
  it('açıklama ve boş satırları atlar, satırları kırpar', () => {
    expect(parseTerms('# başlık\n\n  Elazığ  \r\n# not\nHarput\n')).toEqual(['Elazığ', 'Harput']);
  });

  it('liste boşsa hata fırlatır', () => {
    expect(() => parseTerms('# yalnızca açıklama\n\n')).toThrow(/boş/);
  });
});

describe('pickVideo', () => {
  it('kimliği ve tarihi contentDetails içinden alır', () => {
    const item = {
      snippet: { title: 'Başlık', description: 'Açıklama', publishedAt: '2025-01-01T00:00:00Z' },
      contentDetails: { videoId: 'abc', videoPublishedAt: '2024-06-01T00:00:00Z' },
    };
    expect(pickVideo(item)).toEqual({
      videoId: 'abc',
      title: 'Başlık',
      description: 'Açıklama',
      publishedAt: '2024-06-01T00:00:00Z',
    });
  });

  it('kimliği snippet.resourceId içinden, tarihi snippet.publishedAt içinden alır', () => {
    const item = { snippet: { title: 'B', resourceId: { videoId: 'xyz' }, publishedAt: '2023-02-02T00:00:00Z' } };
    expect(pickVideo(item)).toEqual({ videoId: 'xyz', title: 'B', description: '', publishedAt: '2023-02-02T00:00:00Z' });
  });

  it('kimlik ya da başlık yoksa null döndürür', () => {
    expect(pickVideo({ snippet: { title: 'B' } })).toBeNull();
    expect(pickVideo({ contentDetails: { videoId: 'abc' }, snippet: {} })).toBeNull();
    expect(pickVideo(null)).toBeNull();
  });
});

describe('validateChannels', () => {
  it('geçerli listeyi kabul eder', () => {
    const list = [{ name: 'Kanal', handle: '@kanal' }];
    expect(validateChannels(list)).toBe(list);
  });

  it('@ ile başlamayan tanıtıcıda öğenin sırasını bildiren hata fırlatır', () => {
    expect(() =>
      validateChannels([
        { name: 'A', handle: '@a' },
        { name: 'B', handle: 'b' },
      ]),
    ).toThrow(/1\. öğe/);
    expect(() => validateChannels([{ name: 'A', handle: '@' }])).toThrow(/0\. öğe/);
  });

  it('boş liste ya da dizi olmayan değeri reddeder', () => {
    expect(() => validateChannels([])).toThrow();
    expect(() => validateChannels({})).toThrow();
  });
});

describe('redact', () => {
  it('anahtarı ham ve URL kodlu biçimiyle siler', () => {
    const secret = 'ab+c/d=e';
    const text = `ham ${secret} kodlu ${encodeURIComponent(secret)} form ${new URLSearchParams({ key: secret })}`;
    const result = redact(text, secret);
    expect(result).not.toContain(secret);
    expect(result).not.toContain(encodeURIComponent(secret));
    expect(result).toBe('ham *** kodlu *** form key=***');
  });

  it('gizli değer boşsa metni değiştirmez', () => {
    expect(redact('metin', '')).toBe('metin');
  });
});
