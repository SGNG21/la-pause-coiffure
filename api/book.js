import { service, barber as getBarber } from './_lib/config.js';
import { openDays, freeSlots } from './_lib/slots.js';
import { toMs, isTime } from './_lib/time.js';
import * as B from './_lib/bookings.js';
import { stripeEnabled, createCheckout } from './_lib/stripe.js';
import { confirmation } from './_lib/mail.js';
import { json, fail, body, origin, token, handle } from './_lib/http.js';

const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// POST /api/book { service, barber, date, time, name, phone, email, pay, accept }
export const POST = handle(async (request) => {
  const d = await body(request);
  const svc = service(d.service);
  if (!svc) return fail('Prestation inconnue');
  const name = clean(d.name, 80), phone = clean(d.phone, 30), email = clean(d.email, 120).toLowerCase();
  if (name.length < 2) return fail('Indiquez votre nom.');
  if (phone.replace(/\D/g, '').length < 9) return fail('Numéro de téléphone invalide.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Adresse e-mail invalide.');
  if (d.accept !== true) return fail('Merci d’accepter les conditions d’annulation.');
  const pay = d.pay === 'online' ? 'online' : 'onsite';
  if (pay === 'online' && !stripeEnabled()) return fail('Le paiement en ligne n’est pas encore disponible.');

  const day = openDays().find((x) => x.date === d.date);
  if (!day || !isTime(d.time)) return fail('Date ou heure invalide.');
  const want = d.barber && d.barber !== 'any' ? d.barber : null;
  if (want && !getBarber(want)) return fail('Coiffeur inconnu');

  await B.expireStale();
  const slot = (await freeSlots(day.date, svc.dur, want ? [want] : day.barbers)).find((s) => s.time === d.time);
  if (!slot) return fail('Ce créneau vient d’être réservé. Merci d’en choisir un autre.', 409);

  const s = toMs(day.date, d.time);
  const base = {
    token: token(), service: svc.id, service_label: svc.label, price_cents: svc.price,
    s, e: s + svc.dur * 60000, name, phone, email, pay_mode: pay,
    status: pay === 'online' ? 'pending_payment' : 'confirmed',
  };
  // « Sans préférence » : on essaie chaque coiffeur libre, au hasard.
  const order = [...slot.barbers].sort(() => Math.random() - 0.5);
  let b = null;
  for (const id of order) { b = await B.insert({ ...base, barber: id }); if (b) break; }
  if (!b) return fail('Ce créneau vient d’être réservé. Merci d’en choisir un autre.', 409);

  const site = origin(request);
  if (pay === 'onsite') {
    await confirmation(b, site);
    return json({ ok: true, token: b.token, status: b.status, barber: b.barber });
  }
  try {
    const cs = await createCheckout({
      amount: b.price_cents, name: `${svc.label} — La Pause Coiffure`, email, token: b.token,
      success: `${site}/rdv.html?t=${b.token}&paid=1`,
      cancel: `${site}/rdv.html?t=${b.token}&cancelled=1`,
    });
    await B.setSession(b.id, cs.id);
    return json({ ok: true, token: b.token, status: b.status, checkout: cs.url });
  } catch (e) {
    await B.markExpired(b.token);
    throw e;
  }
});
