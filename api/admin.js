import { createHash, timingSafeEqual } from 'node:crypto';
import { SERVICES, BARBERS, service, barber as getBarber } from './_lib/config.js';
import { sql } from './_lib/db.js';
import { busy, shifts, today } from './_lib/slots.js';
import { toMs, isDate, isTime, addDays } from './_lib/time.js';
import * as B from './_lib/bookings.js';
import { refund } from './_lib/stripe.js';
import { confirmation, cancelled, moved, mailReady, staffInbox, test as mailTest } from './_lib/mail.js';
import { stripeEnabled } from './_lib/stripe.js';
import { json, fail, body, origin, token, handle } from './_lib/http.js';

const h = (s) => createHash('sha256').update(String(s)).digest();

async function authorized(request) {
  const pw = process.env.ADMIN_PASSWORD;
  const given = request.headers.get('x-admin-key') || '';
  const ok = !!pw && timingSafeEqual(h(pw), h(given));
  if (!ok) await new Promise((r) => setTimeout(r, 700)); // freine les essais
  return ok;
}

const iso = (ms) => new Date(ms).toISOString();

async function overlaps(barberId, s, e, excludeId) {
  const occ = await busy(s, e, excludeId);
  return (occ[barberId] || []).some(([a, z]) => a < e && z > s);
}

// GET /api/admin?date=YYYY-MM-DD&days=N  → planning (réservations + blocages)
export const GET = handle(async (request) => {
  if (!(await authorized(request))) return fail('Mot de passe incorrect', 401);
  const q = new URL(request.url).searchParams;
  const date = isDate(q.get('date')) ? q.get('date') : today();
  const n = Math.min(Math.max(Number(q.get('days')) || 1, 1), 14);
  const from = toMs(date, '00:00'), to = toMs(addDays(date, n), '00:00');
  const bookings = await sql(
    `SELECT id::text AS id, token, barber, service_label, price_cents, name, phone, email, pay_mode, status, paid, refunded,
            (extract(epoch from starts_at)*1000)::bigint AS s, (extract(epoch from ends_at)*1000)::bigint AS e
       FROM bookings
      WHERE starts_at >= $1::timestamptz AND starts_at < $2::timestamptz
        AND status IN ('confirmed', 'pending_payment', 'cancelled')
      ORDER BY starts_at`, [iso(from), iso(to)]);
  const blocks = await sql(
    `SELECT id::text AS id, barber, note, (extract(epoch from starts_at)*1000)::bigint AS s, (extract(epoch from ends_at)*1000)::bigint AS e
       FROM blocks WHERE starts_at < $2::timestamptz AND ends_at > $1::timestamptz ORDER BY starts_at`, [iso(from), iso(to)]);
  const days = [];
  for (let i = 0; i < n; i++) {
    const d = addDays(date, i);
    days.push({ date: d, shifts: Object.fromEntries(BARBERS.map((b) => [b.id, shifts(b.id, d)])) });
  }
  return json({
    barbers: BARBERS.map(({ id, name }) => ({ id, name })),
    services: SERVICES.map(({ id, label, price, dur }) => ({ id, label, price, dur })),
    days, bookings, blocks,
    setup: { mail: mailReady(), inbox: staffInbox(), stripe: stripeEnabled(), webhook: !!process.env.STRIPE_WEBHOOK_SECRET },
  });
});

// POST /api/admin { action, ... }
export const POST = handle(async (request) => {
  if (!(await authorized(request))) return fail('Mot de passe incorrect', 401);
  const d = await body(request);
  const site = origin(request);

  if (d.action === 'login') return json({ ok: true });

  if (d.action === 'mail-test') {
    const to = staffInbox();
    if (!mailReady() || !to) return fail('E-mails non configurés (GMAIL_USER / GMAIL_APP_PASSWORD).');
    return (await mailTest(to)) ? json({ ok: true, to }) : fail('Échec de l’envoi : vérifiez le mot de passe d’application Gmail.', 502);
  }

  if (d.action === 'block') {
    if (!isDate(d.date) || !isTime(d.start) || !isTime(d.end) || d.end <= d.start) return fail('Horaires invalides');
    const ids = d.barber === 'all' ? BARBERS.map((b) => b.id) : [d.barber];
    if (!ids.every(getBarber)) return fail('Coiffeur inconnu');
    for (const id of ids) {
      await sql(`INSERT INTO blocks (barber, starts_at, ends_at, note) VALUES ($1, $2::timestamptz, $3::timestamptz, $4)`,
        [id, iso(toMs(d.date, d.start)), iso(toMs(d.date, d.end)), String(d.note || '').slice(0, 120)]);
    }
    return json({ ok: true });
  }

  if (d.action === 'unblock') {
    await sql(`DELETE FROM blocks WHERE id = $1::bigint`, [d.id]);
    return json({ ok: true });
  }

  if (d.action === 'add') {
    const svc = service(d.service);
    if (!svc || !getBarber(d.barber) || !isDate(d.date) || !isTime(d.time)) return fail('Champs invalides');
    const name = String(d.name || '').trim().slice(0, 80);
    if (!name) return fail('Nom requis');
    const s = toMs(d.date, d.time), e = s + svc.dur * 60000;
    if (await overlaps(d.barber, s, e)) return fail('Ce créneau chevauche un autre rendez-vous ou un blocage.', 409);
    const b = await B.insert({
      token: token(), barber: d.barber, service: svc.id, service_label: svc.label, price_cents: svc.price, s, e,
      name, phone: String(d.phone || '').slice(0, 30), email: String(d.email || '').trim().slice(0, 120),
      pay_mode: 'onsite', status: 'confirmed',
    });
    if (!b) return fail('Ce créneau vient d’être pris.', 409);
    if (b.email) await confirmation(b, site);
    return json({ ok: true });
  }

  const b = d.id ? await B.byId(d.id) : null;
  if (!b) return fail('Rendez-vous introuvable', 404);

  if (d.action === 'cancel') {
    let refunded = false;
    if (d.refund && b.paid && b.stripe_payment_intent && !b.refunded) { await refund(b.stripe_payment_intent); refunded = true; }
    const c = await B.cancel(b.id, refunded);
    if (c && c.email && d.notify !== false) await cancelled(c, refunded);
    return json({ ok: true });
  }

  if (d.action === 'move') {
    const to = d.barber || b.barber;
    if (!getBarber(to) || !isDate(d.date) || !isTime(d.time)) return fail('Champs invalides');
    const s = toMs(d.date, d.time), e = s + (b.e - b.s);
    if (await overlaps(to, s, e, b.id)) return fail('Ce créneau chevauche un autre rendez-vous ou un blocage.', 409);
    const m = await B.move(b.id, to, s, e);
    if (!m) return fail('Ce créneau n’est plus disponible.', 409);
    if (m.email) await moved(m, b.s, site);
    return json({ ok: true });
  }

  return fail('Action inconnue');
});
