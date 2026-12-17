# Écrans quai (écrans 1 et 2) · Ligne 9

Ma partie du sprint n°2 : les prochains passages vers **Pont de Sèvres** (écran 1) et vers **Mairie de Montreuil** (écran 2), pour n'importe quelle station de la ligne 9, en temps réel.

> Projet étudiant HETIC, non affilié à la RATP ni à Île-de-France Mobilités.

## Le flux des données (pour la soutenance)

```
Navigateur (quai.html + js/quai.js)
   │  GET /api/passages?station=Nation          ← aucune clé ici
   ▼
Fonction serveur Vercel (api/passages.js → serveur/prim.js)
   │  1. liste des arrêts de la station  → jeu de données ouvert « Arrêts et lignes associées » (IDFM)
   │  2. GET stop-monitoring + en-tête apikey: PRIM_KEY   ← la clé reste sur le serveur
   ▼
API PRIM « Prochains passages » (Île-de-France Mobilités)
   │  réponse SIRI (JSON)
   ▼
serveur/prim.js trie les trains par sens, calcule les minutes, renvoie un JSON simple
   ▼
js/quai.js affiche les 2 prochains trains et l'info trafic (GET /api/trafic → serveur/trafic.js),
rappelle le serveur toutes les 30 s (trafic : 60 s)
```

## Les fichiers

```
Sprint-n2-ratp/
├── public/                 ← ce que le navigateur voit (le seul dossier lisible par le public)
│   ├── index.html          les 4 écrans ensemble, dans des iframes
│   ├── quai.html           l'écran de quai (écrans 1 et 2)
│   ├── ligne.html          écran 3 : plan de la ligne + info trafic
│   ├── station.html        écran 4 : correspondances, sorties, services
│   ├── css/                accueil.css, quai.css, ecrans.css (écrans 3 et 4)
│   └── js/                 accueil.js, quai.js, commun.js (en-tête, bilingue), ligne.js, station.js
├── api/                    ← les adresses /api/... (dossier imposé par Vercel)
│   ├── passages.js         /api/passages?station=…
│   ├── stations.js         /api/stations (les 37 stations)
│   ├── trafic.js           /api/trafic (info trafic de la ligne 9)
│   └── station.js          /api/station?station=… (correspondances et sorties)
├── serveur/                ← le code qui parle à PRIM avec la clé
│   ├── prim.js             passages : appels PRIM, tri par sens, erreurs, cache 20 s
│   ├── trafic.js           info trafic : perturbations actives de la ligne 9, cache 60 s
│   ├── station.js          correspondances et sorties (données ouvertes IDFM), cache 24 h
│   └── local.mjs           serveur pour tester sur son PC (npm run dev)
├── README.md
├── package.json
├── .gitignore              contient .env : la clé ne part jamais sur GitHub
├── .env.example            modèle du fichier .env, sans la clé
└── .env                    PRIM_KEY=… (sur ton PC seulement)
```

**Pourquoi `public/` ?** C'est le seul dossier que le navigateur peut ouvrir. Si tout était à la racine, Vercel pourrait servir le code du serveur comme de simples fichiers.

## Les adresses des écrans

- Écran 1 : `/quai.html?station=Nation&sens=1` (vers Pont de Sèvres)
- Écran 2 : `/quai.html?station=Nation&sens=2` (vers Mairie de Montreuil)
- Ajouter `&kiosque=1` pour cacher la barre de réglages (affichage sur le quai).

## Ce que l'écran gère quand ça ne va pas

| Situation | Ce qui s'affiche |
|---|---|
| PRIM ne répond pas (plus de 8 s) | « Les informations en temps réel ne répondent pas. » et, si on en a, les derniers trains reçus avec leur heure |
| Clé absente ou refusée | « Service indisponible » (la cause exacte reste côté serveur) |
| Trop d'appels (429) | « Trop de demandes… » |
| Aucun train | « Aucun train annoncé pour le moment dans cette direction. » |
| Train supprimé / retardé / à quai | « Supprimé » en rouge, étiquette « Retardé », « À quai » |
| Station inconnue | « Station inconnue sur la ligne 9. » |

## Lancer en local

```powershell
Set-Content -Path .env -Value 'PRIM_KEY=colle_ta_cle_ici' -Encoding ascii
npm run dev
```
Puis ouvrir http://localhost:3000/quai.html?station=Nation&sens=1

## Mettre en ligne sur Vercel

1. Importer le dépôt GitHub dans Vercel (Framework : « Other »). Le dossier `public` est servi tel quel, les fichiers de `api/` deviennent des fonctions serveur.
2. Settings → Environment Variables → ajouter `PRIM_KEY` avec la clé.
3. Redéployer.

## À vérifier avec les vraies données

- Le code a été testé avec des données simulées : au premier lancement avec la vraie clé, vérifier `/api/stations` (37 stations ?) et `/api/passages?station=Nation`.
- La couleur exacte de la ligne 9 et la police : à caler sur la charte et les maquettes.

## Brancher l'écran sur le serveur de l'équipe

- L'adresse du serveur est en haut de `public/js/quai.js` : `const API = "/api";`. Si le back est servi ailleurs, on ne change que cette ligne.
- Format attendu de `GET {API}/passages?station=Nation` :
  `{ station, misAJour, sens: { "1": { terminus, passages: [ { heure, destination, aQuai, supprime, retarde } ] }, "2": {…} } }`
- Si le format du back est différent, on adapte **uniquement** la fonction `normaliser()` dans `quai.js`.

## Données manquantes (testé)

