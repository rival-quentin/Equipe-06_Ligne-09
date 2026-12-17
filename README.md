# Backend RATPRestAPI

Le backend est une application FastAPI qui interroge PRIM pour récupérer
l'état du trafic. Il écoute par défaut sur `http://127.0.0.1:8000`.

## Installation

Depuis la racine du projet :

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
pip install openai
```

Le paquet `openai` est importé par `main.py`, mais n'est pas encore présent
dans `requirements.txt`.

## Configuration de `backend/.env`

Le fichier `.env` est chargé automatiquement par `main.py`. Exemple :

```env
# Connexion PRIM
PRIM_BASE_URL=https://prim.iledefrance-mobilites.fr/marketplace
PRIM_API_KEY=ta_cle_prim

# Connexion OpenAI
OPENAI_API_KEY=ta_cle_openai
OPENAI_API_KEY_FILE=
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
OPENAI_TIMEOUT_SECONDS=20
```

### Noms exacts des variables

Le code lit exactement :

- `PRIM_BASE_URL`
- `PRIM_API_KEY`
- `OPENAI_API_KEY`
- `OPENAI_API_KEY_FILE`
- `OPENAI_BASE_URL`
- `OPENAI_MODEL`
- `OPENAI_TIMEOUT_SECONDS`

Les variables `PRIM_API_KEY_INFO`, `PRIM_API_KEY_TRAFIC` et
`PRIM_BASE_URL_INFO` ne sont pas utilisées par la version actuelle de
`main.py`. Pour que l'endpoint fonctionne sans modifier le code, la clé doit
être placée dans `PRIM_API_KEY`.

Les clés sont secrètes : ne pas les mettre dans Git, dans `frontend/public/` ou
dans le navigateur.

## Lancement

```powershell
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Documentation interactive : http://127.0.0.1:8000/docs

Le script racine `start-local.ps1` peut aussi démarrer le backend et le
frontend ensemble :

```powershell
.\start-local.ps1
```

## API disponible

### `GET /api/trafic`

Cette route :

1. vérifie `PRIM_BASE_URL` et `PRIM_API_KEY` ;
2. construit l'URL `PRIM_BASE_URL/v2/navitia/line_reports` ;
3. envoie la clé dans l'en-tête `apiKey` ;
4. demande `count=5` ;
5. renvoie la réponse JSON PRIM telle quelle.

Le frontend appelle cette route via son proxy local :
`http://127.0.0.1:3000/api/trafic`.

Le backend actuel n'expose pas les routes suivantes :

- `/api/passages`
- `/api/stations`
- `/api/station`

Elles restent donc gérées par le serveur Node du frontend.

## OpenAI

`traiter_trafic_intelligent()` :

- lit `OPENAI_API_KEY_FILE` s'il est renseigné, sinon `OPENAI_API_KEY` ;
- utilise `OPENAI_BASE_URL` ;
- utilise `OPENAI_MODEL` ;
- récupère d'abord les données PRIM avec `obtenir_trafic()`.

Cette fonction n'est pas encore une route FastAPI. Elle ne peut donc pas être
appelée directement par le frontend. Son appel OpenAI utilise actuellement
l'argument `Prompt`; l'API OpenAI attend normalement `messages`, ce point devra
être corrigé avant d'exposer cette fonction via HTTP.

## Tester le backend

```powershell
Invoke-WebRequest http://127.0.0.1:8000/docs
Invoke-WebRequest http://127.0.0.1:8000/api/trafic
```

Interprétation courante :

- `200` : réponse PRIM reçue ;
- `500` : variable `PRIM_BASE_URL` ou `PRIM_API_KEY` manquante ;
- `502` : PRIM est inaccessible ou renvoie une erreur.

Si le frontend affiche `Trafic normal` mais `La liste des stations est
momentanément indisponible`, le backend trafic fonctionne ; c'est la route
frontend `/api/stations` et le référentiel ouvert IDFM qu'il faut vérifier.
