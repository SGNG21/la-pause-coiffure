import { SERVICES, BARBERS, CANCEL_HOURS, service } from './_lib/config.js';
import { openDays, freeSlots } from './_lib/slots.js';
import { stripeEnabled } from './_lib/stripe.js';
import { json, fail, handle } from './_lib/http.js';

// GET /api/availability                        → catalogue + jours ouverts
// GET /api/availability?service=&barber=&date= → créneaux libres ce jour-là
export const GET = handle(async (request) => {
  const q = new URL(request.url).searchParams;
  const days = openDays();
  if (!q.get('date')) {
    return json({
      services: SERVICES.map(({ id, cat, label, sub, price, dur }) => ({ id, cat, label, sub, price, dur })),
      barbers: BARBERS.map(({ id, name }) => ({ id, name })),
      days, online: stripeEnabled(), cancel_hours: CANCEL_HOURS,
    });
  }
  const svc = service(q.get('service'));
  if (!svc) return fail('Prestation inconnue');
  const day = days.find((d) => d.date === q.get('date'));
  if (!day) return json({ slots: [] });
  const want = q.get('barber') || 'any';
  const ids = want === 'any' ? day.barbers : day.barbers.filter((b) => b === want);
  const slots = await freeSlots(day.date, svc.dur, ids);
  return json({ slots: slots.map((s) => s.time) });
});
