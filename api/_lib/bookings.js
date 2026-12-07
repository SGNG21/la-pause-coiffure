import { sql, bool, DbError } from './db.js';
import { PENDING_MIN } from './config.js';

const COLS = `id::text AS id, token, barber, service, service_label, price_cents, name, phone, email, pay_mode, status, paid, refunded,
  stripe_session, stripe_payment_intent,
  (extract(epoch from starts_at)*1000)::bigint AS s, (extract(epoch from ends_at)*1000)::bigint AS e`;

const norm = (r) => r && {
  ...r,
  price_cents: Number(r.price_cents),
  s: Number(r.s), e: Number(r.e),
  paid: bool(r.paid), refunded: bool(r.refunded),
};

export async function byToken(t) {
  if (!t || typeof t !== 'string' || t.length > 64) return null;
  const [r] = await sql(`SELECT ${COLS} FROM bookings WHERE token = $1`, [t]);
  return norm(r);
}

export async function byId(id) {
  const [r] = await sql(`SELECT ${COLS} FROM bookings WHERE id = $1::bigint`, [id]);
  return norm(r);
}

// Libère les créneaux bloqués par des paiements abandonnés.
export const expireStale = () =>
  sql(`UPDATE bookings SET status = 'expired', updated_at = now()
        WHERE status = 'pending_payment' AND created_at < now() - make_interval(mins => $1::int)`, [PENDING_MIN]);

// Insère une réservation. Renvoie null si le créneau vient d'être pris (contrainte d'exclusion).
export async function insert(b) {
  try {
    const [r] = await sql(
      `INSERT INTO bookings (token, barber, service, service_label, price_cents, starts_at, ends_at, name, phone, email, pay_mode, status)
       VALUES ($1, $2, $3, $4, $5::int, $6::timestamptz, $7::timestamptz, $8, $9, $10, $11, $12)
       RETURNING ${COLS}`,
      [b.token, b.barber, b.service, b.service_label, b.price_cents, new Date(b.s).toISOString(), new Date(b.e).toISOString(),
        b.name, b.phone, b.email, b.pay_mode, b.status],
    );
    return norm(r);
  } catch (e) {
    if (e instanceof DbError && e.code === '23P01') return null;
    throw e;
  }
}

export async function setSession(id, sessionId) {
  await sql(`UPDATE bookings SET stripe_session = $2, updated_at = now() WHERE id = $1::bigint`, [id, sessionId]);
}

// Passe une réservation en « confirmée + payée ». Renvoie la ligne uniquement
// si c'est cet appel qui a fait la transition (évite les doubles e-mails).
export async function markPaid(token, paymentIntent) {
  const [r] = await sql(
    `UPDATE bookings SET status = 'confirmed', paid = true, stripe_payment_intent = $2, updated_at = now()
      WHERE token = $1 AND status IN ('pending_payment', 'expired') RETURNING ${COLS}`,
    [token, paymentIntent || null],
  );
  return norm(r);
}

export async function markExpired(token) {
  await sql(`UPDATE bookings SET status = 'expired', updated_at = now() WHERE token = $1 AND status = 'pending_payment'`, [token]);
}

export async function cancel(id, refunded) {
  const [r] = await sql(
    `UPDATE bookings SET status = 'cancelled', refunded = $2::boolean, updated_at = now()
      WHERE id = $1::bigint AND status IN ('confirmed', 'pending_payment') RETURNING ${COLS}`,
    [id, !!refunded],
  );
  return norm(r);
}

// Déplace un RDV. Renvoie null si le nouveau créneau est déjà pris.
export async function move(id, barber, s, e) {
  try {
    const [r] = await sql(
      `UPDATE bookings SET barber = $2, starts_at = $3::timestamptz, ends_at = $4::timestamptz, updated_at = now()
        WHERE id = $1::bigint AND status = 'confirmed' RETURNING ${COLS}`,
      [id, barber, new Date(s).toISOString(), new Date(e).toISOString()],
    );
    return norm(r);
  } catch (err) {
    if (err instanceof DbError && err.code === '23P01') return null;
    throw err;
  }
}
