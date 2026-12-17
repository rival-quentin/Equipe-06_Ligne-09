// serveur/station.js — les informations de la station pour l'écran 4 : correspondances (métro, RER, tram, bus) et sorties.
// Sources : jeux de données ouverts d'Île-de-France Mobilités (pas besoin de clé).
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

// --- 1. Les lignes de l'arrêt : correspondances (métro, RER, train, tram) et bus proches ---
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
  const bus = new Map();
  for (const l of lignes) {
    const mode = String(champ(l, "mode") || "").toLowerCase();
    const nom = String(champ(l, "shortname", "route_short_name") || "").trim();
    if (!mode || !nom || l.id === LIGNE.idIdfm) continue;   // pas la ligne 9 elle-même
    if (mode.includes("bus")) { bus.set(l.id, { id: l.id, nom }); continue; }
    if (!parId.has(l.id)) parId.set(l.id, { id: l.id, nom, mode });
  }

  // Les arrêts de bus autour de la station ont souvent un autre nom (« Nation - Trône », « Nation - Diderot »…) :
  // on cherche donc les bus par position, à moins de 250 m de la station
  if (position) {
    try {
      const proches = await chercher("arrets-lignes",
        `within_distance(pointgeo, geom'POINT(${position.lon} ${position.lat})', 250m) and mode="Bus"`, 100);
      for (const l of proches) {
        const nom = String(champ(l, "shortname", "route_short_name") || "").trim();
        if (nom && !bus.has(l.id)) bus.set(l.id, { id: l.id, nom });
      }
    } catch {
      // on garde les bus trouvés par le nom de l'arrêt
    }
  }
  const liste = [...parId.values()];
  const listeBusObjets = [...bus.values()];

  // Les couleurs officielles des lignes, bus compris (si le référentiel ne répond pas, on garde les lignes sans couleur)
  const toutes = [...liste, ...listeBusObjets];
  if (toutes.length > 0) {
    try {
      const ids = toutes.map((l) => `"${l.id.replace("IDFM:", "")}"`).join(",");
      const ref = await chercher("referentiel-des-lignes", `id_line in (${ids})`, 100);
      for (const r of ref) {
        const ligne = toutes.find((l) => l.id === `IDFM:${r.id_line}`);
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
  // Bus : d'abord les lignes de jour (numéros), puis les Noctilien (N…)
  // Une même ligne peut avoir deux identifiants : on garde un seul bus par numéro, de préférence avec sa couleur
  const parNom = new Map();
  for (const b of listeBusObjets) {
    const deja = parNom.get(b.nom);
    if (!deja || (!deja.couleur && b.couleur)) parNom.set(b.nom, b);
  }
  const listeBus = [...parNom.values()]
    .map((b) => ({ nom: b.nom, couleur: b.couleur || null, texte: b.texte || null }))
    .sort((a, b) => (a.nom.startsWith("N") - b.nom.startsWith("N")) || a.nom.localeCompare(b.nom, "fr", { numeric: true }));
  return { correspondances, bus: listeBus, position };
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
  // accshortname = le numéro officiel de la sortie (1, 2, 3… comme sur les panneaux) ; accisexit = c'est bien une sortie
  const sorties = details
    .filter((d) => String(champ(d, "accisexit")) !== "false")
    .map((d) => ({ numero: Number(champ(d, "accshortname")) || null, nom: String(champ(d, "accname", "acc_name") || "").trim() }))
    .filter((d) => d.nom);
  const uniques = [...new Map(sorties.map((d) => [`${d.numero}-${d.nom}`, d])).values()];
  return uniques.sort((a, b) => (a.numero ?? 99) - (b.numero ?? 99) || a.nom.localeCompare(b.nom, "fr"));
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

  return {
    station: station.nom,
    correspondances: fixe.lignes ? fixe.lignes.correspondances : null,
    bus: fixe.lignes ? fixe.lignes.bus : null,
    sorties: fixe.sorties,
    misAJour: new Date().toISOString(),
    erreurs: fixe.erreurs,   // vide si tout va bien
  };
}
