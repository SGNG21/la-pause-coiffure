import { BARBERS, STEP_MIN, LEAD_MIN, HORIZON_DAYS, PENDING_MIN, barber as getBarber } from './config.js';
import { sql } from './db.js';
import { parts, toMs, minutes, hhmm, dow, addDays } from './time.js';

export const today = () => parts(Date.now()).date;

// Plages de travail d'un coiffeur pour une date : [[startMs, endMs], ...]
export function shifts(barberId, date) {
  const b = getBarber(barberId);
  const h = b && b.hours[dow(date)];
  if (!h) return [];
  return h.map(([a, z]) => [toMs(date, a), toMs(date, z)]);
}

// Jours ouverts (au moins un coiffeur) sur l'horizon de réservation.
export function openDays() {
  const out = [];
  const t = today();
  for (let i = 0; i <= HORIZON_DAYS; i++) {
    const d = addDays(t, i);
    const who = BARBERS.filter((b) => b.hours[dow(d)]).map((b) => b.id);
    if (who.length) out.push({ date: d, barbers: who });
  }
  return out;
}

// Intervalles occupés (réservations actives + blocages) entre deux instants.
export async function busy(fromMs, toMsVal, excludeId = null) {
  const rows = await sql(
    `SELECT barber, (extract(epoch from starts_at)*1000)::bigint AS s, (extract(epoch from ends_at)*1000)::bigint AS e
       FROM bookings
      WHERE starts_at < $2::timestamptz AND ends_at > $1::timestamptz
        AND ($3::bigint IS NULL OR id <> $3::bigint)
        AND (status = 'confirmed' OR (status = 'pending_payment' AND created_at > now() - make_interval(mins => $4::int)))
     UNION ALL
     SELECT barber, (extract(epoch from starts_at)*1000)::bigint, (extract(epoch from ends_at)*1000)::bigint
       FROM blocks
      WHERE starts_at < $2::timestamptz AND ends_at > $1::timestamptz`,
    [new Date(fromMs).toISOString(), new Date(toMsVal).toISOString(), excludeId, PENDING_MIN],
  );
  const map = {};
  for (const r of rows) (map[r.barber] ||= []).push([Number(r.s), Number(r.e)]);
  return map;
}

// Créneaux libres pour une prestation de `dur` minutes à une date donnée.
// Renvoie [{ time:'09:15', barbers:['marwen','moncef'] }, ...]
export async function freeSlots(date, dur, barberIds, { excludeId = null, ignoreLead = false } = {}) {
  const dayStart = toMs(date, '00:00');
  const dayEnd = toMs(addDays(date, 1), '00:00');
  const occ = await busy(dayStart, dayEnd, excludeId);
  const minStart = ignoreLead ? 0 : Date.now() + LEAD_MIN * 60000;
  const byTime = new Map();
  for (const id of barberIds) {
    for (const [a, z] of shifts(id, date)) {
      for (let s = a; s + dur * 60000 <= z; s += STEP_MIN * 60000) {
        if (s < minStart) continue;
        const e = s + dur * 60000;
        if ((occ[id] || []).some(([bs, be]) => bs < e && be > s)) continue;
        const t = parts(s).time;
        if (!byTime.has(t)) byTime.set(t, []);
        byTime.get(t).push(id);
      }
    }
  }
  return [...byTime.entries()].sort((x, y) => minutes(x[0]) - minutes(y[0])).map(([time, barbers]) => ({ time, barbers }));
}

export { hhmm };
