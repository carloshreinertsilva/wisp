"""Updates the Google Play store listing of br.dev.chstech.wisp (text and images).

    python3 tool/play_ficha.py

Uses the service account in PLAY_SERVICE_ACCOUNT_JSON (the secret's contents), like
tool/play_verificar.py. For each language in distribution/ficha/<lang>/ it sends
title.txt, short.txt and full.txt. Images come from loja/ (pt-BR), loja/en/ (en-US)
and loja/es/ (es-419): the 512 icon (same for all), the 1024x500 feature graphic and
the phone screenshots captura-1..7.png, which replace the ones already there.
The promo video is the YouTube link in distribution/ficha/<lang>/video.txt (optional; without
the file, the video already in the listing is kept).
Everything goes in one edit, committed at the end. Needs google-auth and requests.
"""
import json
import os
import sys
from pathlib import Path

import requests
from google.auth.transport.requests import Request
from google.oauth2 import service_account

PACOTE = "br.dev.chstech.wisp"
API = f"https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{PACOTE}"
UPLOAD = f"https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/{PACOTE}"
RAIZ = Path(__file__).resolve().parent.parent
PASTAS = {"pt-BR": RAIZ / "loja", "en-US": RAIZ / "loja" / "en", "es-419": RAIZ / "loja" / "es"}


def ok(r, oque):
    if r.status_code >= 300:
        sys.exit(f"{oque}: {r.status_code} {r.text}")
    return r.json() if r.text else {}


def main():
    info = json.loads(os.environ["PLAY_SERVICE_ACCOUNT_JSON"])
    cred = service_account.Credentials.from_service_account_info(
        info, scopes=["https://www.googleapis.com/auth/androidpublisher"])
    cred.refresh(Request())
    h = {"Authorization": f"Bearer {cred.token}"}
    edit = ok(requests.post(f"{API}/edits", headers=h, timeout=60), "abrir edição")["id"]
    try:
        for lang, imgs in PASTAS.items():
            d = RAIZ / "distribution" / "ficha" / lang
            corpo = {
                "language": lang,
                "title": (d / "title.txt").read_text(encoding="utf-8").strip(),
                "shortDescription": (d / "short.txt").read_text(encoding="utf-8").strip(),
                "fullDescription": (d / "full.txt").read_text(encoding="utf-8").strip(),
            }
            video = d / "video.txt"
            if video.exists():
                corpo["video"] = video.read_text(encoding="utf-8").strip()
            else:
                atual = requests.get(f"{API}/edits/{edit}/listings/{lang}", headers=h, timeout=60)
                if atual.ok and atual.json().get("video"):
                    corpo["video"] = atual.json()["video"]
            ok(requests.put(f"{API}/edits/{edit}/listings/{lang}", headers=h, json=corpo, timeout=60), f"textos {lang}")
            print(f"{lang}: textos ok ({corpo['title']})")
            envios = [("icon", [RAIZ / "loja" / "icone-512.png"]),
                      ("featureGraphic", [imgs / "destaque-1024x500.png"]),
                      ("phoneScreenshots", [imgs / f"captura-{i}.png" for i in range(1, 8)])]
            for tipo, arqs in envios:
                ok(requests.delete(f"{API}/edits/{edit}/listings/{lang}/{tipo}", headers=h, timeout=60), f"apagar {tipo} {lang}")
                for a in arqs:
                    ok(requests.post(f"{UPLOAD}/edits/{edit}/listings/{lang}/{tipo}?uploadType=media",
                                     headers={**h, "Content-Type": "image/png"}, data=a.read_bytes(), timeout=120),
                       f"enviar {a.name} {lang}")
                print(f"{lang}: {tipo} ok ({len(arqs)})")
        ok(requests.post(f"{API}/edits/{edit}:commit", headers=h, timeout=120), "confirmar edição")
        print("Ficha enviada e confirmada.")
    except BaseException:
        requests.delete(f"{API}/edits/{edit}", headers=h, timeout=60)
        raise


if __name__ == "__main__":
    main()
