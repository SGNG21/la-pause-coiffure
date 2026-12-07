import { openDays, freeSlots } from './_lib/slots.js';
import { toMs, isTime } from './_lib/time.js';
import * as B from './_lib/bookings.js';
import { refund } from './_lib/stripe.js';
import { cancelled, moved } from './_lib/mail.js';
import { syncPending, publicView, canCancel, canMove } from './_lib/flow.js';
import { json, fail, body, origin, handle } from './_lib/http.js';

// GET /api/booking?t=TOKEN            → détail du RDV (lien reçu par e-mail)
// GET /api/booking?t=TOKEN&date=…     → créneaux libres pour le déplacer
export const GET = handle(async (request) => {
  const q = new URL(request.url).searchParams;
  let b = await B.byToken(q.get('t'));
  if (!b) return fail('Rendez-vous introuvable', 404);
  if (q.get('date')) {
    const day = openDays().find((x) => x.date === q.get('date'));
    if (!day || !day.barbers.includes(b.barber)) return json({ slots: [] });
    const slots = await freeSlots(day.date, (b.e - b.s) / 60000, [b.barber], { excludeId: b.id });
    return json({ slots: slots.map((s) => s.time) });
  }
  if (b.status === 'pending_payment') b = await syncPending(b, origin(request));
  return json({ booking: publicView(b), days: openDays().filter((d) => d.barbers.includes(b.barber)).map((d) => d.date) });
});

// POST /api/booking { t, action: 'cancel' | 'move' | 'abandon', date, time }
export const POST = handle(async (request) => {
  const d = await body(request);
  const b = await B.byToken(d.t);
  if (!b) return fail('Rendez-vous introuvable', 404);

  if (d.action === 'abandon') {
    if (b.status === 'pending_payment') await B.markExpired(b.token);
    return json({ booking: publicView((await B.byToken(b.token))) });
  }

  if (d.action === 'cancel') {
    if (!canCancel(b)) return fail('L’annulation n’est possible que jusqu’à 48 h avant le rendez-vous. Vous pouvez encore le déplacer.', 403);
    let refunded = false;
    if (b.paid && b.stripe_payment_intent) { await refund(b.stripe_payment_intent); refunded = true; }
    const c = await B.cancel(b.id, refunded);
    if (c) await cancelled(c, refunded);
    return json({ booking: publicView(c || b) });
  }

  if (d.action === 'move') {
    if (!canMove(b)) return fail('Ce rendez-vous ne peut plus être déplacé.', 403);
    const day = openDays().find((x) => x.date === d.date);
    if (!day || !isTime(d.time) || !day.barbers.includes(b.barber)) return fail('Date ou heure invalide.');
    const dur = (b.e - b.s) / 60000;
    const ok = (await freeSlots(day.date, dur, [b.barber], { excludeId: b.id })).some((s) => s.time === d.time);
    if (!ok) return fail('Ce créneau n’est plus disponible.', 409);
    const s = toMs(day.date, d.time);
    const m = await B.move(b.id, b.barber, s, s + dur * 60000);
    if (!m) return fail('Ce créneau n’est plus disponible.', 409);
    await moved(m, b.s, origin(request));
    return json({ booking: publicView(m) });
  }

  return fail('Action inconnue');
});

