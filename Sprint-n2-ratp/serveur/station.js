// serveur/station.js — les informations de la station pour l'écran 4 : correspondances, sorties, services à proximité.
// Sources : jeux de données ouverts d'Île-de-France Mobilités et de Vélib' Métropole (pas besoin de clé).
// Chaque partie est indépendante : si une source ne répond pas, l'autre s'affiche quand même.
import { getStations, cle, LIGNE, ErreurApi } from "./prim.js";

const ODS = "https://data.iledefrance-mobilites.fr/api/explore/v2.1/catalog/datasets";
const DUREE_CACHE = 24 * 60 * 60 * 1000;   // ces données changent très rarement : 24 h
const cache = new Map();

// Appelle un jeu de données ouvert avec un filtre (« where ») et renvoie la liste des résultats
async function chercher(jeu, where, limite = 100) {
  const url = `${ODS}/${jeu}/records?where=${encodeURIComponent(where)}&limit=${limite}`;
  const reponse = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!reponse.ok) throw new Error(`${jeu} : ${reponse.status}`);
  const donnees = await reponse.json();
  return Array.isArray(donnees.results) ? donnees.results : [];
}

// Lit le premier champ qui existe parmi plusieurs noms possibles (les noms varient selon les jeux)
function champ(objet, ...noms) {
  for (const nom of noms) {
    if (objet && objet[nom] !== undefined && objet[nom] !== null && objet[nom] !== "") return objet[nom];
  }
  return null;
}

// Met un code couleur au format CSS : "FFCD00" -> "#FFCD00"
function couleur(code) {
  const c = String(code || "").replace("#", "").trim();
  return /^[0-9a-f]{6}$/i.test(c) ? `#${c}` : null;
}

// --- 1. Les lignes de l'arrêt : correspondances (métro, RER, train, tram), bus, et position de la station ---
// « Arrêts et lignes associées » donne les lignes par nom d'arrêt (avec la position GPS) ;
// « Référentiel des lignes » donne leurs couleurs.
async function getLignesArret(nomStation) {
  const lignes = await chercher("arrets-lignes", `stop_name="${nomStation.replace(/"/g, "")}"`, 100);

  // La position de la station : la première ligne qui a des coordonnées
  let position = null;
  for (const l of lignes) {
    const lat = Number(champ(l, "stop_lat")), lon = Number(champ(l, "stop_lon"));
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0) { position = { lat, lon }; break; }
  }

  const parId = new Map();
  const bus = new Set();
  for (const l of lignes) {
    const mode = String(champ(l, "mode") || "").toLowerCase();
    const nom = String(champ(l, "shortname", "route_short_name") || "").trim();
    if (!mode || !nom || l.id === LIGNE.idIdfm) continue;   // pas la ligne 9 elle-même
    if (mode.includes("bus")) { bus.add(nom); continue; }    // les bus vont dans « à proximité »
    if (!parId.has(l.id)) parId.set(l.id, { id: l.id, nom, mode });
  }
  const liste = [...parId.values()];

  // Les couleurs officielles des lignes (si le référentiel ne répond pas, on garde les lignes sans couleur)
  if (liste.length > 0) {
    try {
      const ids = liste.map((l) => `"${l.id.replace("IDFM:", "")}"`).join(",");
      const ref = await chercher("referentiel-des-lignes", `id_line in (${ids})`, 100);
      for (const r of ref) {
        const ligne = liste.find((l) => l.id === `IDFM:${r.id_line}`);
        if (!ligne) continue;
        ligne.couleur = couleur(champ(r, "colourweb_hexa"));
        ligne.texte = couleur(champ(r, "textcolourweb_hexa"));
      }
    } catch {
      // pas de couleur : le front affichera une pastille neutre
    }
  }

  // Ordre d'affichage : métro, RER, train, tram ; puis par numéro
    // Dans les données IDFM, le RER s'appelle « RapidTransit » (vérifié sur Nation : RER A)
  const rangMode = (m) => (m.includes("metro") ? 0 : m.includes("rapidtransit") || m.includes("rer") ? 1 : m.includes("train") || m.includes("rail") ? 2 : 3);
  const NOMS_MODES = ["metro", "rer", "train", "tram"];
  const correspondances = liste
    .map((l) => ({ mode: NOMS_MODES[rangMode(l.mode)], nom: l.nom, couleur: l.couleur || null, texte: l.texte || null }))
    .sort((a, b) => NOMS_MODES.indexOf(a.mode) - NOMS_MODES.indexOf(b.mode) || a.nom.localeCompare(b.nom, "fr", { numeric: true }));
  const listeBus = [...bus].sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  return { correspondances, bus: listeBus, position };
}

// --- 3. Les Vélib' à proximité (données ouvertes en temps réel, format GBFS, sans clé) ---
const VELIB = "https://velib-metropole-opendata.smovengo.cloud/opendata/Velib_Metropole";
const RAYON = 400;   // mètres autour de la station
let velibInfos = { quand: 0, stations: null };    // noms et positions : changent rarement (24 h)
let velibEtat = { quand: 0, parId: null };        // vélos et places libres : changent tout le temps (60 s)

