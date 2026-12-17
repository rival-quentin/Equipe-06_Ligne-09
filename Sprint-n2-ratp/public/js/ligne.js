// js/ligne.js — écran 3 : le plan de la ligne 9 autour de la station, et l'info trafic.
// Données : /api/stations (ordre des 37 stations) et /api/trafic (perturbations PRIM).
import { API, station, sens, $, cleNom, echapper, lireJson, t, langueAffichee, demarrer } from "./commun.js";

const AUTOUR = 3;   // on montre 3 stations avant et 3 après la station actuelle (7 en tout)

const TEXTES = {
  fr: { ici: "vous êtes ici", stationsIndispo: "Le plan de la ligne est momentanément indisponible.", stationInconnue: "Station inconnue sur la ligne 9." },
  en: { ici: "you are here", stationsIndispo: "The line map is temporarily unavailable.", stationInconnue: "Unknown station on line 9." },
};

let stations = null;    // les 37 noms, dans l'ordre de Pont de Sèvres à Mairie de Montreuil
let erreurStations = false;
let trafic = null;      // { etat, messages }
let erreurTrafic = false;

// --- Le plan ---
function rendrePlan() {
  const liste = $("stations");
  liste.innerHTML = "";
  if (erreurStations || !stations) {
    $("message").textContent = erreurStations ? t("stationsIndispo") : "…";
    $("message").hidden = false;
    return;
  }
  const ici = stations.findIndex((nom) => cleNom(nom) === cleNom(station));
  if (ici < 0) { $("message").textContent = t("stationInconnue"); $("message").hidden = false; return; }
  $("message").hidden = true;

  // La fenêtre de 7 stations, décalée au bord de la ligne si on est près d'un terminus
  let debut = Math.max(0, ici - AUTOUR);
  const fin = Math.min(stations.length - 1, debut + AUTOUR * 2);
  debut = Math.max(0, fin - AUTOUR * 2);

  // sens 1 = vers Pont de Sèvres (à gauche) ; sens 2 = vers Mairie de Montreuil (à droite).
  // Les stations qui restent à desservir dans le sens du train sont en couleur de la ligne.
  for (let i = debut; i <= fin; i++) {
    const li = document.createElement("li");
    li.className = "arret";
    if (i === ici) li.classList.add("ici");
    const aVenir = sens === "2" ? i >= ici : i <= ici;
    if (aVenir) li.classList.add("a-venir");
    // Le trait à gauche du point : coloré si les deux stations qu'il relie sont « à venir »
    const traitAVenir = sens === "2" ? i > ici : i <= ici;
    if (i > debut && traitAVenir) li.classList.add("trait-a-venir");
    li.innerHTML = `
      ${i === ici ? `<span class="etiquette-ici">${t("ici")}</span>` : ""}
      <span class="point" aria-hidden="true"></span>
      <span class="nom">${echapper(stations[i])}</span>`;
    if (i === ici) li.setAttribute("aria-current", "location");
    liste.appendChild(li);
  }
}

// --- La bande d'info trafic ---
function rendreTrafic() {
  const bande = $("bande-trafic");
  $("bande-titre").textContent = t("infoTrafic");
  if (erreurTrafic || !trafic) {
    bande.className = "bande-trafic";
    $("bande-etat").textContent = erreurTrafic ? t("traficIndispo") : "…";
    $("bande-etat").lang = langueAffichee;
    return;
  }
  const etat = ["normal", "information", "perturbe", "interrompu"].includes(trafic.etat) ? trafic.etat : "normal";
  bande.className = "bande-trafic " + etat;
  const premier = trafic.messages[0];
  let texte = premier && (etat === "perturbe" || etat === "interrompu") ? premier.detail || premier.titre || "" : "";
  if (texte.length > 160) texte = texte.slice(0, 157).trimEnd() + "…";
  // L'état est traduit ; le texte de PRIM reste en français
  $("bande-etat").innerHTML = `${echapper(t(etat))}${texte ? ` — <span lang="fr">${echapper(texte)}</span>` : ""}`;
}

function rendre() {
  rendrePlan();
  rendreTrafic();
}

// --- Appels au serveur ---
async function chargerStations() {
  try {
    const reponse = await fetch(`${API}/stations`);
    const d = await lireJson(reponse);
    if (!reponse.ok || !d || !Array.isArray(d.stations) || d.stations.length === 0) throw new Error();
    stations = d.stations.filter((nom) => typeof nom === "string");
    erreurStations = false;
    // Les noms des terminus viennent aussi des données
    $("terminus-gauche").textContent = stations[0];
    $("terminus-droite").textContent = stations[stations.length - 1];
  } catch {
    erreurStations = true;
  }
  rendrePlan();
}

async function chargerTrafic() {
  try {
    const reponse = await fetch(`${API}/trafic`);
    const d = await lireJson(reponse);
    if (!reponse.ok || !d) throw new Error();
    trafic = { etat: d.etat, messages: Array.isArray(d.messages) ? d.messages.filter((m) => m && typeof m === "object") : [] };
    erreurTrafic = false;
  } catch {
    erreurTrafic = true;
  }
  rendreTrafic();
}

demarrer(TEXTES, rendre);
chargerStations();
chargerTrafic();
setInterval(chargerTrafic, 60 * 1000);          // l'info trafic : toutes les minutes
setInterval(chargerStations, 60 * 60 * 1000);   // la liste des stations change très rarement : toutes les heures
