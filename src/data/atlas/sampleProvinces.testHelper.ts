// Testlerin örnek illeri: atlasa içerik eklendikçe değişmeyen küçük dosyalar. Plakalar ve ilçe adları gerçektir, kayıtlar
// uydurmadır; yalnızca testler kullanır.
import type { AtlasFile, AtlasFood, AtlasPlace, AtlasVenue } from './types';

const COMMON = { sources: ['Kaynak A', 'Kaynak B'], verifiedOn: '2026-12-01' };

const place = (id: string, name: string, district: string, kind: AtlasPlace['kind'], lat: number, lon: number): AtlasPlace => ({
  ...COMMON,
  id,
  name,
  district,
  kind,
  lat,
  lon,
  why: 'Örnek yerin notu.',
});
const food = (id: string, name: string, category: AtlasFood['category']): AtlasFood => ({
  ...COMMON,
  id,
  name,
  category,
  registered: false,
  registrationType: null,
  description: 'Örnek lezzetin notu.',
});
const venue = (id: string, name: string, district: string, lat: number | null, lon: number | null): AtlasVenue => ({
  ...COMMON,
  id,
  name,
  district,
  address: '',
  lat,
  lon,
  foods: ['44-ornek-kebap'],
  why: 'Örnek mekânın notu.',
});

// İçerik düzeyi 1 olan il: hiçbir kaydında öncelik, rol, ay ve pratik bilgi yazılı değildir. Battalgazi'deki tek mekânının
// konumu yoktur.
export const MALATYA_SAMPLE: AtlasFile = {
  schemaVersion: 2,
  province: 44,
  updatedOn: '2026-12-01',
  contentLevel: 1,
  places: [
    place('44-ornek-hoyuk', 'Örnek Höyük', 'Battalgazi', 'tarihi-alan', 38.38, 38.36),
    place('44-ornek-kanyon', 'Örnek Kanyon', 'Darende', 'doga', 38.57, 37.49),
    place('44-ornek-cami', 'Örnek Cami', 'Battalgazi', 'cami', 38.42, 38.37),
    place('44-ornek-muze', 'Örnek Müze', 'Yeşilyurt', 'muze', 38.35, 38.29),
  ],
  foods: [
    food('44-ornek-kebap', 'Örnek Kebap', 'yemek'),
    food('44-ornek-pestil', 'Örnek Pestil', 'tatli'),
    food('44-ornek-ekmek', 'Örnek Ekmek', 'ekmek'),
  ],
  venues: [
    venue('44-ornek-lokanta', 'Örnek Lokanta', 'Yeşilyurt', 38.348, 38.293),
    venue('44-ornek-firin', 'Örnek Fırın', 'Battalgazi', null, null),
  ],
};

// İlçe alanı iki ilçe sayan kayıtları olan il: her değerden birer kayıt.
export const TUNCELI_SAMPLE: AtlasFile = {
  schemaVersion: 2,
  province: 62,
  updatedOn: '2026-12-01',
  contentLevel: 1,
  places: [
    place('62-ornek-vadi', 'Örnek Vadi', 'Merkez / Ovacık', 'doga', 39.305, 39.405),
    place('62-ornek-gecit', 'Örnek Geçit', 'Merkez / Pülümür', 'doga', 39.19, 39.693),
    place('62-ornek-muze', 'Örnek Müze', 'Merkez', 'muze', 39.104, 39.547),
    place('62-ornek-gol', 'Örnek Göl', 'Ovacık', 'gol', 39.424, 39.112),
    place('62-ornek-kopru', 'Örnek Köprü', 'Pülümür', 'kopru', 39.471, 39.908),
  ],
  foods: [food('62-ornek-corba', 'Örnek Çorba', 'corba')],
  venues: [],
};
