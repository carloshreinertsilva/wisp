"""Assinatura do workflow do TestFlight (.github/workflows/testflight.yml).

    python3 tool/asc_assinatura.py criar <pasta>
    python3 tool/asc_assinatura.py revogar <pasta>

`criar` gera uma chave nova e, pela API do App Store Connect, um certificado
Apple Distribution e um perfil App Store chamado "Wisp CI" para
br.dev.chstech.wisp (o Release de ios/App assina com eles). Se o
identificador do app (bundle id) ainda não estiver registrado na conta, ele
é registrado aqui com o nome "Wisp". Grava key.pem, cert.der,
perfil.mobileprovision e ids.txt em <pasta>.

`revogar` revoga o certificado e apaga o perfil depois do envio: nenhuma
chave privada sobrevive à execução, e os builds já enviados não são afetados
(a Apple assina de novo na distribuição).

O que a API NÃO faz: criar o app no App Store Connect. Ele tem de existir
(Apps > + > Novo app, com este bundle id) antes do primeiro envio.

Precisa de ASC_KEY_ID, ASC_ISSUER_ID e ASC_KEY_PATH (o arquivo .p8) e dos
pacotes PyJWT e cryptography.
"""
import base64
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

import jwt

API = "https://api.appstoreconnect.apple.com/v1"
BUNDLE = "br.dev.chstech.wisp"
NOME_APP = "Wisp"
PERFIL = "Wisp CI"


def _token():
    with open(os.environ["ASC_KEY_PATH"]) as f:
        chave = f.read()
    agora = int(time.time())
    return jwt.encode(
        {"iss": os.environ["ASC_ISSUER_ID"], "iat": agora, "exp": agora + 900, "aud": "appstoreconnect-v1"},
        chave,
        algorithm="ES256",
        headers={"kid": os.environ["ASC_KEY_ID"], "typ": "JWT"},
    )


def _api(metodo, caminho, corpo=None):
    req = urllib.request.Request(
        API + caminho,
        method=metodo,
        data=json.dumps(corpo).encode() if corpo is not None else None,
        headers={"Authorization": "Bearer " + _token(), "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req) as r:
            texto = r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"App Store Connect: {metodo} {caminho}: {e.code} {e.read().decode()}")
    return json.loads(texto) if texto else None


def _apagar_perfis():
    for p in _api("GET", f"/profiles?filter[name]={urllib.parse.quote(PERFIL)}&limit=200")["data"]:
        _api("DELETE", f"/profiles/{p['id']}")


def _bundle():
    """O id (da API) do bundle id do app; registra-o se ainda não existir."""
    achados = _api("GET", f"/bundleIds?filter[identifier]={BUNDLE}&limit=200")["data"]
    for b in achados:
        # O filtro também devolve prefixos (br.dev.chstech.wisp.algo...).
        if b["attributes"]["identifier"] == BUNDLE:
            return b["id"]
    novo = _api(
        "POST",
        "/bundleIds",
        {"data": {"type": "bundleIds", "attributes": {"identifier": BUNDLE, "name": NOME_APP, "platform": "IOS"}}},
    )["data"]
    print(f"bundle id {BUNDLE} registrado")
    return novo["id"]


def criar(pasta):
    os.makedirs(pasta, exist_ok=True)
    chave = os.path.join(pasta, "key.pem")
    csr = os.path.join(pasta, "pedido.csr")
    subprocess.run(["openssl", "genrsa", "-out", chave, "2048"], check=True, capture_output=True)
    subprocess.run(
        ["openssl", "req", "-new", "-key", chave, "-out", csr, "-subj", "/CN=Wisp CI/O=CHS/C=BR"],
        check=True,
        capture_output=True,
    )
    with open(csr) as f:
        pedido = f.read()

    bundle = _bundle()
    cert = _api(
        "POST",
        "/certificates",
        {"data": {"type": "certificates", "attributes": {"certificateType": "DISTRIBUTION", "csrContent": pedido}}},
    )["data"]
    # Grava o id já: se algo abaixo falhar, o passo final ainda revoga o certificado.
    with open(os.path.join(pasta, "ids.txt"), "w") as f:
        f.write(cert["id"])
    with open(os.path.join(pasta, "cert.der"), "wb") as f:
        f.write(base64.b64decode(cert["attributes"]["certificateContent"]))

    _apagar_perfis()
    perfil = _api(
        "POST",
        "/profiles",
        {
            "data": {
                "type": "profiles",
                "attributes": {"name": PERFIL, "profileType": "IOS_APP_STORE"},
                "relationships": {
                    "bundleId": {"data": {"type": "bundleIds", "id": bundle}},
                    "certificates": {"data": [{"type": "certificates", "id": cert["id"]}]},
                },
            }
        },
    )["data"]
    with open(os.path.join(pasta, "perfil.mobileprovision"), "wb") as f:
        f.write(base64.b64decode(perfil["attributes"]["profileContent"]))
    os.remove(csr)
    print("certificado e perfil criados")


def revogar(pasta):
    ids = os.path.join(pasta, "ids.txt")
    if os.path.exists(ids):
        with open(ids) as f:
            _api("DELETE", f"/certificates/{f.read().strip()}")
        print("certificado revogado")
    _apagar_perfis()


if __name__ == "__main__":
    {"criar": criar, "revogar": revogar}[sys.argv[1]](sys.argv[2])
