// api/station.js — adresse : /api/station?station=Nation
// Renvoie les correspondances et les sorties de la station (écran 4).
import { getStation } from "../serveur/station.js";

export default async function handler(req, res) {
  const station = req.query.station;
  if (!station) return res.status(400).json({ erreur: "station_manquante" });
  try {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(await getStation(station));
  } catch (e) {
    res.status(e.statut || 500).json({ erreur: e.code || "erreur_inconnue" });
  }
}
