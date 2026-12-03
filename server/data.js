// Dati statici del mondo di gioco: settori, zone dell'arena, nomi, oggetti, colori.
// Tutto è originale: nessun nome o testo preso da libri o film.

export const STAT_KEYS = ['forza', 'agilita', 'ingegno', 'furtivita'];
export const STAT_LABELS = {
  forza: 'Forza',
  agilita: 'Agilità',
  ingegno: 'Ingegno',
  furtivita: 'Furtività',
};
export const STAT_POINTS = 10; // punti totali da distribuire
export const STAT_MIN = 1;
export const STAT_MAX = 5;

// 12 settori della nazione di Velaria, 2 tributi ciascuno = 24.
export const SECTORS = [
  { id: 1, name: 'Fonderie', motto: 'Il ferro non si piega' },
  { id: 2, name: 'Vetrerie', motto: 'Fragili solo in apparenza' },
  { id: 3, name: 'Saline', motto: 'Il sale conserva ogni cosa' },
  { id: 4, name: 'Frutteti', motto: 'Raccogliamo ciò che seminiamo' },
  { id: 5, name: 'Cave di Marmo', motto: 'Scolpiti dalla pietra' },
  { id: 6, name: 'Telai', motto: 'Ogni filo conta' },
  { id: 7, name: 'Porti', motto: 'Il mare non perdona' },
  { id: 8, name: 'Torri del Vento', motto: 'Dove soffia, noi siamo' },
  { id: 9, name: 'Miniere di Rame', motto: 'Luce dal buio' },
  { id: 10, name: 'Pascoli', motto: 'Pazienza e radici' },
  { id: 11, name: 'Archivi', motto: 'Chi ricorda, sopravvive' },
  { id: 12, name: 'Paludi', motto: 'Nessuno ci trova' },
];

// Arena: zona centrale + anello interno (6) + anello esterno (6).
// L'anello interno i copre gli angoli [i*60, i*60+60]; quello esterno j [j*60+30, j*60+90].
// food/cover/danger: 0..3
export const ZONES = [
  { id: 'centro', name: 'il Monolite', ring: 0, idx: 0, biome: 'monolite', food: 1, cover: 0, danger: 2 },
  { id: 'i0', name: 'Bosco degli Abeti', ring: 1, idx: 0, biome: 'bosco', food: 2, cover: 3, danger: 1 },
  { id: 'i1', name: 'Fiume Grigio', ring: 1, idx: 1, biome: 'fiume', food: 3, cover: 1, danger: 1 },
  { id: 'i2', name: 'Rovine Sommerse', ring: 1, idx: 2, biome: 'rovine', food: 1, cover: 2, danger: 2 },
  { id: 'i3', name: 'Prati Alti', ring: 1, idx: 3, biome: 'prati', food: 2, cover: 0, danger: 1 },
  { id: 'i4', name: 'Canneto', ring: 1, idx: 4, biome: 'canneto', food: 2, cover: 3, danger: 1 },
  { id: 'i5', name: 'Grotte di Sale', ring: 1, idx: 5, biome: 'grotte', food: 0, cover: 3, danger: 2 },
  { id: 'o0', name: 'Foresta Nera', ring: 2, idx: 0, biome: 'foresta', food: 2, cover: 3, danger: 2 },
  { id: 'o1', name: 'Lago Spento', ring: 2, idx: 1, biome: 'lago', food: 3, cover: 1, danger: 1 },
  { id: 'o2', name: 'Picchi di Cenere', ring: 2, idx: 2, biome: 'picchi', food: 0, cover: 2, danger: 3 },
  { id: 'o3', name: 'Palude Lenta', ring: 2, idx: 3, biome: 'palude', food: 1, cover: 2, danger: 3 },
  { id: 'o4', name: 'Canyon Rosso', ring: 2, idx: 4, biome: 'canyon', food: 1, cover: 2, danger: 2 },
  { id: 'o5', name: 'Ghiacciaio', ring: 2, idx: 5, biome: 'ghiaccio', food: 0, cover: 1, danger: 3 },
];

