// serveur/prim.js
// Toute la logique côté serveur : c'est ici, et seulement ici, qu'on utilise la clé PRIM.
// Ce fichier n'est jamais envoyé au navigateur.

// --- La ligne de l'équipe : métro 9 ---
export const LIGNE = {
  nom: "9",
  idIdfm: "IDFM:C01379",              // identifiant de la ligne dans le référentiel IDFM
  lineRef: "STIF:Line::C01379:",      // le même, au format attendu par l'API Prochains passages
  terminus: { 1: "Pont de Sèvres", 2: "Mairie de Montreuil" },
};

// Les 37 stations dans l'ordre, de Pont de Sèvres (ouest) à Mairie de Montreuil (est).
// L'ordre sert au sélecteur et à savoir dans quel sens va un train.
export const ORDRE_STATIONS = [
  "Pont de Sèvres", "Billancourt", "Marcel Sembat", "Porte de Saint-Cloud", "Exelmans",
  "Michel-Ange - Molitor", "Michel-Ange - Auteuil", "Jasmin", "Ranelagh", "La Muette",
  "Rue de la Pompe", "Trocadéro", "Iéna", "Alma - Marceau", "Franklin D. Roosevelt",
  "Saint-Philippe du Roule", "Miromesnil", "Saint-Augustin", "Havre - Caumartin",
  "Chaussée d'Antin - La Fayette", "Richelieu - Drouot", "Grands Boulevards", "Bonne Nouvelle",
  "Strasbourg - Saint-Denis", "République", "Oberkampf", "Saint-Ambroise", "Voltaire",
  "Charonne", "Rue des Boulets", "Nation", "Buzenval", "Maraîchers", "Porte de Montreuil",
  "Robespierre", "Croix de Chavaux", "Mairie de Montreuil",
];

const URL_PRIM = "https://prim.iledefrance-mobilites.fr/marketplace/stop-monitoring";
// Jeu de données ouvert « Arrêts et lignes associées » (pas besoin de clé)
const URL_ARRETS = "https://data.iledefrance-mobilites.fr/api/explore/v2.1/catalog/datasets/arrets-lignes/records";

// Transforme un nom en « clé » simple pour comparer : "Chaussée d'Antin - La Fayette" -> "chausseedantinlafayette"
export function cle(nom) {
  return String(nom || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "") // enlève les accents
    .toLowerCase().replace(/[^a-z0-9]/g, "");          // garde seulement lettres et chiffres
}

// Une erreur avec un code que le front sait afficher
export class ErreurApi extends Error {
  constructor(code, statut) { super(code); this.code = code; this.statut = statut; }
}

// --- Petite mémoire (cache) pour ne pas appeler les API à chaque affichage ---
const cache = new Map();
async function avecCache(nomCle, dureeMs, fonction) {
  const deja = cache.get(nomCle);
  if (deja && Date.now() - deja.quand < dureeMs) return deja.valeur;
  const valeur = await fonction();
  cache.set(nomCle, { valeur, quand: Date.now() });
  return valeur;
}

// --- 1. La liste des stations de la ligne 9 et leurs identifiants d'arrêt ---
export async function getStations() {
  return avecCache("stations", 24 * 60 * 60 * 1000, async () => {
    const url = `${URL_ARRETS}?where=${encodeURIComponent(`id="${LIGNE.idIdfm}"`)}&limit=100`;
    let reponse;
    try {
      reponse = await fetch(url, { signal: AbortSignal.timeout(8000) });
    } catch {
      throw new ErreurApi("referentiel_injoignable", 502);
    }
    if (!reponse.ok) throw new ErreurApi("referentiel_injoignable", 502);
    const donnees = await reponse.json();

    // Une station peut avoir plusieurs arrêts (un par quai) : on les regroupe par nom.
    const parCle = new Map();
    for (const arret of donnees.results || []) {
      const k = cle(arret.stop_name);
      if (!parCle.has(k)) parCle.set(k, { nom: arret.stop_name, arrets: [] });
      if (!parCle.get(k).arrets.includes(arret.stop_id)) parCle.get(k).arrets.push(arret.stop_id);
    }
    // On remet les stations dans l'ordre de la ligne
    const ordre = ORDRE_STATIONS.map(cle);
    return [...parCle.values()]
      .map((s) => ({ ...s, cle: cle(s.nom), rang: ordre.indexOf(cle(s.nom)) }))
      .sort((a, b) => (a.rang < 0 ? 999 : a.rang) - (b.rang < 0 ? 999 : b.rang));
  });
}

// "IDFM:22088" -> "STIF:StopPoint:Q:22088:"  ;  "IDFM:monomodalStopPlace:58879" -> "STIF:StopArea:SP:58879:"
export function versMonitoringRef(stopId) {
  if (stopId.startsWith("IDFM:monomodalStopPlace:")) {
    return `STIF:StopArea:SP:${stopId.replace("IDFM:monomodalStopPlace:", "")}:`;
  }
  return `STIF:StopPoint:Q:${stopId.replace("IDFM:", "")}:`;
}