| Cas | Ce que l'écran affiche |
|---|---|
| Réponse vide, pas du JSON, page d'erreur HTML | « Les informations en temps réel sont momentanément indisponibles. » |
| Pas de `sens`, `passages` à `null`, liste vide | « Aucun train annoncé pour le moment dans cette direction. » |
| `terminus` ou `destination` absents | Nom du terminus connu de la ligne 9 |
| `heure` absente ou illisible | Le train est ignoré (on n'affiche jamais un temps faux) |
| `misAJour` absent | La ligne « Mis à jour à » est masquée |
| Serveur qui tombe après un premier affichage | Pendant 2 min : les dernières données restent, avec « Dernières informations reçues à HH:MM ». Au-delà : plus aucun temps affiché (il serait faux), seulement le message de panne |
| Écran d'un terminus dans le sens où les trains terminent | « Pont de Sèvres est le terminus : les trains de cette direction terminent ici. » |

## Écrans testés

1280×720 et 1920×1080 (paysage), 2560×1080 (très large), 1080×1920 (totem vertical), 390×844 (téléphone) : pas de débordement, tailles en `vmin` pour suivre le plus petit côté de l'écran.

## Info trafic (panneau de droite)

- `GET /api/trafic` → `serveur/trafic.js` appelle l'API PRIM « Messages Info Trafic » (`disruptions_bulk/disruptions/v2`) avec la clé `PRIM_KEY`, côté serveur.
- Le serveur garde seulement les perturbations **de la ligne 9** (`line:IDFM:C01379`) **actives maintenant**, triées de la plus grave à la moins grave.
- Réponse : `{ ligne, etat: "normal" | "information" | "perturbe" | "interrompu", messages: [{ titre, detail, gravite, travaux }], misAJour }`.
- Rafraîchie toutes les minutes (cache serveur de 60 s).
- Les pictos M et 9 sont en haut du panneau. Trafic normal : « Trafic normal ». Si l'API trafic tombe, le panneau affiche « Info trafic indisponible » et les passages continuent de s'afficher.
- Le dev front ligne et station (écran 3) peut réutiliser la même adresse.


## Bonus : bilingue et accessibilité

| Paramètre d'adresse | Effet |
|---|---|
| `&langue=alterne` (par défaut) | Français et anglais en alternance toutes les 10 s, calée sur l'heure : tous les écrans ouverts changent de langue au même moment |
| `&langue=fr` / `&langue=en` | Une seule langue |
| `&grand=1` | Texte agrandi (les petits textes grossissent, les minutes restent énormes) |
| `&contraste=1` | Contraste renforcé : fond noir, blanc pur, jaune vif, plus de gris. Activé aussi automatiquement si l'ordinateur demande plus de contraste |

- Les mêmes réglages sont disponibles dans la barre du haut ; l'adresse se met à jour pour pouvoir être copiée sur l'écran de la salle (avec `&kiosque=1`).
- Tous les textes sont dans l'objet `TEXTES` de `quai.js`. Le texte des perturbations vient de PRIM, qui ne le fournit qu'en français : il reste en français.
- La mention obligatoire reste en français.
- Lecteurs d'écran : une zone invisible annonce le temps du 1er train seulement quand il change (pas à chaque changement de langue).

## Page d'accueil : les 4 écrans en iframes

- `public/index.html` (adresse `/`) affiche les 4 écrans ensemble, chacun dans une **iframe** (une page affichée dans une autre page).
- Un seul sélecteur de station change les 4 écrans en même temps (bonus « Synchro ») ; l'adresse devient `/?station=…`.
- Chaque iframe charge l'écran avec `&kiosque=1` (sans la barre de réglages). Le lien « Ouvrir en plein écran » ouvre l'écran seul, pour l'écran de la salle.
- Les écrans 3 et 4 sont attendus dans `ligne.html` et `station.html` : tant qu'ils n'existent pas, un cadre « Écran pas encore disponible » s'affiche. Pour changer leurs noms : tableau `ECRANS` en haut de `js/accueil.js`.
- Les écrans 3 et 4 doivent lire le paramètre `?station=` de leur adresse pour suivre la synchro.

## Écrans 3 et 4

- **Écran 3** (`ligne.html?station=Nation&sens=2`) : 7 stations autour de la station (3 avant, 3 après), « vous êtes ici », les stations encore à desservir dans le sens du train en couleur de la ligne, et une bande d'info trafic (orange si perturbé, rouge si interrompu). Données : `/api/stations` et `/api/trafic`.
- **Écran 4** (`station.html?station=Nation`) : données de `/api/station`.
  - **Correspondances** : jeu « Arrêts et lignes associées » (lignes qui passent à l'arrêt du même nom, sans les bus) + « Référentiel des lignes » (couleurs officielles).
  - **Sorties** : référentiel des arrêts IDFM : arrêt (`arrets`) → zone d'arrêts → `relations-acces` → `acces` (nom des accès). Si la source ne répond pas : « Suivez les panneaux de sortie de la station » (on n'invente pas de noms).
  - **Services à proximité** : lignes de bus du même arrêt (« Arrêts et lignes associées ») et les 3 stations Vélib' les plus proches à moins de 400 m, avec vélos et places libres en temps réel (flux ouvert GBFS de Vélib' Métropole, sans clé, état gardé 60 s).
  - En cas de souci, la réponse de `/api/station` contient un champ `erreurs` qui dit quelle source ne répond pas.
- ⚠️ À vérifier avec les vraies données : `/api/station?station=Nation` doit renvoyer des `correspondances` et des `sorties` (pas `null`). Si c'est `null`, le nom d'un champ des jeux de données est différent : à corriger dans `serveur/station.js`.
