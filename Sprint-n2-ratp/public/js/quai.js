// js/quai.js — l'écran de quai côté navigateur (écrans 1 et 2).
// Il n'appelle JAMAIS PRIM directement : il appelle notre serveur (/api/...), qui détient la clé.
//
// Organisation du fichier :
//   1. Réglages et textes (français / anglais)
//   2. Lecture des paramètres de l'adresse
//   3. Mise en forme des données reçues (normaliser)
//   4. Affichage (rendrePassages, rendreTrafic, rendreTextes)
//   5. Appels au serveur (charger, chargerTrafic, chargerStations)
//   6. Réglages de l'écran et démarrage

// ---------- 1. Réglages et textes ----------

// Adresse du serveur de l'équipe. Si le back est servi ailleurs, on change seulement cette ligne
// (ex. "https://notre-projet.vercel.app/api").
const API = "/api";
const RAFRAICHISSEMENT = 30 * 1000;      // on redemande les passages toutes les 30 secondes
const RAFRAICHISSEMENT_TRAFIC = 60 * 1000;
const ALTERNANCE = 10 * 1000;            // bilingue : on change de langue toutes les 10 secondes
const NB_TRAINS = 2;                     // comme sur les panneaux de quai RATP : les 2 prochains trains
// Au-delà de 2 minutes sans nouvelles données, on n'affiche plus de temps d'attente :
// un « 1 min » calculé sur de vieilles données serait faux (le problème décrit dans le kick-off).
const PEREMPTION = 2 * 60 * 1000;
const TERMINUS = { 1: "Pont de Sèvres", 2: "Mairie de Montreuil" };

// Tous les textes de l'écran, dans les deux langues. {x} est remplacé par une valeur.
const TEXTES = {
  fr: {
    direction: "Direction",
    rang: ["1er métro", "2ème métro"],
    min: "min",
    aQuai: "À quai",
    approche: "À l'approche",
    supprime: "Supprimé",
    retarde: "Retardé",
    jusqua: "Jusqu'à {d}",
    aucun: "Aucun train annoncé pour le moment dans cette direction.",
    terminus: "{s} est le terminus : les trains de cette direction terminent ici.",
    infoTrafic: "Infos pratiques",
    normal: "Trafic normal",
    information: "Trafic normal",
    perturbe: "Trafic perturbé",
    interrompu: "Trafic interrompu",
    aucunePerturbation: "Aucune perturbation sur la ligne 9",
    traficIndispo: "Info trafic indisponible",
    consultez: "Consultez les annonces en station.",
    maj: "Passages mis à jour à {h}",
    dernieres: " Dernières informations reçues à {h}.",
    chargement: "Chargement des prochains passages…",
    source: "Démonstration · Données : PRIM, Île-de-France Mobilités",
    erreurs: {
      cle_absente: "Service indisponible : configuration du serveur incomplète.",
      cle_refusee: "Service indisponible : accès aux données refusé.",
      quota_depasse: "Trop de demandes pour le moment, nouvel essai dans quelques secondes.",
      api_injoignable: "Les informations en temps réel ne répondent pas.",
      api_erreur: "Les informations en temps réel sont momentanément indisponibles.",
      referentiel_injoignable: "La liste des stations est momentanément indisponible.",
      station_inconnue: "Station inconnue sur la ligne 9.",
      reseau: "Connexion perdue.",
    },
  },
  en: {
    direction: "Towards",
    rang: ["1st train", "2nd train"],
    min: "min",
    aQuai: "At platform",
    approche: "Arriving",
    supprime: "Cancelled",
    retarde: "Delayed",
    jusqua: "To {d}",
    aucun: "No train announced in this direction at the moment.",
    terminus: "{s} is the terminus: trains in this direction end here.",
    infoTrafic: "Travel information",
    normal: "Good service",
    information: "Good service",
    perturbe: "Disrupted service",
    interrompu: "Service suspended",
    aucunePerturbation: "No disruption on line 9",
    traficIndispo: "Service status unavailable",
    consultez: "Please listen to station announcements.",
    maj: "Updated at {h}",
    dernieres: " Last update received at {h}.",
    chargement: "Loading next trains…",
    source: "Demonstration · Data: PRIM, Île-de-France Mobilités",
    erreurs: {
      cle_absente: "Service unavailable: server configuration incomplete.",
      cle_refusee: "Service unavailable: data access denied.",
      quota_depasse: "Too many requests, retrying in a few seconds.",
      api_injoignable: "Real-time information is not responding.",
      api_erreur: "Real-time information is temporarily unavailable.",
      referentiel_injoignable: "The station list is temporarily unavailable.",
      station_inconnue: "Unknown station on line 9.",
      reseau: "Connection lost.",
    },
  },
};

