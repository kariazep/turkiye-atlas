// Harita noktası kümelerinin kimlikleri, adresteki yazımlarıyla (#/aktar/<küme>). Girişler (yıl özeti, gezi, Rotam, liste)
// yalnızca bunu içe aktarır; kümelerin kendisi (pointSets.ts) dışa aktarma ekranıyla yüklenir.
export const VISITED_SET = 'gittiklerim';
export const WISHED_SET = 'istediklerim';
export const ITINERARY_SET = 'rotam';
export const yearSetId = (year: number): string => `yil-${year}`;
export const tripSetId = (tripId: string): string => `gezi-${tripId}`;
export const tripRouteSetId = (tripId: string): string => `rota-${tripId}`;
export const listSetId = (listId: string): string => `liste-${listId}`;
