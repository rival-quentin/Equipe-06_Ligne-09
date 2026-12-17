// js/station.js — écran 4 : correspondances (métro, RER, tram, bus) et sorties de la station.
// Données : /api/station?station=… (jeux ouverts IDFM : lignes de l'arrêt et autour, couleurs, accès).
import { API, station, $, echapper, lireJson, t, demarrer } from "./commun.js";

const TEXTES = {
  fr: { titre: "Correspondances et sorties", correspondances: "Correspondances", sorties: "Sorties",
        aucuneCorrespondance: "Pas d'autre ligne à cette station.",
        indispo: "Information momentanément indisponible.",
        sortiesPanneaux: "Suivez les panneaux de sortie de la station." },
  en: { titre: "Connections and exits", correspondances: "Connections", sorties: "Exits",
        aucuneCorrespondance: "No other line at this station.",
        indispo: "Information temporarily unavailable.",
        sortiesPanneaux: "Follow the exit signs in the station." },
};

let infos = null;      // réponse de /api/station
let erreur = false;

// --- Les pastilles de lignes ---
// Un numéro de ligne dans sa couleur officielle (gris neutre si la couleur est inconnue)
function numero(ligne, forme) {
  const fond = ligne.couleur || "#9aa0b4";
  const texte = ligne.texte || "#000000";
  return `<span class="numero ${forme}" style="background:${fond};color:${texte}">${echapper(ligne.nom)}</span>`;
}

// Une rangée : le logo du mode (M, RER, T, Train, Bus) puis les numéros des lignes
const MODES = [
  { mode: "metro", logo: "M", classe: "logo-rond", forme: "rond", lu: "Métro" },
  { mode: "rer", logo: "RER", classe: "logo-carre", forme: "carre", lu: "RER" },
  { mode: "train", logo: "Train", classe: "logo-carre", forme: "carre", lu: "Train" },
  { mode: "tram", logo: "T", classe: "logo-carre", forme: "carre", lu: "Tram" },
];
function rangee(logo, classe, lu, contenu) {
  return `<div class="rangee" role="group" aria-label="${echapper(lu)}">
      <span class="logo ${classe}" aria-hidden="true">${logo}</span>
      <div class="numeros">${contenu}</div>
    </div>`;
}

// --- Les noms de sorties : les données abrègent (« av. Dorian », « bd Diderot ») ; on écrit en entier, comme la maquette ---
const ABREVIATIONS = [[/^av\.\s*/i, "Avenue "], [/^bd\.?\s+/i, "Boulevard "], [/^r\.\s*/i, "Rue "], [/^pl\.\s*/i, "Place "], [/^fg\.?\s+/i, "Faubourg "], [/^q\.\s*/i, "Quai "]];
function nomComplet(nom) {
  let texte = String(nom).trim();
  for (const [abrege, complet] of ABREVIATIONS) texte = texte.replace(abrege, complet);
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

function rendre() {
  $("titre-ecran").textContent = t("titre");
  $("titre-correspondances").textContent = t("correspondances");
  $("titre-sorties").textContent = t("sorties");
  $("station").textContent = infos ? infos.station : station;   // lu par les lecteurs d'écran

  // Correspondances : une rangée par mode, puis les bus
  const corresp = $("correspondances");
  if (!infos || (infos.correspondances === null && infos.bus === null)) {
    corresp.innerHTML = `<p class="texte-bloc">${erreur || infos ? t("indispo") : "…"}</p>`;
  } else {
    const lignes = infos.correspondances || [];
    const bus = infos.bus || [];
    let html = "";
    for (const m of MODES) {
      const duMode = lignes.filter((l) => l.mode === m.mode);
      if (duMode.length) html += rangee(m.logo, m.classe, `${m.lu} ${duMode.map((l) => l.nom).join(", ")}`, duMode.map((l) => numero(l, m.forme)).join(""));
    }
    if (bus.length) html += rangee("Bus", "logo-carre", `Bus ${bus.map((l) => l.nom).join(", ")}`, bus.slice(0, 14).map((l) => numero(l, "pilule")).join(""));
    corresp.innerHTML = html || `<p class="texte-bloc">${t("aucuneCorrespondance")}</p>`;
  }

  // Sorties : numéro officiel dans un carré, puis le nom (on n'invente ni numéro ni nom)
  const sorties = $("sorties");
  if (infos && Array.isArray(infos.sorties) && infos.sorties.length > 0) {
    sorties.innerHTML = infos.sorties.slice(0, 8).map((s) => `
      <li>${s.numero ? `<span class="num-sortie" aria-hidden="true">${s.numero}</span>` : `<span class="num-sortie vide" aria-hidden="true"></span>`}
        <span lang="fr">${s.numero ? `<span class="lecteur-seul">Sortie ${s.numero} : </span>` : ""}${echapper(nomComplet(s.nom))}</span></li>`).join("");
  } else {
    sorties.innerHTML = `<li class="texte-bloc">${infos || erreur ? t("sortiesPanneaux") : "…"}</li>`;
  }
}

// --- Appel au serveur ---
async function charger() {
  try {
    const reponse = await fetch(`${API}/station?station=${encodeURIComponent(station)}`);
    const d = await lireJson(reponse);
    if (!reponse.ok || !d) throw new Error();
    const lignesValides = (liste) => (Array.isArray(liste) ? liste.filter((l) => l && typeof l.nom === "string") : null);
    infos = {
      station: typeof d.station === "string" ? d.station : station,
      correspondances: lignesValides(d.correspondances),
      bus: lignesValides(d.bus),
      // chaque sortie : { numero, nom } (on accepte aussi un simple texte)
      sorties: Array.isArray(d.sorties)
        ? d.sorties.map((s) => (typeof s === "string" ? { numero: null, nom: s } : s)).filter((s) => s && typeof s.nom === "string")
        : null,
    };
    erreur = false;
  } catch {
    erreur = true;
  }
  rendre();
}

demarrer(TEXTES, rendre);
charger();
setInterval(charger, 60 * 60 * 1000);   // ces informations changent très rarement : toutes les heures
