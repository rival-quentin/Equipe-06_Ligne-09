// api/trafic.js — adresse : /api/trafic
// Renvoie l'état du trafic de la ligne 9. La clé PRIM reste côté serveur.
import { getTrafic } from "../serveur/trafic.js";

export default async function handler(req, res) {
  try {
    const donnees = await getTrafic();
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(donnees);
  } catch (e) {
    res.status(e.statut || 500).json({ erreur: e.code || "erreur_inconnue" });
  }
}
