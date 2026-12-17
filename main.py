
import os
import httpx
import openai
from pathlib import Path
from fastapi import FastAPI, HTTPException
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")

app = FastAPI()

PRIM_API_KEY_INFO = os.getenv("PRIM_API_KEY_INFO")
PRIM_API_KEY_TRAFIC = os.getenv("PRIM_API_KEY_TRAFIC")
PRIM_BASE_URL = os.getenv("PRIM_BASE_URL")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL")
OPENAI_API_KEY_FILE = os.getenv("OPENAI_API_KEY_FILE")

fonction_intelligente = openai.AsyncOpenAI(
    api_key=os.getenv("OPENAI_API_KEY"),
    base_url=os.getenv("OPENAI_BASE_URL") or None,
    timeout=float(os.getenv("OPENAI_TIMEOUT_SECONDS", "20")),
)

@app.get("/api/trafic")
async def obtenir_trafic():
    if not PRIM_BASE_URL or not PRIM_API_KEY_TRAFIC:
        raise HTTPException(
            status_code=500,
            detail="PRIM_BASE_URL ou PRIM_API_KEY_TRAFIC manquant dans .env"
        )

    url = f"{PRIM_BASE_URL.rstrip('/')}/v2/navitia/line_reports"

    headers = {
        "Accept": "application/json",
        "apiKey": PRIM_API_KEY_TRAFIC
    }

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.get(
                url,
                headers=headers,
                params={"count": 5}
            )

        response.raise_for_status()
        return response.json()

    except httpx.HTTPError as e:
        raise HTTPException(
            status_code=502,
            detail="Erreur lors de la communication avec PRIM"
        )


PRIM_PASSAGES_URL = os.getenv("PRIM_PASSAGES_URL") or "https://prim.iledefrance-mobilites.fr/marketplace/stop-monitoring"


@app.get("/api/prochains-passages")
async def obtenir_prochains_passages(MonitoringRef: str, LineRef: str | None = None):
    if not PRIM_API_KEY_INFO:
        raise HTTPException(status_code=500, detail="PRIM_API_KEY_INFO manquant dans .env")

    params = {"MonitoringRef": MonitoringRef}
    if LineRef:
        params["LineRef"] = LineRef

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.get(
                PRIM_PASSAGES_URL,
                headers={"Accept": "application/json", "apiKey": PRIM_API_KEY_INFO},
                params=params,
            )
    except httpx.HTTPError:
        raise HTTPException(status_code=504, detail="PRIM ne répond pas")

    # On renvoie le même code que PRIM (401/403 clé refusée, 429 quota…) pour que le frontend l'explique
    if not response.is_success:
        raise HTTPException(status_code=response.status_code, detail="Erreur PRIM")
    return response.json() 
    
async def traiter_trafic_intelligent():
    if OPENAI_API_KEY_FILE:
        try:
            api_key = Path(OPENAI_API_KEY_FILE).read_text(encoding="utf-8").strip()
        except OSError as e:
            raise HTTPException(
                status_code=500,
                detail="Impossible de lire les informations pour le moment"
            ) from e
    else:
        api_key = OPENAI_API_KEY

    if not api_key or not OPENAI_BASE_URL:
        raise HTTPException(
            status_code=500,
            detail="OPENAI_API_KEY ou OPENAI_BASE_URL manquant dans .env"
        )

    trafic = await obtenir_trafic()
    client = openai.AsyncOpenAI(
        api_key=api_key,
        base_url=OPENAI_BASE_URL,
        timeout=float(os.getenv("OPENAI_TIMEOUT_SECONDS", "20")),
    )
    response = await client.chat.completions.create(
        model=os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
        Prompt=f"Analyse le trafic RATP suivant et résume les informations importantes : {trafic}",
    )
    return response.choices[0].message.content