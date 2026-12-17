// serveur/trafic.js — info trafic de la ligne 9 (côté serveur, la clé PRIM reste ici)
// Source : API PRIM « Messages Info Trafic » (disruptions_bulk v2), qui renvoie toutes les perturbations du réseau.
import { ErreurApi } from "./prim.js";

const URL_TRAFIC = "https://prim.iledefrance-mobilites.fr/marketplace/disruptions_bulk/disruptions/v2";
const ID_LIGNE = "line:IDFM:C01379";   // la ligne 9 dans cette API
let cache = { quand: 0, donnees: null };
const DUREE_CACHE = 60 * 1000;          // l'info trafic change moins vite que les passages : 1 minute

// "20261216T083000" (heure de Paris) -> millisecondes
// Le décalage avec l'heure universelle vaut +1 h en hiver et +2 h en été : on le demande au système.
function lireDate(t) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(String(t || ""));
  if (!m) return null;
  const commeUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  const nomDecalage = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", timeZoneName: "shortOffset" })
    .formatToParts(new Date(commeUtc)).find((p) => p.type === "timeZoneName").value;   // "GMT+1" ou "GMT+2"
  const heures = Number(nomDecalage.replace("GMT", "")) || 0;
  return commeUtc - heures * 3600 * 1000;
}
// Enlève les balises HTML des messages
function texteSimple(html) {
  return String(html || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, " ").trim();
}
// Une perturbation est active si maintenant tombe dans une de ses périodes
function estActive(p, maintenant) {
  const periodes = Array.isArray(p.applicationPeriods) ? p.applicationPeriods : [];
  if (periodes.length === 0) return true;
  return periodes.some((per) => {
    const debut = lireDate(per.begin), fin = lireDate(per.end);
    return (debut === null || debut <= maintenant) && (fin === null || maintenant <= fin);
  });
}

export async function getTrafic(maintenant = Date.now()) {
  if (cache.donnees && maintenant - cache.quand < DUREE_CACHE) return cache.donnees;
  const cleApi = process.env.PRIM_KEY;
  if (!cleApi) throw new ErreurApi("cle_absente", 500);
  let reponse;
  try {
    reponse = await fetch(URL_TRAFIC, { headers: { apikey: cleApi, accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  } catch {
    throw new ErreurApi("api_injoignable", 504);
  }
  if (reponse.status === 401 || reponse.status === 403) throw new ErreurApi("cle_refusee", 502);
  if (reponse.status === 429) throw new ErreurApi("quota_depasse", 503);
  if (!reponse.ok) throw new ErreurApi("api_erreur", 502);
  const brut = await reponse.json();

  // 1. Quelles perturbations touchent la ligne 9 ?
  const ligne = (brut.lines || []).find((l) => l.id === ID_LIGNE);
  const ids = new Set();
  (ligne?.impactedObjects || []).forEach((o) => (o.disruptionIds || []).forEach((id) => ids.add(id)));

  // 2. On garde celles qui sont actives maintenant
  const ordre = { BLOQUANTE: 0, PERTURBEE: 1, INFORMATION: 2 };
  const messages = (brut.disruptions || [])
    .filter((p) => ids.has(p.id) && estActive(p, maintenant))
    .map((p) => ({
      titre: texteSimple(p.title),
      detail: texteSimple(p.message),
      gravite: p.severity || "INFORMATION",   // BLOQUANTE, PERTURBEE ou INFORMATION
      travaux: p.cause === "TRAVAUX",
    }))
    .sort((a, b) => (ordre[a.gravite] ?? 3) - (ordre[b.gravite] ?? 3));

  // 3. Un état global simple pour l'écran
  let etat = "normal";
  if (messages.some((m) => m.gravite === "BLOQUANTE")) etat = "interrompu";
  else if (messages.some((m) => m.gravite === "PERTURBEE")) etat = "perturbe";
  else if (messages.length) etat = "information";

  const donnees = { ligne: "9", etat, messages, misAJour: new Date(maintenant).toISOString() };
  cache = { quand: maintenant, donnees };
  return donnees;
}
