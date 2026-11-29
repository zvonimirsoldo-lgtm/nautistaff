// Mjesta s marinama/čarter bazama na hrvatskoj obali, po regijama.
// Koordinate su približne (središte mjesta) - dovoljno za obavijesti u krugu 30 km.
// Mjesto se dodaje jednim retkom; postojeće koordinate ne mijenjati (o njima ovisi "Objavi ponovno").

export type Place = { name: string; region: string; lat: number; lng: number };

export const REGIONS = ['Istra', 'Kvarner', 'Sjeverna Dalmacija', 'Srednja Dalmacija', 'Južna Dalmacija'];

export const PLACES: Place[] = [
  // Istra
  { name: 'Umag', region: 'Istra', lat: 45.43, lng: 13.52 },
  { name: 'Novigrad', region: 'Istra', lat: 45.32, lng: 13.56 },
  { name: 'Poreč', region: 'Istra', lat: 45.23, lng: 13.59 },
  { name: 'Vrsar', region: 'Istra', lat: 45.15, lng: 13.6 },
  { name: 'Rovinj', region: 'Istra', lat: 45.08, lng: 13.64 },
  { name: 'Pula', region: 'Istra', lat: 44.87, lng: 13.85 },
  { name: 'Medulin', region: 'Istra', lat: 44.82, lng: 13.93 },
  { name: 'Pomer', region: 'Istra', lat: 44.82, lng: 13.9 },
  { name: 'Rabac', region: 'Istra', lat: 45.08, lng: 14.14 },

  // Kvarner
  { name: 'Opatija', region: 'Kvarner', lat: 45.34, lng: 14.31 },
  { name: 'Rijeka', region: 'Kvarner', lat: 45.33, lng: 14.44 },
  { name: 'Kraljevica', region: 'Kvarner', lat: 45.27, lng: 14.57 },
  { name: 'Krk', region: 'Kvarner', lat: 45.03, lng: 14.58 },
  { name: 'Punat (Krk)', region: 'Kvarner', lat: 45.02, lng: 14.63 },
  { name: 'Cres', region: 'Kvarner', lat: 44.96, lng: 14.41 },
  { name: 'Mali Lošinj', region: 'Kvarner', lat: 44.53, lng: 14.47 },
  { name: 'Rab', region: 'Kvarner', lat: 44.76, lng: 14.76 },
  { name: 'Supetarska Draga (Rab)', region: 'Kvarner', lat: 44.8, lng: 14.73 },

  // Sjeverna Dalmacija
  { name: 'Zadar', region: 'Sjeverna Dalmacija', lat: 44.12, lng: 15.23 },
  { name: 'Preko (Ugljan)', region: 'Sjeverna Dalmacija', lat: 44.08, lng: 15.19 },
  { name: 'Bibinje', region: 'Sjeverna Dalmacija', lat: 44.07, lng: 15.28 },
  { name: 'Sukošan', region: 'Sjeverna Dalmacija', lat: 44.05, lng: 15.3 },
  { name: 'Sali (Dugi otok)', region: 'Sjeverna Dalmacija', lat: 43.94, lng: 15.17 },
  { name: 'Biograd na Moru', region: 'Sjeverna Dalmacija', lat: 43.94, lng: 15.45 },
  { name: 'Pirovac', region: 'Sjeverna Dalmacija', lat: 43.82, lng: 15.67 },
  { name: 'Murter', region: 'Sjeverna Dalmacija', lat: 43.82, lng: 15.59 },
  { name: 'Betina (Murter)', region: 'Sjeverna Dalmacija', lat: 43.82, lng: 15.61 },
  { name: 'Jezera (Murter)', region: 'Sjeverna Dalmacija', lat: 43.79, lng: 15.65 },
  { name: 'Tribunj', region: 'Sjeverna Dalmacija', lat: 43.75, lng: 15.75 },
  { name: 'Vodice', region: 'Sjeverna Dalmacija', lat: 43.76, lng: 15.78 },
  { name: 'Skradin', region: 'Sjeverna Dalmacija', lat: 43.82, lng: 15.92 },
  { name: 'Šibenik', region: 'Sjeverna Dalmacija', lat: 43.73, lng: 15.89 },
  { name: 'Primošten', region: 'Sjeverna Dalmacija', lat: 43.59, lng: 15.92 },
  { name: 'Rogoznica', region: 'Sjeverna Dalmacija', lat: 43.53, lng: 15.97 },

  // Srednja Dalmacija
  { name: 'Seget Donji', region: 'Srednja Dalmacija', lat: 43.52, lng: 16.23 },
  { name: 'Trogir', region: 'Srednja Dalmacija', lat: 43.52, lng: 16.25 },
  { name: 'Kaštela', region: 'Srednja Dalmacija', lat: 43.55, lng: 16.38 },
  { name: 'Split', region: 'Srednja Dalmacija', lat: 43.51, lng: 16.44 },
  { name: 'Milna (Brač)', region: 'Srednja Dalmacija', lat: 43.33, lng: 16.45 },
  { name: 'Supetar (Brač)', region: 'Srednja Dalmacija', lat: 43.38, lng: 16.55 },
  { name: 'Bol (Brač)', region: 'Srednja Dalmacija', lat: 43.26, lng: 16.65 },
  { name: 'Hvar', region: 'Srednja Dalmacija', lat: 43.17, lng: 16.44 },
  { name: 'Stari Grad (Hvar)', region: 'Srednja Dalmacija', lat: 43.18, lng: 16.6 },
  { name: 'Jelsa (Hvar)', region: 'Srednja Dalmacija', lat: 43.16, lng: 16.69 },
  { name: 'Vis', region: 'Srednja Dalmacija', lat: 43.06, lng: 16.19 },
  { name: 'Baška Voda', region: 'Srednja Dalmacija', lat: 43.36, lng: 16.95 },
  { name: 'Makarska', region: 'Srednja Dalmacija', lat: 43.3, lng: 17.02 },

  // Južna Dalmacija
  { name: 'Vela Luka (Korčula)', region: 'Južna Dalmacija', lat: 42.96, lng: 16.72 },
  { name: 'Korčula', region: 'Južna Dalmacija', lat: 42.96, lng: 17.14 },
  { name: 'Polače (Mljet)', region: 'Južna Dalmacija', lat: 42.79, lng: 17.44 },
  { name: 'Slano', region: 'Južna Dalmacija', lat: 42.79, lng: 17.88 },
  { name: 'Dubrovnik', region: 'Južna Dalmacija', lat: 42.66, lng: 18.09 },
  { name: 'Cavtat', region: 'Južna Dalmacija', lat: 42.58, lng: 18.22 },
];