// ---------- 2. Paramètres de l'adresse ----------
// ?station=Nation&sens=1&langue=alterne|fr|en&grand=1&contraste=1&kiosque=1
const params = new URLSearchParams(location.search);
let station = params.get("station") || "Nation";
let sens = params.get("sens") === "2" ? "2" : "1";
let langue = ["fr", "en"].includes(params.get("langue")) ? params.get("langue") : "alterne";
if (params.get("kiosque") === "1") document.body.classList.add("kiosque");
document.body.classList.toggle("grand", params.get("grand") === "1");          // accessibilité : texte agrandi
document.body.classList.toggle("contraste", params.get("contraste") === "1");  // accessibilité : contraste renforcé

const $ = (id) => document.getElementById(id);

// L'état de l'écran : tout ce qu'on affiche part de ces variables
let passagesDonnees = null;   // dernières données de passages reçues (normalisées)
let recuesA = 0;              // quand on les a reçues (horloge de l'écran)
let erreurPassages = null;    // code d'erreur du dernier appel, ou null si tout va bien
let traficDonnees = null;     // dernière info trafic reçue
let erreurTrafic = false;
let langueAffichee = langue === "en" ? "en" : "fr";

// Renvoie le texte dans la langue affichée, avec les {x} remplacés
function t(cle, valeurs = {}) {
  const texte = TEXTES[langueAffichee][cle];
  if (typeof texte !== "string") return texte;
  return texte.replace(/\{(\w+)\}/g, (_, nom) => valeurs[nom] ?? "");
}

// ---------- 3. Mise en forme des données (les données qui manquent ne cassent rien) ----------

