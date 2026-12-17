// serveur/local.mjs — pour tester sur ton PC, sans Vercel.
// Lancer depuis la racine du projet :  npm run dev   puis ouvrir http://localhost:3000/
// En ligne, c'est Vercel qui fait ce travail : ce fichier ne sert qu'en local.
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import passages from "../api/passages.js";
import stations from "../api/stations.js";
import trafic from "../api/trafic.js";
import stationInfos from "../api/station.js";

// Le dossier public/ (à côté du dossier serveur/), quel que soit l'endroit d'où on lance la commande
const DOSSIER_PUBLIC = path.join(import.meta.dirname, "..", "public");

const PORT = 3000;
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png" };
const ROUTES = { "/api/passages": passages, "/api/stations": stations, "/api/trafic": trafic, "/api/station": stationInfos };

if (!process.env.PRIM_KEY) console.warn("Attention : PRIM_KEY est vide. Vérifie le fichier .env et lance avec --env-file=.env");

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  // 1. Les adresses /api/... : on imite le fonctionnement de Vercel
  if (ROUTES[url.pathname]) {
    req.query = Object.fromEntries(url.searchParams);
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (objet) => { res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(objet)); };
    return ROUTES[url.pathname](req, res);
  }
  // 2. Les fichiers du dossier public (html, css, js)
  const fichier = path.join(DOSSIER_PUBLIC, url.pathname === "/" ? "index.html" : path.normalize(url.pathname));
  try {
    const contenu = await readFile(fichier);
    // no-store : le navigateur ne garde pas de copie, chaque modification se voit au rechargement (même dans les iframes)
    res.writeHead(200, { "Content-Type": TYPES[path.extname(fichier)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(contenu);
  } catch {
    res.writeHead(404); res.end("Fichier introuvable");
  }
})
  // Message clair si le port est déjà pris (un ancien serveur tourne encore)
  .on("error", (e) => {
    if (e.code === "EADDRINUSE") {
      console.error(`Le port ${PORT} est déjà utilisé : un ancien serveur tourne encore.`);
      console.error("Arrête-le avec Ctrl+C dans son terminal, ou ferme ce terminal, puis relance npm run dev.");
      process.exit(1);
    }
    throw e;
  })
  .listen(PORT, () => console.log(`Les 4 écrans : http://localhost:${PORT}/   ·   Écran quai seul : http://localhost:${PORT}/quai.html?station=Nation&sens=1`));
