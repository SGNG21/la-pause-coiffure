// Accès Postgres (Neon) via son endpoint HTTP « SQL over HTTP ».
// Aucune dépendance : un simple fetch par requête.

export class DbError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

function endpoint() {
  const cs = process.env.DATABASE_URL;
  if (!cs) throw new DbError('DATABASE_URL manquant', 'config');
  const host = new URL(cs).hostname;
  // DB_HTTP_URL permet de pointer vers un serveur de test local.
  return { cs, url: process.env.DB_HTTP_URL || `https://${host}/sql` };
}

// Renvoie un tableau d'objets ; toutes les valeurs sont du texte (ou null).
export async function sql(query, params = []) {
  const { cs, url } = endpoint();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Neon-Connection-String': cs,
      'Neon-Raw-Text-Output': 'true',
      'Neon-Array-Mode': 'false',
    },
    body: JSON.stringify({ query, params: params.map((p) => (p === null || p === undefined ? null : String(p))) }),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { throw new DbError('Réponse base invalide: ' + text.slice(0, 200), 'http'); }
  if (!res.ok) throw new DbError(data.message || 'Erreur base', data.code || String(res.status));
  return data.rows || [];
}

export const bool = (v) => v === true || v === 't' || v === 'true';
