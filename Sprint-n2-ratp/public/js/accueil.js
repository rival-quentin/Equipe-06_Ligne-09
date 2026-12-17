// js/accueil.js — page d'accueil : les 4 écrans dans des iframes, avec une seule station pour tous.

// Les 4 écrans. Les écrans 3 et 4 sont faits par le dev front ligne et station :
// on met ici le nom de leurs fichiers quand ils existent.
const ECRANS = [
  { titre: "Écran 1 · Quai vers Pont de Sèvres", page: "quai.html", reglages: "sens=1" },
  { titre: "Écran 2 · Quai vers Mairie de Montreuil", page: "quai.html", reglages: "sens=2" },
  { titre: "Écran 3 · La ligne", page: "ligne.html", reglages: "" },
  { titre: "Écran 4 · La station", page: "station.html", reglages: "" },
];

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let station = params.get("station") || "Nation";

// Adresse d'un écran : sa page + la station + ses réglages + kiosque=1 (pour cacher la barre de réglages)
function adresse(ecran) {
  const p = new URLSearchParams(ecran.reglages);
  p.set("station", station);
  p.set("kiosque", "1");
  p.set("v", "23");   // numéro de version : oblige le navigateur à recharger l'écran au lieu d'une vieille copie
  return `${ecran.page}?${p}`;
}

// Vérifie qu'une page existe avant de l'afficher (les écrans 3 et 4 ne sont peut-être pas encore faits)
async function pageExiste(page) {
  try {
    const reponse = await fetch(page, { method: "HEAD" });
    return reponse.ok;
  } catch {
    return false;
  }
}

// Crée les 4 cadres
async function creerEcrans() {
  const grille = $("grille");
  for (const ecran of ECRANS) {
    const bloc = document.createElement("section");
    bloc.className = "bloc";
    const titre = document.createElement("h2");
    titre.textContent = ecran.titre;
    bloc.append(titre);

    if (await pageExiste(ecran.page)) {
      const cadre = document.createElement("iframe");
      cadre.title = ecran.titre;   // lu par les lecteurs d'écran
      cadre.src = adresse(ecran);
      cadre.loading = "lazy";
      ecran.cadre = cadre;
      // Lien pour ouvrir l'écran seul, en plein écran (pour l'écran de la salle)
      const lien = document.createElement("a");
      lien.href = adresse(ecran);
      lien.target = "_blank";
      lien.textContent = "Ouvrir en plein écran ↗";
      ecran.lien = lien;
      bloc.append(cadre, lien);
    } else {
      const vide = document.createElement("p");
      vide.className = "vide";
      vide.textContent = `Écran pas encore disponible (${ecran.page})`;
      bloc.append(vide);
    }
    grille.append(bloc);
  }
}

// Quand on change de station : les 4 écrans changent ensemble
function changerStation() {
  station = $("choix-station").value;
  const url = new URL(location.href);
  url.searchParams.set("station", station);
  history.replaceState(null, "", url);
  for (const ecran of ECRANS) {
    if (ecran.cadre) ecran.cadre.src = adresse(ecran);
    if (ecran.lien) ecran.lien.href = adresse(ecran);
  }
}

// Remplit le sélecteur avec les stations renvoyées par notre serveur
async function chargerStations() {
  const select = $("choix-station");
  try {
    const reponse = await fetch("/api/stations");
    const donnees = await reponse.json();
    if (!reponse.ok || !Array.isArray(donnees.stations)) throw new Error();
    donnees.stations.forEach((nom) => select.add(new Option(nom, nom, false, nom === station)));
  } catch {
    select.add(new Option(station, station, true, true));
  }
}

$("choix-station").addEventListener("change", changerStation);

// Horloge de l'en-tête, chaque seconde (format de la maquette : « 10 : 52 »)
function majHorloge() {
  $("horloge").textContent = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " : ");
}
majHorloge();
setInterval(majHorloge, 1000);
chargerStations();
creerEcrans();