// --- 2. Appel à l'API Prochains passages de PRIM pour un arrêt ---
async function appelPrim(monitoringRef) {
  const cleApi = process.env.PRIM_KEY;
  if (!cleApi) throw new ErreurApi("cle_absente", 500);
  const url = `${URL_PRIM}?MonitoringRef=${encodeURIComponent(monitoringRef)}&LineRef=${encodeURIComponent(LIGNE.lineRef)}`;
  let reponse;
  try {
    reponse = await fetch(url, { headers: { apikey: cleApi, accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  } catch {
    throw new ErreurApi("api_injoignable", 504);   // délai dépassé ou réseau coupé
  }
  if (reponse.status === 401 || reponse.status === 403) throw new ErreurApi("cle_refusee", 502);
  if (reponse.status === 429) throw new ErreurApi("quota_depasse", 503);
  if (!reponse.ok) throw new ErreurApi("api_erreur", 502);
  const donnees = await reponse.json();
  return donnees?.Siri?.ServiceDelivery?.StopMonitoringDelivery?.[0]?.MonitoredStopVisit || [];
}

// Lit un champ SIRI qui peut être "texte", {value: "texte"} ou [{value: "texte"}]
function texte(champ) {
  if (champ == null) return "";
  if (Array.isArray(champ)) return texte(champ[0]);
  if (typeof champ === "object") return champ.value ?? "";
  return String(champ);
}

// --- 3. Les prochains passages d'une station, rangés par sens ---
export async function getPassages(nomStation, maintenant = Date.now()) {
  const stations = await getStations();
  const station = stations.find((s) => s.cle === cle(nomStation));
  if (!station) throw new ErreurApi("station_inconnue", 404);

  return avecCache(`passages:${station.cle}`, 20 * 1000, async () => {
    // On interroge chaque arrêt de la station (en parallèle), puis on fusionne
    const listes = await Promise.all(station.arrets.map((id) => appelPrim(versMonitoringRef(id))));
    const vus = new Set();
    const sens = { 1: [], 2: [] };

    for (const visite of listes.flat()) {
      const trajet = visite.MonitoredVehicleJourney || {};
      const appel = trajet.MonitoredCall || {};
      const idCourse = texte(trajet.FramedVehicleJourneyRef?.DatedVehicleJourneyRef) || texte(visite.ItemIdentifier);
      if (idCourse && vus.has(idCourse)) continue;      // même train vu sur deux arrêts : on le garde une fois
      if (idCourse) vus.add(idCourse);

      const destination = texte(trajet.DestinationName) || texte(trajet.DirectionName);
      const heureTexte = appel.ExpectedDepartureTime || appel.ExpectedArrivalTime || appel.AimedDepartureTime || appel.AimedArrivalTime;
      const heure = heureTexte ? new Date(heureTexte).getTime() : NaN;
      if (Number.isNaN(heure)) continue;                // pas d'heure : on ne peut rien afficher
      const minutes = Math.max(0, Math.floor((heure - maintenant) / 60000));
      if (heure < maintenant - 60000) continue;         // train déjà parti

      const statut = String(appel.DepartureStatus || appel.ArrivalStatus || "").toLowerCase();
      const passage = {
        destination,
        minutes,
        heure: new Date(heure).toISOString(),
        aQuai: appel.VehicleAtStop === true,
        supprime: statut === "cancelled",
        retarde: statut === "delayed",
      };
      const leSens = quelSens(destination, station);
      if (leSens === 0) continue;                       // train qui termine ici : on ne l'affiche pas
      sens[leSens].push(passage);
    }
    for (const s of [1, 2]) sens[s].sort((a, b) => a.minutes - b.minutes);

    return {
      ligne: LIGNE.nom,
      station: station.nom,
      sens: {
        1: { terminus: LIGNE.terminus[1], passages: sens[1].slice(0, 4) },
        2: { terminus: LIGNE.terminus[2], passages: sens[2].slice(0, 4) },
      },
      misAJour: new Date(maintenant).toISOString(),
    };
  });
}

// Sens 1 = vers Pont de Sèvres (ouest), sens 2 = vers Mairie de Montreuil (est).
// On compare la place de la destination sur la ligne avec celle de la station.
// Renvoie 0 si le train termine à cette station.
export function quelSens(destination, station) {
  const ordre = ORDRE_STATIONS.map(cle);
  const k = cle(destination);
  let rangDest = k ? ordre.findIndex((o) => k.includes(o) || o.includes(k)) : -1;
  if (rangDest < 0) rangDest = k.includes("sevres") ? 0 : ordre.length - 1;
  if (rangDest === station.rang) return 0;
  return rangDest < station.rang ? 1 : 2;
}
