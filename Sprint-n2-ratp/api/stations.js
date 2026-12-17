// api/stations.js — adresse : /api/stations
// Renvoie la liste des stations de la ligne 9, dans l'ordre (pour le sélecteur de l'écran).
import { getStations, LIGNE } from "../serveur/prim.js";

export default async function handler(req, res) {
  try {
    const stations = await getStations();
    res.setHeader("Cache-Control", "s-maxage=3600");
    res.status(200).json({ ligne: LIGNE.nom, terminus: LIGNE.terminus, stations: stations.map((s) => s.nom) });
  } catch (e) {
    res.status(e.statut || 500).json({ erreur: e.code || "erreur_inconnue" });
  }
}
