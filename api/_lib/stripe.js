// Stripe sans SDK : Checkout, lecture de session, remboursement, webhooks.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const stripeEnabled = () => !!process.env.STRIPE_SECRET_KEY;

function form(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, key, out); else out.append(key, String(v));
  }
  return out;
}

async function call(method, path, params) {
  const res = await fetch('https://api.stripe.com/v1' + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + process.env.STRIPE_SECRET_KEY,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params ? form(params) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error('Stripe: ' + (data.error?.message || res.status));
  return data;
}

export const createCheckout = ({ amount, name, email, token, success, cancel }) =>
  call('POST', '/checkout/sessions', {
    mode: 'payment',
    customer_email: email,
    locale: 'fr',
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    line_items: { 0: { quantity: 1, price_data: { currency: 'eur', unit_amount: amount, product_data: { name } } } },
    metadata: { token },
    payment_intent_data: { metadata: { token } },
    success_url: success,
    cancel_url: cancel,
  });

export const getSession = (id) => call('GET', '/checkout/sessions/' + encodeURIComponent(id));
export const refund = (paymentIntent) => call('POST', '/refunds', { payment_intent: paymentIntent });

// Vérifie l'en-tête Stripe-Signature (t=…,v1=…) d'un webhook.
export function verifyWebhook(payload, header) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const items = Object.fromEntries(header.split(',').map((p) => p.split('=')).filter((p) => p.length === 2 && p[0] === 't'));
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  const t = Number(items.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > 600) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex');
  return sigs.some((s) => s.length === expected.length && timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}
