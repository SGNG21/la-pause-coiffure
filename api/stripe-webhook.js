import { verifyWebhook } from './_lib/stripe.js';
import { confirmPayment } from './_lib/flow.js';
import * as B from './_lib/bookings.js';
import { json, fail, origin, handle } from './_lib/http.js';

// POST /api/stripe-webhook — à déclarer dans Stripe (événements checkout.session.*)
export const POST = handle(async (request) => {
  const payload = await request.text();
  if (!verifyWebhook(payload, request.headers.get('stripe-signature'))) return fail('Signature invalide', 400);
  const evt = JSON.parse(payload);
  const s = evt.data?.object || {};
  const token = s.metadata?.token;
  if (!token) return json({ ignored: true });
  if ((evt.type === 'checkout.session.completed' || evt.type === 'checkout.session.async_payment_succeeded') && s.payment_status === 'paid') {
    await confirmPayment(token, s.payment_intent, origin(request));
  } else if (evt.type === 'checkout.session.expired') {
    await B.markExpired(token);
  }
  return json({ received: true });
});
