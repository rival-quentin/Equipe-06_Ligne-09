// js/station.js — écran 4 : la station (correspondances, sorties, services à proximité).
// Données : /api/station?station=… (jeux ouverts IDFM : lignes de l'arrêt, couleurs, accès).
import { API, station, $, echapper, lireJson, t, demarrer } from "./commun.js";

const TEXTES = {
  fr: { correspondances: "Correspondances", sorties: "Sorties", services: "Services à proximité",
        bus: "Bus", velib: "Vélib'", velos: "vélos", dontElec: "dont {n} élec.", places: "places", fermee: "station fermée",
        aucunService: "Pas de bus ni de Vélib' à moins de 400 m.",
        source: "Données : PRIM, Île-de-France Mobilités, Vélib' Métropole",
        aucuneCorrespondance: "Pas de correspondance métro, RER ou tram.",
        indispo: "Information momentanément indisponible.",
        sortiesPanneaux: "Suivez les panneaux de sortie de la station.",
        },
  en: { correspondances: "Connections", sorties: "Exits", services: "Nearby services",
        bus: "Bus", velib: "Vélib'", velos: "bikes", dontElec: "{n} e-bikes", places: "docks", fermee: "station closed",
        aucunService: "No bus or Vélib' within 400 m.",
        source: "Data: PRIM, Île-de-France Mobilités, Vélib' Métropole",
        aucuneCorrespondance: "No metro, RER or tram connection.",
        indispo: "Information temporarily unavailable.",
        sortiesPanneaux: "Follow the exit signs in the station.",
        },
};

let infos = null;      // réponse de /api/station
let erreur = false;

// Une pastille de ligne : « M 1 », « RER A »… avec la couleur officielle si on l'a
function pastille(ligne) {
  const prefixe = ligne.mode === "metro" ? "M" : ligne.mode === "rer" ? "RER" : ligne.mode === "tram" ? "T" : "";
  const fond = ligne.couleur || "#9aa0b4";      // gris neutre si la couleur est inconnue
  const texte = ligne.texte || "#000000";
  const forme = ligne.mode === "rer" || ligne.mode === "train" ? "carre" : "rond";
  const nomLu = `${ligne.mode === "metro" ? "Métro" : ligne.mode === "rer" ? "RER" : ligne.mode === "tram" ? "Tram" : "Train"} ${ligne.nom}`;
  return `<li class="ligne-corresp" aria-label="${echapper(nomLu)}">
      ${prefixe ? `<span class="prefixe ${ligne.mode}" aria-hidden="true">${prefixe}</span>` : ""}
      <span class="numero ${forme}" style="background:${fond};color:${texte}" aria-hidden="true">${echapper(ligne.nom)}</span>
    </li>`;
}

function rendre() {
  $("titre-correspondances").textContent = t("correspondances");
  $("titre-sorties").textContent = t("sorties");
  $("titre-services").textContent = t("services");

  const corresp = $("correspondances");
  const sorties = $("sorties");
  $("station").textContent = infos ? infos.station : station;

  // Correspondances
  if (!infos || infos.correspondances === null) {
    corresp.innerHTML = `<li class="texte-bloc">${erreur || infos ? t("indispo") : "…"}</li>`;
  } else if (infos.correspondances.length === 0) {
    corresp.innerHTML = `<li class="texte-bloc">${t("aucuneCorrespondance")}</li>`;
  } else {
    corresp.innerHTML = infos.correspondances.map(pastille).join("");
  }

  // Services à proximité : lignes de bus de l'arrêt + stations Vélib' proches (temps réel)
  const proximite = $("proximite");
  const prox = infos && infos.proximite;
  const bus = prox && Array.isArray(prox.bus) ? prox.bus : [];
  const velib = prox && Array.isArray(prox.velib) ? prox.velib : [];
  if (!infos) {
    proximite.innerHTML = `<p class="texte-bloc">${erreur ? t("indispo") : "…"}</p>`;
  } else if (!prox || (prox.bus === null && prox.velib === null)) {
    proximite.innerHTML = `<p class="texte-bloc">${t("indispo")}</p>`;
  } else if (bus.length === 0 && velib.length === 0) {
    proximite.innerHTML = `<p class="texte-bloc">${t("aucunService")}</p>`;
  } else {
    let html = "";
    if (bus.length > 0) {
      html += `<p class="service"><span class="service-nom">${t("bus")}</span>
        <span class="bus-liste">${bus.slice(0, 12).map((n) => `<span class="bus">${echapper(n)}</span>`).join("")}</span></p>`;
    }
    for (const v of velib) {
      const detail = v.ouverte
        ? `<strong>${v.velos}</strong> ${t("velos")}${v.electriques ? ` (${t("dontElec").replace("{n}", v.electriques)})` : ""} · <strong>${v.places}</strong> ${t("places")}`
        : t("fermee");
      html += `<p class="service"><span class="service-nom">${t("velib")}</span>
        <span><span lang="fr">${echapper(v.nom)}</span> · ${v.distance} m<br><span class="service-detail">${detail}</span></span></p>`;
    }
    proximite.innerHTML = html;
  }

  // Sorties : la liste des accès ; sinon, on renvoie vers les panneaux (sans inventer de noms)
  if (infos && Array.isArray(infos.sorties) && infos.sorties.length > 0) {
    sorties.innerHTML = infos.sorties.slice(0, 8).map((nom, i) => {
      // Si le nom commence déjà par son numéro (« 1 - Avenue du Trône »), on le sépare pour ne pas l'écrire deux fois
      const morceaux = nom.match(/^(\d+)\s*[-–:.]\s*(.+)$/);
      const numero = morceaux ? morceaux[1] : i + 1;
      const texte = morceaux ? morceaux[2] : nom;
      return `<li><span class="num-sortie" aria-hidden="true">${numero}</span><span lang="fr">${echapper(texte)}</span></li>`;
    }).join("");
  } else {
    sorties.innerHTML = `<li class="texte-bloc">${infos || erreur ? t("sortiesPanneaux") : "…"}</li>`;
  }
}

async function charger() {
  try {
    const reponse = await fetch(`${API}/station?station=${encodeURIComponent(station)}`);
    const d = await lireJson(reponse);
    if (!reponse.ok || !d) throw new Error();
    infos = {
      station: typeof d.station === "string" ? d.station : station,
      correspondances: Array.isArray(d.correspondances) ? d.correspondances.filter((l) => l && typeof l.nom === "string") : null,
      sorties: Array.isArray(d.sorties) ? d.sorties.filter((s) => typeof s === "string") : null,
      proximite: d.proximite && typeof d.proximite === "object" ? d.proximite : null,
    };
    erreur = false;
  } catch {
    erreur = true;
  }
  rendre();
}

demarrer(TEXTES, rendre);
charger();
setInterval(charger, 60 * 1000);   // toutes les minutes, pour les Vélib' (le reste est gardé 24 h par le serveur)