// Distance en mètres entre deux points GPS (formule de haversine)
function distance(a, b) {
  const R = 6371000, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function lireVelib(fichier) {
  const reponse = await fetch(`${VELIB}/${fichier}`, { signal: AbortSignal.timeout(8000) });
  if (!reponse.ok) throw new Error(`velib ${reponse.status}`);
  const d = await reponse.json();
  return Array.isArray(d?.data?.stations) ? d.data.stations : [];
}

async function getVelib(position) {
  if (!position) return null;
  const maintenant = Date.now();
  if (!velibInfos.stations || maintenant - velibInfos.quand > DUREE_CACHE) {
    velibInfos = { quand: maintenant, stations: await lireVelib("station_information.json") };
  }
  if (!velibEtat.parId || maintenant - velibEtat.quand > 60 * 1000) {
    const etats = await lireVelib("station_status.json");
    velibEtat = { quand: maintenant, parId: new Map(etats.map((e) => [String(e.station_id), e])) };
  }
  return velibInfos.stations
    .map((s) => ({ s, m: distance(position, { lat: Number(s.lat), lon: Number(s.lon) }) }))
    .filter(({ m }) => Number.isFinite(m) && m <= RAYON)
    .sort((a, b) => a.m - b.m)
    .slice(0, 3)
    .map(({ s, m }) => {
      const e = velibEtat.parId.get(String(s.station_id)) || {};
      // Vélos électriques / mécaniques : GBFS les donne dans num_bikes_available_types
      const types = Array.isArray(e.num_bikes_available_types) ? e.num_bikes_available_types : [];
      const electriques = types.reduce((total, t) => total + (Number(t.ebike) || 0), 0);
      return {
        nom: String(s.name || "Vélib'"),
        distance: Math.round(m / 10) * 10,                 // arrondi à 10 m
        velos: Number(e.num_bikes_available) || 0,
        electriques,
        places: Number(e.num_docks_available) || 0,
        ouverte: e.is_renting !== 0 && e.is_renting !== false,
      };
    });
}

// --- 2. Les sorties : référentiel des arrêts IDFM ---
// arrêt de la ligne 9 (ArR) -> sa zone d'arrêts (ZdA) -> les accès rattachés à cette zone -> leurs noms
async function getSorties(station) {
  const idsArrets = station.arrets.map((id) => String(id).split(":").pop());   // "IDFM:21959" -> "21959"
  const arrets = await chercher("arrets", `arrid in (${idsArrets.map((i) => `"${i}"`).join(",")})`, 20);
  const zones = [...new Set(arrets.map((a) => champ(a, "zdaid", "zda_id")).filter(Boolean))];
  if (zones.length === 0) return [];

  const relations = await chercher("relations-acces", `zdaid in (${zones.map((z) => `"${z}"`).join(",")})`, 100);
  const acces = [...new Set(relations.map((r) => champ(r, "accid", "acc_id")).filter(Boolean))];
  if (acces.length === 0) return [];

  const details = await chercher("acces", `accid in (${acces.map((a) => `"${a}"`).join(",")})`, 100);
  const noms = [...new Set(details.map((d) => champ(d, "accname", "acc_name")).filter(Boolean))];
  return noms.sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
}

// --- Ce que renvoie /api/station ---
export async function getStation(nomDemande) {
  const stations = await getStations();
  const station = stations.find((s) => s.cle === cle(nomDemande));
  if (!station) throw new ErreurApi("station_inconnue", 404);

  // La partie qui change rarement (lignes, sorties) est gardée 24 h ;
  // chaque recherche est indépendante : si l'une échoue, elle vaut null et les autres s'affichent
  let fixe = cache.get(station.cle);
  if (!fixe || Date.now() - fixe.quand > DUREE_CACHE) {
    const erreurs = [];   // pour comprendre ce qui ne répond pas (jamais de clé dedans : ces sources n'en ont pas)
    const [lignes, sorties] = await Promise.all([
      getLignesArret(station.nom).catch((e) => { erreurs.push(`lignes : ${e.message}`); return null; }),
      getSorties(station).catch((e) => { erreurs.push(`sorties : ${e.message}`); return null; }),
    ]);
    fixe = { quand: Date.now(), lignes, sorties, erreurs };
    if (lignes !== null && sorties !== null) cache.set(station.cle, fixe);
  }

  // Les Vélib' changent tout le temps : recalculés à chaque appel (leur état est gardé 60 s)
  const erreurs = [...fixe.erreurs];
  const velib = await getVelib(fixe.lignes?.position).catch((e) => { erreurs.push(`velib : ${e.message}`); return null; });

  return {
    station: station.nom,
    correspondances: fixe.lignes ? fixe.lignes.correspondances : null,
    sorties: fixe.sorties,
    proximite: { bus: fixe.lignes ? fixe.lignes.bus : null, velib },
    misAJour: new Date().toISOString(),
    erreurs,   // vide si tout va bien
  };
}