export const ZONE_BY_ID = Object.fromEntries(ZONES.map((z) => [z.id, z]));

function buildAdjacency() {
  const adj = Object.fromEntries(ZONES.map((z) => [z.id, new Set()]));
  const link = (a, b) => { adj[a].add(b); adj[b].add(a); };
  for (let i = 0; i < 6; i++) {
    link('centro', `i${i}`);
    link(`i${i}`, `i${(i + 1) % 6}`);
    link(`o${i}`, `o${(i + 1) % 6}`);
    link(`i${i}`, `o${i}`);
    link(`i${i}`, `o${(i + 5) % 6}`);
  }
  return Object.fromEntries(Object.entries(adj).map(([k, v]) => [k, [...v]]));
}
export const ADJACENCY = buildAdjacency();

export const WEAPONS = [
  { id: 'coltello', name: 'un coltello', label: 'Coltello', power: 2, dmg: 8 },
  { id: 'lancia', name: 'una lancia', label: 'Lancia', power: 3, dmg: 12 },
  { id: 'arco', name: 'un arco', label: 'Arco', power: 3, dmg: 12, ranged: true },
  { id: 'ascia', name: "un'ascia", label: 'Ascia', power: 4, dmg: 14 },
  { id: 'falcetto', name: 'un falcetto', label: 'Falcetto', power: 2, dmg: 10 },
  { id: 'fionda', name: 'una fionda', label: 'Fionda', power: 1, dmg: 6, ranged: true },
];
export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));

export const SUPPLIES = {
  kit: { id: 'kit', name: 'un kit medico', label: 'Kit medico' },
  razioni: { id: 'razioni', name: 'delle razioni', label: 'Razioni' },
};

// 12 colori accesi per i giocatori veri.
export const PLAYER_COLORS = [
  '#ff4d4d', '#ffb020', '#ffe23d', '#6be05b', '#2fe0c2', '#38b6ff',
  '#6c7bff', '#b05cff', '#ff5cc8', '#ff8a5c', '#a3ff3d', '#5cf2ff',
];

export const MAX_HUMANS = 12;
export const TOTAL_TRIBUTES = 24;

// Nomi inventati, dal suono vagamente mediterraneo / fantastico.
export const FIRST_NAMES_M = [
  'Arlo', 'Brenno', 'Caspio', 'Davor', 'Elio', 'Fausto', 'Gidio', 'Ilario', 'Lazar', 'Mirko',
  'Nereo', 'Oriel', 'Pietro', 'Quinto', 'Remo', 'Silvan', 'Tiber', 'Ugo', 'Valerio', 'Zeno',
  'Aurelio', 'Corvo', 'Dario', 'Ettore', 'Ferro', 'Iacopo', 'Lino', 'Marzio', 'Ottone', 'Rufo',
];
export const FIRST_NAMES_F = [
  'Alba', 'Brina', 'Cela', 'Dalia', 'Edera', 'Fiamma', 'Gaia', 'Ilde', 'Lyra', 'Mirta',
  'Neve', 'Orsa', 'Perla', 'Rhea', 'Selva', 'Tessa', 'Viola', 'Zaira', 'Ambra', 'Cinzia',
  'Dora', 'Elsa', 'Greta', 'Iole', 'Livia', 'Marea', 'Nives', 'Ofelia', 'Rosa', 'Vesna',
];
export const SURNAMES = [
  'Ardesi', 'Borrani', 'Calvi', 'Dorso', 'Esterli', 'Falchi', 'Grana', 'Lunardi', 'Marrano', 'Neri',
  'Orsini', 'Pallada', 'Quarzi', 'Rovere', 'Salici', 'Tornesi', 'Ulivi', 'Varenna', 'Zolfi', 'Ambrosi',
  'Brughi', 'Cenere', 'Dalvi', 'Ferrante', 'Gelsi', 'Lombra', 'Mastri', 'Nocera', 'Ostra', 'Pievani',
  'Ruggine', 'Sabbioni', 'Tarla', 'Vetrani', 'Corsari', 'Fumai', 'Lanzi', 'Merlo', 'Sorbi', 'Volpi',
];
