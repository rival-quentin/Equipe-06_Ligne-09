// js/commun.js — ce qui est commun aux écrans 3 (ligne) et 4 (station) :
// lecture de l'adresse, en-tête (direction + heure), bilingue, info trafic, petits outils.
// (Les écrans quai gardent leur propre fichier quai.js.)

export const API = "/api";   // adresse du serveur de l'équipe
export const TERMINUS = { 1: "Pont de Sèvres", 2: "Mairie de Montreuil" };
const ALTERNANCE = 10 * 1000;   // bilingue : 10 s en français, 10 s en anglais

// --- L'adresse : ?station=Nation&sens=1&langue=alterne|fr|en&kiosque=1 ---
const params = new URLSearchParams(location.search);
export const station = params.get("station") || "Nation";
export const sens = params.get("sens") === "1" ? "1" : "2";   // par défaut : vers Mairie de Montreuil, comme la maquette
const langue = ["fr", "en"].includes(params.get("langue")) ? params.get("langue") : "alterne";
if (params.get("kiosque") === "1") document.body.classList.add("kiosque");
document.body.classList.toggle("grand", params.get("grand") === "1");          // accessibilité : texte agrandi
document.body.classList.toggle("contraste", params.get("contraste") === "1");  // accessibilité : contraste renforcé

export const $ = (id) => document.getElementById(id);

// --- Petits outils ---
export function cleNom(texte) {
  return String(texte || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}
export function echapper(texte) {
  return String(texte).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
export async function lireJson(reponse) {
  const texte = await reponse.text();
  try { return JSON.parse(texte); } catch { return null; }
}

// --- Bilingue ---
// Chaque écran donne ses textes ; ceux-ci sont communs à tous
const TEXTES_COMMUNS = {
  fr: { direction: "Direction", infoTrafic: "Info trafic", normal: "Trafic normal", information: "Trafic normal",
        perturbe: "Trafic perturbé", interrompu: "Trafic interrompu", traficIndispo: "Info trafic indisponible",
        source: "Démonstration · Données : PRIM, Île-de-France Mobilités" },
  en: { direction: "Towards", infoTrafic: "Service status", normal: "Good service", information: "Good service",
        perturbe: "Disrupted service", interrompu: "Service suspended", traficIndispo: "Service status unavailable",
        source: "Demonstration · Data: PRIM, Île-de-France Mobilités" },
};
let textes = TEXTES_COMMUNS;
export let langueAffichee = langue === "en" ? "en" : "fr";

// t("cle") renvoie le texte dans la langue affichée
export function t(cle) {
  return textes[langueAffichee][cle] ?? TEXTES_COMMUNS[langueAffichee][cle] ?? cle;
}

// La langue dépend de l'heure : tous les écrans changent ensemble (même principe que quai.js)
function langueDuMoment() {
  return Math.floor(Date.now() / ALTERNANCE) % 2 === 0 ? "fr" : "en";
}

// --- Démarrage commun : chaque écran donne ses textes et sa fonction d'affichage ---
export function demarrer(textesEcran, rendre) {
  textes = { fr: { ...TEXTES_COMMUNS.fr, ...textesEcran.fr }, en: { ...TEXTES_COMMUNS.en, ...textesEcran.en } };
  if (langue === "alterne") langueAffichee = langueDuMoment();

  const toutRendre = () => {
    document.documentElement.lang = langueAffichee;
    if ($("mot-direction")) $("mot-direction").textContent = t("direction");   // l'écran 4 n'a pas de direction
    if ($("direction")) $("direction").textContent = TERMINUS[sens];
    $("source").textContent = t("source");
    rendre();
  };

  // On attend exactement la prochaine tranche de 10 s pour changer de langue
  function planifier() {
    setTimeout(() => {
      if (langue === "alterne" && langueDuMoment() !== langueAffichee) {
        langueAffichee = langueDuMoment();
        toutRendre();
      }
      planifier();
    }, ALTERNANCE - (Date.now() % ALTERNANCE) + 20);
  }
  planifier();

  // Horloge de l'en-tête (« 10 : 52 »)
  const majHorloge = () => {
    if (!$("horloge")) return;   // l'écran 4 n'a pas d'heure
    $("horloge").textContent = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " : ");
  };
  majHorloge();
  setInterval(majHorloge, 1000);

  toutRendre();
  return toutRendre;
}
