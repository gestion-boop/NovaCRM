import { SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase';

/**
 * Insertion d'une ligne via PostgREST en suivant la progression RÉELLE de
 * l'envoi du corps de la requête.
 *
 * Pourquoi pas `supabase.from(...).insert(...)` : supabase-js passe par
 * `fetch`, qui n'expose aucun événement de progression d'upload. Pour les
 * messages du chat dont la pièce jointe voyage DANS la ligne (data URL
 * base64 — voir insertConvMessage / insertChannelMedia dans
 * ChatViewSupabase.tsx), l'« upload » est précisément le corps de cette
 * requête d'insertion : un vocal de quelques centaines de Ko part sans
 * qu'on puisse montrer où il en est. `XMLHttpRequest` expose
 * `upload.onprogress` : on refait donc la même requête que supabase-js
 * (même endpoint PostgREST, mêmes en-têtes apikey / Authorization avec le
 * jeton de la session en cours, `Prefer: return=minimal` comme l'insert
 * sans `.select()`), en ne changeant que le transport.
 */

/** Pourcentage entier 0–100 d'un envoi, borné et sans division par zéro. */
export function pourcentageEnvoi(envoye: number, total: number): number {
  if (!Number.isFinite(envoye) || !Number.isFinite(total) || total <= 0) return 0;
  const pct = Math.round((envoye / total) * 100);
  if (pct < 0) return 0;
  if (pct > 100) return 100;
  return pct;
}

export async function insererAvecProgression(
  table: string,
  charge: Record<string, unknown>,
  surProgression: (pourcentage: number) => void,
): Promise<{ error: { message: string } | null }> {
  let jeton = SUPABASE_KEY;
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) jeton = data.session.access_token;
  } catch {
    // Session illisible : on tente quand même avec la clé publique, la
    // réponse de PostgREST dira si l'insertion est refusée.
  }

  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${SUPABASE_URL}/rest/v1/${table}`);
    xhr.setRequestHeader('apikey', SUPABASE_KEY);
    xhr.setRequestHeader('Authorization', `Bearer ${jeton}`);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('Prefer', 'return=minimal');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) surProgression(pourcentageEnvoi(e.loaded, e.total));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        surProgression(100);
        resolve({ error: null });
        return;
      }
      let message = `Erreur ${xhr.status} pendant l'envoi.`;
      try {
        const corps = JSON.parse(xhr.responseText) as { message?: unknown };
        if (typeof corps?.message === 'string' && corps.message) message = corps.message;
      } catch {
        // Corps non JSON : on garde le message générique ci-dessus.
      }
      resolve({ error: { message } });
    };
    xhr.onerror = () => resolve({ error: { message: "Erreur réseau pendant l'envoi." } });
    xhr.onabort = () => resolve({ error: { message: "Envoi interrompu." } });
    xhr.send(JSON.stringify(charge));
  });
}
