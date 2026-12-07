import * as B from './bookings.js';
import { DbError } from './db.js';
import { getSession, refund } from './stripe.js';
import { confirmation, send } from './mail.js';
import { CANCEL_HOURS } from './config.js';

// Confirme un paiement Stripe (appelé par le webhook ou au retour du client).
export async function confirmPayment(token, paymentIntent, site) {
  try {
    const b = await B.markPaid(token, paymentIntent);
    if (b) await confirmation(b, site);
    return b;
  } catch (e) {
    // Paiement arrivé après expiration et créneau repris entre-temps : on rembourse.
    if (e instanceof DbError && e.code === '23P01') {
      const b = await B.byToken(token);
      if (paymentIntent) await refund(paymentIntent).catch((err) => console.error(err));
      if (b) await send(b.email, 'Créneau indisponible — paiement remboursé',
        `<p>Bonjour ${b.name},</p><p>Le paiement est arrivé après l'expiration de la réservation et le créneau a été pris entre-temps. Vous avez été intégralement remboursé. Merci de choisir un nouveau créneau sur notre site.</p>`);
      return null;
    }
    throw e;
  }
}

// Vérifie directement auprès de Stripe (si le webhook n'est pas encore passé).
export async function syncPending(b, site) {
  if (!b || b.status === 'confirmed' || !b.stripe_session || !process.env.STRIPE_SECRET_KEY) return b;
  const s = await getSession(b.stripe_session);
  if (s.payment_status === 'paid') return (await confirmPayment(b.token, s.payment_intent, site)) || (await B.byToken(b.token));
  return b;
}

export const canCancel = (b) => b.status === 'confirmed' && b.s - Date.now() >= CANCEL_HOURS * 3600000;
export const canMove = (b) => b.status === 'confirmed' && b.s > Date.now();

// Vue publique d'une réservation (sans données internes).
export const publicView = (b) => ({
  service: b.service, service_label: b.service_label, barber: b.barber, price_cents: b.price_cents,
  start: b.s, end: b.e, name: b.name, status: b.status, paid: b.paid, refunded: b.refunded,
  pay_mode: b.pay_mode, can_cancel: canCancel(b), can_move: canMove(b),
});
