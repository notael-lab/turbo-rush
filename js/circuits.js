// I sei circuiti del Gran Premio: tracciati reali (js/circuits-data.js) con linea di partenza, curve e ambientazione.
// Distanze in metri lungo il rilievo, dal suo primo punto (per Monaco il rilievo parte dal Casinò).
// Nomi di luoghi e curve: solo riferimenti geografici, nessun marchio di campionati, squadre o piloti.

// accelerazione laterale massima delle monoposto (unità/s²): ≈ 6-7 g alla scala dei circuiti
export const A_LAT = 420;

export const CIRCUITS = [
  {
    id: 'suzuka', geo: 'suzuka', name: 'Suzuka', country: 'Giappone', flag: '🇯🇵', theme: 'gp-suzuka',
    real: 5807, start: 0, aLat: A_LAT, width: 116, shoulder: 92, laps: 3,
    pit: { side: 1, from: -230, to: 300 },
    kind: 'Circuito a otto', desc: 'L\'unico tracciato a otto: le Esse, Degner, Spoon, la 130R e il ponte che scavalca la pista.',
    bridge: { over: 4698 },
    corners: [[470, 'Prima curva'], [1000, 'Esse'], [1560, 'Esse in salita'], [2066, 'Degner 1'], [2236, 'Degner 2'], [2330, 'Sotto il ponte'],
      [2695, 'Tornante'], [2950, '200R'], [3700, 'Spoon'], [4698, 'Sopra il ponte'], [4760, '130R'], [5240, 'Chicane'], [5480, 'Ultima curva']],
  },
  {
    id: 'monaco', geo: 'monaco', name: 'Monaco', country: 'Principato di Monaco', flag: '🇲🇨', theme: 'gp-monaco',
    real: 3337, start: 2480, aLat: A_LAT, width: 96, shoulder: 16, laps: 3, aiBrake: 560,
    pit: { side: 1, from: -170, to: 120 },
    kind: 'Circuito cittadino', desc: 'Strade strette tra i palazzi: Casinò, tornante, galleria e le curve del porto, con i muri a un passo.',
    tunnel: [640, 1010],
    corners: [[2646, 'Sainte Dévote'], [2950, 'Beau Rivage'], [3215, 'Massenet'], [15, 'Casinò'], [238, 'Mirabeau'], [362, 'Tornante Grand Hotel'],
      [462, 'Mirabeau Bas'], [546, 'Portier'], [800, 'Galleria'], [1224, 'Nouvelle Chicane'], [1482, 'Tabac'], [1655, 'Piscine'],
      [1834, 'Piscine, uscita'], [2034, 'La Rascasse'], [2218, 'Anthony Noghes']],
  },
  {
    id: 'silverstone', geo: 'silverstone', name: 'Silverstone', country: 'Regno Unito', flag: '🇬🇧', theme: 'gp-silverstone',
    real: 5891, start: 0, aLat: A_LAT, width: 132, shoulder: 120, laps: 3,
    pit: { side: 1, from: -200, to: 190 },
    kind: 'Ex aeroporto', desc: 'Nato su una pista d\'atterraggio: curve velocissime come Copse e la sequenza Maggotts-Becketts-Chapel.',
    corners: [[280, 'Abbey'], [500, 'Farm'], [776, 'Village'], [884, 'The Loop'], [1150, 'Aintree'], [1700, 'Wellington'], [2190, 'Brooklands'],
      [2330, 'Luffield'], [2720, 'Woodcote'], [3444, 'Copse'], [3660, 'Maggotts'], [3830, 'Becketts'], [4090, 'Chapel'], [4500, 'Hangar'],
      [5020, 'Stowe'], [5220, 'Vale'], [5450, 'Club']],
  },
  {
    id: 'spa', geo: 'spa', name: 'Spa-Francorchamps', country: 'Belgio', flag: '🇧🇪', theme: 'gp-spa',
    real: 7004, start: 0, aLat: A_LAT, width: 120, shoulder: 110, laps: 2,
    pit: { side: 1, from: -260, to: 170 },
    kind: 'Circuito tra i boschi', desc: 'Il più lungo: sette chilometri nelle Ardenne, da La Source a Eau Rouge, Pouhon, Blanchimont e Bus Stop.',
    creek: 912,
    corners: [[236, 'La Source'], [910, 'Eau Rouge'], [1060, 'Raidillon'], [1600, 'Kemmel'], [2300, 'Les Combes'], [2506, 'Malmedy'],
      [2900, 'Rivage'], [3720, 'Pouhon'], [4440, 'Fagnes'], [4800, 'Campus'], [4968, 'Stavelot'], [5100, 'Paul Frère'],
      [6030, 'Blanchimont'], [6614, 'Bus Stop']],
  },
  {
    id: 'monza', geo: 'monza', name: 'Monza', country: 'Italia', flag: '🇮🇹', theme: 'gp-monza',
    real: 5793, start: 0, aLat: A_LAT, width: 120, shoulder: 110, laps: 3,
    pit: { side: 1, from: -330, to: 400 },
    kind: 'Tempio della velocità', desc: 'Rettilinei infiniti nel parco, tre varianti, le Lesmo, la Parabolica e la vecchia sopraelevata.',
    banking: 3050,
    corners: [[637, 'Variante del Rettifilo'], [1100, 'Curva Grande'], [1860, 'Variante della Roggia'], [2220, 'Lesmo 1'], [2576, 'Lesmo 2'],
      [3050, 'Serraglio'], [3730, 'Variante Ascari'], [4900, 'Parabolica']],
  },
  {
    id: 'interlagos', geo: 'interlagos', name: 'Interlagos', country: 'Brasile', flag: '🇧🇷', theme: 'gp-interlagos',
    real: 4309, start: 0, aLat: A_LAT, width: 120, shoulder: 92, laps: 3,
    pit: { side: -1, from: -300, to: 240 },
    kind: 'Antiorario', desc: 'Senso antiorario tra i laghi di San Paolo: la Esse, la Descida do Lago, il Bico de Pato e la lunga salita dei box.',
    corners: [[385, 'Esse'], [575, 'Curva do Sol'], [900, 'Reta Oposta'], [1450, 'Descida do Lago'], [2040, 'Ferradura'], [2296, 'Laranjinha'],
      [2450, 'Pinheirinho'], [2724, 'Bico de Pato'], [2950, 'Mergulho'], [3218, 'Junção'], [3700, 'Subida dos Boxes']],
  },
];