// Renvoie la date en millisecondes, ou null si l'heure est absente ou illisible
function enMs(heure) {
  const ms = new Date(heure).getTime();
  return Number.isFinite(ms) ? ms : null;
}
function minutesRestantes(ms) {
  return Math.max(0, Math.floor((ms - Date.now()) / 60000));
}
function heureFr(ms, avecSecondes = false) {
  const options = { hour: "2-digit", minute: "2-digit" };
  if (avecSecondes) options.second = "2-digit";
  return new Date(ms).toLocaleTimeString("fr-FR", options);
}
// Compare deux noms sans tenir compte des accents, majuscules et tirets
function cleNom(texte) {
  return String(texte || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}
// Évite d'injecter du HTML venant de l'API
function echapper(texte) {
  return String(texte).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Remet les données du serveur dans une forme sûre : chaque champ manquant reçoit une valeur par défaut.
// Si le serveur de l'équipe change le format, c'est uniquement cette fonction qu'on adapte.
function normaliser(brut) {
  const d = brut && typeof brut === "object" ? brut : {};
  const sensBruts = d.sens && typeof d.sens === "object" ? d.sens : {};
  const lireSens = (n) => {
    const s = sensBruts[n] && typeof sensBruts[n] === "object" ? sensBruts[n] : {};
    const liste = Array.isArray(s.passages) ? s.passages : [];
    return {
      terminus: typeof s.terminus === "string" && s.terminus.trim() ? s.terminus : TERMINUS[n],
      passages: liste
        .filter((p) => p && typeof p === "object")
        .map((p) => ({
          ms: enMs(p.heure),
          destination: typeof p.destination === "string" && p.destination.trim() ? p.destination : null,
          aQuai: p.aQuai === true,
          supprime: p.supprime === true,
          retarde: p.retarde === true,
        }))
        .filter((p) => p.ms !== null)            // un train sans heure ne peut pas être affiché
        .sort((a, b) => a.ms - b.ms),            // au cas où ils arrivent dans le désordre
    };
  };
  return {
    station: typeof d.station === "string" && d.station.trim() ? d.station : station,
    misAJour: enMs(d.misAJour),
    sens: { 1: lireSens("1"), 2: lireSens("2") },
  };
}

// ---------- 4. Affichage ----------

function montrerMessage(texte) { $("message").textContent = texte; $("message").hidden = false; }
function cacherMessage() { $("message").hidden = true; }

// Les passages (partie bleue). Appelée à chaque nouvelle donnée, toutes les 15 s et à chaque changement de langue.
function rendrePassages() {
  const liste = $("passages");
  const donneesValables = passagesDonnees && Date.now() - recuesA < PEREMPTION;

  // Pas de données, ou données trop vieilles : aucun temps d'attente affiché
  if (!donneesValables) {
    $("direction").textContent = TERMINUS[sens];
    $("station").textContent = passagesDonnees ? passagesDonnees.station : station;
    liste.innerHTML = "";
    $("maj").textContent = "";
    montrerMessage(erreurPassages ? t("erreurs")[erreurPassages] || t("erreurs").api_erreur : t("chargement"));
    return;
  }

  const blocSens = passagesDonnees.sens[sens];
  $("direction").textContent = blocSens.terminus;
  $("station").textContent = passagesDonnees.station;
  $("station").classList.toggle("long", passagesDonnees.station.length > 14);   // nom long : texte plus petit (voir quai.css)
  document.title = `${passagesDonnees.station} · Ligne 9 · Direction ${blocSens.terminus}`;

  const passages = blocSens.passages.filter((p) => p.ms > Date.now() - 60000);
  liste.innerHTML = "";
  passages.slice(0, NB_TRAINS).forEach((p, i) => {
    const li = document.createElement("li");
    li.className = "passage";
    const min = minutesRestantes(p.ms);

    // Le temps : supprimé, à quai, à l'approche ou X min
    let temps, classeTexte = " texte";
    if (p.supprime) { temps = t("supprime"); li.classList.add("supprime"); }
    else if (p.aQuai) { temps = t("aQuai"); }
    else if (min === 0) { temps = t("approche"); }
    else { temps = `${min}<small>${t("min")}</small>`; classeTexte = ""; }

    // Si le train s'arrête avant le terminus (mission courte), on l'écrit
    const autreDest = p.destination && cleNom(p.destination) !== cleNom(blocSens.terminus)
      ? `<span class="dest-diff">${echapper(t("jusqua", { d: p.destination }))}</span>` : "";

    li.innerHTML = `
      <span class="rang">${t("rang")[i]}</span>
      <span class="temps${classeTexte}">${temps}</span>
      ${autreDest}
      ${p.retarde ? `<span class="etiquette">${t("retarde")}</span>` : ""}`;
    liste.appendChild(li);
  });

  // Message sous les trains : panne en cours, terminus ou aucun train
  if (erreurPassages) {
    const texte = t("erreurs")[erreurPassages] || t("erreurs").api_erreur;
    montrerMessage(texte + (passagesDonnees.misAJour ? t("dernieres", { h: heureFr(passagesDonnees.misAJour) }) : ""));
  } else if (passages.length === 0) {
    // À un terminus, les trains de cette direction finissent leur trajet ici : aucun ne repart dans ce sens
    const auTerminus = cleNom(passagesDonnees.station) === cleNom(blocSens.terminus);
    montrerMessage(auTerminus ? t("terminus", { s: passagesDonnees.station }) : t("aucun"));
  } else {
    cacherMessage();
  }

  $("maj").textContent = passagesDonnees.misAJour ? t("maj", { h: heureFr(passagesDonnees.misAJour, true) }) : "";
  annoncerAuxLecteurs(passages[0]);
}

// Pour les lecteurs d'écran : on annonce seulement quand le temps du 1er train change (pas à chaque changement de langue)
let derniereAnnonce = "";
function annoncerAuxLecteurs(premier) {
  if (!premier) return;
  const min = minutesRestantes(premier.ms);
  const phrase = premier.supprime ? "Prochain train supprimé."
    : premier.aQuai || min === 0 ? "Prochain train à l'approche."
    : `Prochain train dans ${min} minute${min > 1 ? "s" : ""}.`;
  if (phrase !== derniereAnnonce) { $("lecteur").textContent = phrase; derniereAnnonce = phrase; }
}

// Le panneau info trafic (partie claire)
// Les icônes du panneau (SVG dessinés à la main, pas d'image) : coche verte, triangle orange, croix rouge
const ICONES = {
  normal: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#1e9e57"/><path d="M6.5 12.5l3.6 3.6 7.4-7.6" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  perturbe: `<svg viewBox="0 0 24 24"><path d="M12 2.5 22.5 21h-21z" fill="#f28c28" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 9v5.5" stroke="#111" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="17.6" r="1.4" fill="#111"/></svg>`,
  interrompu: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#d6402b"/><path d="M8 8l8 8M16 8l-8 8" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg>`,
};
ICONES.information = ICONES.normal;

function rendreTrafic() {
  const panneau = $("trafic");
  if (erreurTrafic || !traficDonnees) {
    panneau.className = "trafic";
    $("trafic-etat").textContent = erreurTrafic ? t("traficIndispo") : "…";
    $("trafic-detail").textContent = erreurTrafic ? t("consultez") : "";
    $("trafic-detail").lang = langueAffichee;
    $("trafic-icone").innerHTML = "";
    return;
  }
  const etat = ["normal", "information", "perturbe", "interrompu"].includes(traficDonnees.etat) ? traficDonnees.etat : "normal";
  panneau.className = "trafic " + etat;
  $("trafic-etat").textContent = t(etat);
  // Le message le plus grave en premier. Le texte vient de PRIM, qui ne le fournit qu'en français : on l'affiche tel quel.
  const premier = traficDonnees.messages[0];
  let detail = premier ? premier.detail || premier.titre || "" : "";
  if (detail.length > 220) detail = detail.slice(0, 217).trimEnd() + "…";   // le panneau doit rester lisible à 5 m

  // Pas de message : « Aucune perturbation sur la ligne 9 » (traduit), comme sur la maquette
  $("trafic-detail").textContent = detail || t("aucunePerturbation");
  $("trafic-detail").lang = detail ? "fr" : langueAffichee;   // le texte de PRIM est en français
  $("trafic-icone").innerHTML = ICONES[etat];
}

// Les textes fixes de la page
function rendreTextes() {
  document.documentElement.lang = langueAffichee;   // pour les lecteurs d'écran et la prononciation
  $("titre-trafic").textContent = t("infoTrafic");
  $("mot-direction").textContent = t("direction");
  $("source").textContent = t("source");
}

function rendre() {
  rendreTextes();
  rendrePassages();
  rendreTrafic();
}

// ---------- 5. Appels au serveur ----------

// Lit la réponse sans planter si elle n'est pas du JSON (page d'erreur HTML, réponse vide…)
async function lireJson(reponse) {
  const texte = await reponse.text();
  try { return JSON.parse(texte); } catch { return null; }
}

async function charger() {
  try {
    const reponse = await fetch(`${API}/passages?station=${encodeURIComponent(station)}`);
    const brut = await lireJson(reponse);
    if (!reponse.ok) throw new Error((brut && brut.erreur) || "api_erreur");
    if (!brut) throw new Error("api_erreur");
    passagesDonnees = normaliser(brut);
    recuesA = Date.now();
    erreurPassages = null;
  } catch (e) {
    // On garde les anciennes données (si elles ont moins de 2 min) et on note l'erreur
    erreurPassages = e instanceof TypeError ? "reseau" : e.message;
  }
  rendrePassages();
}

async function chargerTrafic() {
  try {
    const reponse = await fetch(`${API}/trafic`);
    const d = await lireJson(reponse);
    if (!reponse.ok || !d) throw new Error();
    traficDonnees = {
      etat: d.etat,
      messages: Array.isArray(d.messages) ? d.messages.filter((m) => m && typeof m === "object") : [],
    };
    erreurTrafic = false;
  } catch {
    // L'info trafic ne doit jamais casser l'écran des passages
    erreurTrafic = true;
  }
  rendreTrafic();
}

// Remplit le sélecteur de stations
async function chargerStations() {
  const select = $("choix-station");
  try {
    const reponse = await fetch(`${API}/stations`);
    const donnees = await lireJson(reponse);
    if (!reponse.ok || !donnees || !Array.isArray(donnees.stations) || donnees.stations.length === 0) throw new Error();
    donnees.stations.filter((nom) => typeof nom === "string")
      .forEach((nom) => select.add(new Option(nom, nom, false, cleNom(nom) === cleNom(station))));
  } catch {
    select.add(new Option(station, station, true, true));
  }
}

// ---------- 6. Réglages de l'écran et démarrage ----------

// Met à jour l'adresse (pour pouvoir la copier sur un autre écran) sans recharger la page
function majAdresse() {
  const url = new URL(location.href);
  url.searchParams.set("station", station);
  url.searchParams.set("sens", sens);
  url.searchParams.set("langue", langue);
  ["grand", "contraste"].forEach((nom) => {
    if (document.body.classList.contains(nom)) url.searchParams.set(nom, "1");
    else url.searchParams.delete(nom);
  });
  history.replaceState(null, "", url);
}

function changerStationOuSens() {
  station = $("choix-station").value;
  sens = $("choix-sens").value;
  passagesDonnees = null;
  erreurPassages = null;
  majAdresse();
  rendrePassages();
  charger();
}

function changerAffichage() {
  langue = $("choix-langue").value;
  langueAffichee = langue === "alterne" ? langueDuMoment() : langue;
  document.body.classList.toggle("grand", $("choix-grand").checked);
  document.body.classList.toggle("contraste", $("choix-contraste").checked);
  majAdresse();
  rendre();
}

// Les réglages reprennent les valeurs de l'adresse
$("choix-sens").value = sens;
$("choix-langue").value = langue;
$("choix-grand").checked = document.body.classList.contains("grand");
$("choix-contraste").checked = document.body.classList.contains("contraste");
$("choix-station").addEventListener("change", changerStationOuSens);
$("choix-sens").addEventListener("change", changerStationOuSens);
$("choix-langue").addEventListener("change", changerAffichage);
$("choix-grand").addEventListener("change", changerAffichage);
$("choix-contraste").addEventListener("change", changerAffichage);

// Horloge, chaque seconde
function majHorloge() {
  // Format de la maquette : « 10 : 52 »
  $("horloge").textContent = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " : ");
}
majHorloge();
setInterval(majHorloge, 1000);

// Bilingue : français et anglais en alternance.
// La langue dépend de l'heure (10 s en français, 10 s en anglais…) : tous les écrans ouverts,
// dans la page d'accueil ou sur des ordinateurs différents, changent de langue au même moment.
function langueDuMoment() {
  return Math.floor(Date.now() / ALTERNANCE) % 2 === 0 ? "fr" : "en";
}
if (langue === "alterne") langueAffichee = langueDuMoment();
// On attend exactement la prochaine tranche de 10 s (et pas « toutes les X ms »), pour que tous les écrans changent ensemble
function planifierAlternance() {
  const reste = ALTERNANCE - (Date.now() % ALTERNANCE);   // ms avant la prochaine tranche
  setTimeout(() => {
    if (langue === "alterne" && langueDuMoment() !== langueAffichee) {
      langueAffichee = langueDuMoment();
      rendre();
    }
    planifierAlternance();
  }, reste + 20);
}
planifierAlternance();

rendre();
chargerStations();
charger();
chargerTrafic();
setInterval(charger, RAFRAICHISSEMENT);
setInterval(rendrePassages, 15 * 1000);   // recalcule les minutes entre deux appels
setInterval(chargerTrafic, RAFRAICHISSEMENT_TRAFIC);
