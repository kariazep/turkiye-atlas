// Haritadaki ilin dolgusu ve sınır rengi (theme.css, --color-map-border*). Sınır komşu olduğu dolguya karşı seçilir:
// gidilmemiş ilde koyu, gidilmiş ilde kâğıt rengi.
export const provinceClass = (visited: boolean) =>
  `${visited ? 'fill-accent stroke-map-border-visited' : 'fill-paper-alt stroke-map-border'} stroke-1`;
