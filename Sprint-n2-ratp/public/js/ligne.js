// js/ligne.js — écran 3 : le plan de la ligne 9 autour de la station, et l'info trafic.
// Données : /api/stations (ordre des 37 stations) et /api/trafic (perturbations PRIM).
import { API, station, sens, TERMINUS, $, cleNom, echapper, lireJson, t, demarrer } from "./commun.js";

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

  // Comme sur la maquette, le train va toujours vers la droite, où est écrit son terminus :
  // sens 2 (vers Mairie de Montreuil) : ordre de la ligne ; sens 1 (vers Pont de Sèvres) : ordre inversé.
  const indices = [];
  for (let i = debut; i <= fin; i++) indices.push(i);
  if (sens === "1") indices.reverse();
  const position = indices.indexOf(ici);   // place de la station actuelle dans l'affichage

  $("terminus-plan").textContent = TERMINUS[sens];

  indices.forEach((i, k) => {
    const li = document.createElement("li");
    li.className = "arret";
    if (i === ici) li.classList.add("ici");
    // À droite de la station actuelle : les stations encore à desservir, en couleur de la ligne
    if (k >= position) li.classList.add("a-venir");
    // Le trait à gauche du point : coloré s'il relie deux stations « à venir »
    if (k > position) li.classList.add("trait-a-venir");
    li.innerHTML = `
      ${i === ici ? `<span class="lecteur-seul">${t("ici")} : </span>` : ""}
      <span class="point" aria-hidden="true"></span>
      <span class="nom">${echapper(stations[i])}</span>`;
    if (i === ici) li.setAttribute("aria-current", "location");
    liste.appendChild(li);
  });
}

// --- La bande d'info trafic ---
function rendreTrafic() {
  const bande = $("bande-trafic");
  $("bande-titre").textContent = t("infoTrafic");
  const etat = trafic && ["normal", "information", "perturbe", "interrompu"].includes(trafic.etat) ? trafic.etat : "normal";
  // Comme sur la maquette finale, rien quand le trafic est normal : la bande n'apparaît qu'en cas de problème
  bande.hidden = erreurTrafic || !trafic || (etat !== "perturbe" && etat !== "interrompu");
  if (bande.hidden) return;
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
