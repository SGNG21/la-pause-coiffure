export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export const fail = (message, status = 400) => json({ error: message }, status);

export async function body(request) {
  try { return await request.json(); } catch { return {}; }
}

export const origin = (request) => process.env.SITE_URL || new URL(request.url).origin;

export function token() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Buffer.from(b).toString('base64url');
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Enveloppe chaque handler : erreurs → JSON 500 lisible, sans fuite de détails.
export const handle = (fn) => async (request) => {
  try { return await fn(request); } catch (e) {
    console.error(e);
    return fail('Erreur serveur, réessayez dans un instant.', 500);
  }
};
