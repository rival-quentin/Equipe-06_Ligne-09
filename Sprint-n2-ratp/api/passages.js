// api/passages.js — adresse : /api/passages?station=Nation
// Le navigateur appelle cette adresse. C'est le serveur qui ajoute la clé PRIM : elle n'est jamais visible.
import { getPassages } from "../serveur/prim.js";

export default async function handler(req, res) {
  const station = req.query.station;
  if (!station) return res.status(400).json({ erreur: "station_manquante" });
  try {
    const donnees = await getPassages(station);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(donnees);
  } catch (e) {
    res.status(e.statut || 500).json({ erreur: e.code || "erreur_inconnue" });
  }
}