const gp = (o) => ({
  gp: true, grip: 1, surface: 'Asfalto', line: null, kerb: ['#e8453c', '#ffffff'], tires: true,
  skid: 'rgba(20,20,20,0.30)', road: '#55595f', edge: '#f2f2f2', ...o,
});

export const GP_THEMES = {
  'gp-suzuka': gp({
    label: 'Colline di Suzuka', tile: 'grass', ground: ['#5c9a3e', '#55923a', '#64a346'], runoff: '#6aa94c', asphaltRunoff: '#80858c',
    wall: ['#f2f2f2', '#1f6fd6'], dust: '#6b5a3a', gravel: '#cdb68f', decos: { tree: 6, pine: 4, bush: 3, flowers: 1 },
  }),
  'gp-monaco': gp({
    label: 'Città sul mare', tile: 'pavement', ground: ['#c9c1b3', '#c1b9aa', '#d3ccbf'], runoff: '#9da1a6', asphaltRunoff: '#8a8e94',
    road: '#4b4e54', wall: ['#dfe3e6', '#e03a3a'], dust: '#a8a294', tires: false, armco: true, decos: { palm: 2, flowers: 1 },
  }),
  'gp-silverstone': gp({
    label: 'Campagna inglese', tile: 'grass', ground: ['#6aa64a', '#62a044', '#74b052'], runoff: '#78b456', asphaltRunoff: '#858a91',
    wall: ['#f2f2f2', '#d33a2f'], dust: '#6b5a3a', gravel: '#d2bf98', decos: { tree: 2.4, bush: 2, flowers: 0.6 },
  }),
  'gp-spa': gp({
    label: 'Foresta delle Ardenne', tile: 'grass', ground: ['#4a8236', '#447a31', '#52903c'], runoff: '#5a9842', asphaltRunoff: '#7d828a',
    wall: ['#f2f2f2', '#d33a2f'], dust: '#5e4d33', gravel: '#c9b48e', decos: { pine: 13, tree: 8, bush: 4, log: 0.6 }, rain: true,
  }),
  'gp-monza': gp({
    label: 'Parco di Monza', tile: 'grass', ground: ['#5a9a3c', '#539238', '#62a444'], runoff: '#66a648', asphaltRunoff: '#81868d',
    wall: ['#f2f2f2', '#2a9d4b'], dust: '#6b5a3a', gravel: '#d4c29a', decos: { tree: 13, bush: 4, flowers: 1 },
  }),
  'gp-interlagos': gp({
    label: 'San Paolo', tile: 'grass', ground: ['#649a3e', '#5d923a', '#6ca446'], runoff: '#70aa4c', asphaltRunoff: '#82878e',
    wall: ['#f2f2f2', '#f2c230'], dust: '#7a5a3a', gravel: '#c9a77e', decos: { tree: 4, palm: 2.5, bush: 3, flowers: 1 },
  }),
};

export const GP_CUPS = [
  { id: 'mondiale', name: 'Campionato del mondo', desc: 'Tutti i 6 Gran Premi in ordine di calendario', tracks: ['suzuka', 'monaco', 'silverstone', 'spa', 'monza', 'interlagos'], color: '#e10600' },
  { id: 'europa', name: 'Trittico europeo', desc: 'Le piste più veloci: Silverstone, Spa e Monza', tracks: ['silverstone', 'spa', 'monza'], color: '#2a9d8f' },
  { id: 'tecnici', name: 'Circuiti tecnici', desc: 'Muri, tornanti e saliscendi: Monaco, Suzuka, Interlagos', tracks: ['monaco', 'suzuka', 'interlagos'], color: '#ffb703' },
];
