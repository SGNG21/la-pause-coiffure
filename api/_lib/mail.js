// Envoi des e-mails depuis le Gmail du salon (SMTP + mot de passe d'application).
// Repli possible sur Brevo. Sans configuration : rien n'est envoyé (journalisé).
import nodemailer from 'nodemailer';
import { SALON_NAME, SALON_ADDRESS, SALON_PHONE, euros, barber } from './config.js';
import { frLong } from './time.js';
import { esc } from './http.js';

let transport = null;
function gmail() {
  const user = process.env.GMAIL_USER, pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) return null;
  transport ||= nodemailer.createTransport({ service: 'gmail', auth: { user, pass: pass.replace(/\s+/g, '') }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000 });
  return transport;
}

export async function send(to, subject, html) {
  const list = [].concat(to).filter(Boolean);
  if (!list.length) return false;
  const g = gmail();
  if (g) {
    try {
      await g.sendMail({ from: { name: SALON_NAME, address: process.env.GMAIL_USER }, to: list, subject, html });
      return true;
    } catch (e) { console.error('Gmail', e.message); return false; }
  }
  const key = process.env.BREVO_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from) { console.log('[mail non envoyé]', subject, list.join(', ')); return false; }
  try {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: from, name: SALON_NAME },
      to: list.map((email) => ({ email })),
      subject,
      htmlContent: html,
    }),
  });
  if (!res.ok) console.error('Brevo', res.status, await res.text());
  return res.ok;
  } catch (e) { console.error('Brevo', e.message); return false; }
}

export const mailReady = () => !!((process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) || (process.env.BREVO_API_KEY && process.env.MAIL_FROM));
export const staffInbox = () => process.env.SALON_EMAIL || process.env.GMAIL_USER || '';
export const test = (to) => send(to, 'Test — e-mails de réservation', wrap('<p>Les e-mails de réservation fonctionnent.</p>'));

const wrap = (inner) => `<div style="background:#111;padding:32px 16px;font-family:Helvetica,Arial,sans-serif;color:#f3eee5">
<div style="max-width:520px;margin:0 auto;background:#201f1d;border:1px solid #3a3833;padding:32px">
<p style="margin:0 0 24px;font-family:Georgia,serif;font-size:22px;color:#dcc091">La Pause Coiffure</p>${inner}
<p style="margin:28px 0 0;font-size:12px;color:#a09a8e">${esc(SALON_ADDRESS)} · ${esc(SALON_PHONE)}</p></div></div>`;

const btn = (href, label) => `<a href="${esc(href)}" style="display:inline-block;background:#c5a675;color:#171206;text-decoration:none;padding:12px 22px;font-size:13px;letter-spacing:.1em;text-transform:uppercase">${esc(label)}</a>`;

function details(b) {
  const row = (k, v) => `<tr><td style="padding:6px 0;color:#a09a8e;font-size:13px">${k}</td><td style="padding:6px 0;text-align:right">${esc(v)}</td></tr>`;
  return `<table style="width:100%;border-collapse:collapse;margin:16px 0">${
    row('Prestation', b.service_label) + row('Date', frLong(b.s)) + row('Coiffeur', barber(b.barber)?.name || b.barber) +
    row('Prix', euros(b.price_cents)) + row('Paiement', b.paid ? 'Payé en ligne' : 'Sur place')}</table>`;
}

const staff = (b) => [staffInbox(), process.env['EMAIL_' + b.barber.toUpperCase()]].filter(Boolean);

export async function confirmation(b, site) {
  const link = `${site}/rdv.html?t=${b.token}`;
  await send(b.email, `Votre rendez-vous du ${frLong(b.s)} est confirmé`, wrap(
    `<p>Bonjour ${esc(b.name)},</p><p>Votre rendez-vous est confirmé :</p>${details(b)}
     <p style="font-size:13px;color:#a09a8e">Annulation gratuite jusqu'à 48 h avant le rendez-vous. Passé ce délai, le rendez-vous peut seulement être déplacé.</p>
     <p>${btn(link, 'Gérer mon rendez-vous')}</p>`));
  await send(staff(b), `Nouveau RDV · ${frLong(b.s)} · ${b.service_label}`, wrap(
    `<p>Nouvelle réservation en ligne :</p>${details(b)}<p>Client : ${esc(b.name)} · ${esc(b.phone)} · ${esc(b.email)}</p>
     <p>${btn(site + '/espace-coiffeur.html', 'Espace coiffeur')}</p>`));
}

export async function moved(b, oldMs, site) {
  const link = `${site}/rdv.html?t=${b.token}`;
  await send(b.email, `Rendez-vous déplacé au ${frLong(b.s)}`, wrap(
    `<p>Bonjour ${esc(b.name)},</p><p>Votre rendez-vous a été déplacé :</p>${details(b)}<p>${btn(link, 'Gérer mon rendez-vous')}</p>`));
  await send(staff(b), `RDV déplacé · ${b.name} · ${frLong(b.s)}`, wrap(
    `<p>Le rendez-vous de ${esc(b.name)} (${esc(b.phone)}) prévu le ${esc(frLong(oldMs))} a été déplacé :</p>${details(b)}`));
}

export async function cancelled(b, refunded) {
  await send(b.email, `Rendez-vous annulé`, wrap(
    `<p>Bonjour ${esc(b.name)},</p><p>Votre rendez-vous du ${esc(frLong(b.s))} (${esc(b.service_label)}) est annulé.</p>
     ${refunded ? '<p>Le remboursement a été lancé ; il apparaîtra sous quelques jours sur votre compte.</p>' : ''}`));
  await send(staff(b), `RDV annulé · ${b.name} · ${frLong(b.s)}`, wrap(
    `<p>Annulation : ${esc(b.name)} (${esc(b.phone)}) — ${esc(b.service_label)} le ${esc(frLong(b.s))}.${refunded ? ' Remboursé.' : ''}</p>`));
}
