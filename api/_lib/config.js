// Configuration du système de réservation — La Pause Coiffure
// ---------------------------------------------------------------
// Tout ce qui est « métier » se règle ici : prestations, durées,
// coiffeurs et horaires. Les durées sont À CONFIRMER avec le salon.

export const TZ = 'Europe/Paris';
export const STEP_MIN = 15;            // pas entre deux créneaux proposés
export const LEAD_MIN = 60;            // délai mini avant un RDV pris en ligne
export const HORIZON_DAYS = 30;        // réservation possible jusqu'à J+30
export const CANCEL_HOURS = 48;        // annulation libre jusqu'à 48 h avant
export const PENDING_MIN = 35;         // durée de vie d'un créneau en attente de paiement

// id → libellé, catégorie, prix (centimes), durée (minutes)
export const SERVICES = [
  { id: 'coupe',         cat: 'Homme',   label: 'Coupe',                     sub: 'Coupe & coiffage',  price: 1500, dur: 30 },
  { id: 'coupe-barbe',   cat: 'Homme',   label: 'Coupe + barbe',             sub: 'La formule complète', price: 2000, dur: 45 },
  { id: 'contour',       cat: 'Homme',   label: 'Contour',                   sub: 'Entre deux coupes', price: 500,  dur: 15 },
  { id: 'barbe',         cat: 'Barbier', label: 'Barbe seule',               sub: 'Taille & contours', price: 700,  dur: 20 },
  { id: 'barbe-zero',    cat: 'Barbier', label: 'Taille de barbe tondeuse',  sub: 'Sabot zéro',        price: 500,  dur: 15 },
  { id: 'rasage',        cat: 'Barbier', label: 'Rasage à l’ancienne',       sub: 'Au rasoir',         price: 800,  dur: 30 },
  { id: 'gommage',       cat: 'Barbier', label: 'Gommage visage',            sub: 'Soin du visage',    price: 1500, dur: 20 },
  { id: 'coupe-enfant',  cat: 'Enfant',  label: 'Coupe enfant',              sub: 'Moins de 10 ans',   price: 1200, dur: 20 },
];

// Horaires par jour (0 = dimanche … 6 = samedi). Plusieurs plages possibles
// par jour, ex. [['09:00','12:00'],['14:00','19:00']]. null = ne travaille pas.
const SALON = {
  0: null,
  1: null,
  2: [['09:00', '19:00']],
  3: [['09:00', '19:00']],
  4: [['09:00', '19:00']],
  5: [['09:00', '20:00']],
  6: [['08:30', '18:00']],
};

export const BARBERS = [
  { id: 'marwen', name: 'Marwen', hours: { ...SALON } },
  { id: 'moncef', name: 'Moncef', hours: { ...SALON } },
];

export const SALON_NAME = 'La Pause Coiffure';
export const SALON_ADDRESS = '12 rue Gabriel Cortel, 89300 Joigny';
export const SALON_PHONE = '03 86 00 00 00';

export const service = (id) => SERVICES.find((s) => s.id === id) || null;
export const barber = (id) => BARBERS.find((b) => b.id === id) || null;
export const euros = (c) => (c / 100).toFixed(c % 100 ? 2 : 0).replace('.', ',') + ' €';
