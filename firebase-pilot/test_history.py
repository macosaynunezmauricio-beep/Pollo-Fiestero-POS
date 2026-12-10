"""Run only against a local Firestore emulator loaded with firestore.rules."""
import base64
import json
import os
import re
import time
import urllib.error
import urllib.request

HOST = os.environ.get("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8185")
assert re.fullmatch(r"(localhost|127\.0\.0\.1):[0-9]+", HOST)
PROJECT = "demo-pollohoy"
BASE = f"projects/{PROJECT}/databases/(default)/documents"
PILOT, UNLINKED, RIDER, OTHER = "piloto-trial", "piloto-no-autorizado", "repartidor-trial", "otro-repartidor"
ORDER = "reparto/caja-piloto-prueba98"
PARENT = f"resumenPiloto/{RIDER}"
SUMMARY = f"{PARENT}/entregas/caja-piloto-prueba98"


def token(uid, provider):
    def encode(p):
        return base64.urlsafe_b64encode(json.dumps(p).encode()).decode().rstrip("=")
    now = int(time.time())
    return encode({"alg": "none", "typ": "JWT"}) + "." + encode({
        "sub": uid, "user_id": uid, "aud": PROJECT,
        "iss": f"https://securetoken.google.com/{PROJECT}", "iat": now, "exp": now + 3600,
        "firebase": {"sign_in_provider": provider},
    }) + "."


def call(path, auth, expected=200, data=None):
    req = urllib.request.Request(f"http://{HOST}/v1/{BASE}/{path}".replace("/:", ":"), (json.dumps(data).encode() if data is not None else None),
                                 {"Authorization": f"Bearer {auth}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            status, result = resp.status, json.load(resp)
    except urllib.error.HTTPError as exc:
        status, result = exc.code, json.load(exc)
    assert status == expected, (path, status, expected, result)
    return result


def put(path, form):
    return {"update": {"name": f"{BASE}/{path}", "fields": {
        k: {"integerValue": str(v)} if type(v) is int else {"stringValue": v}
        for k, v in form.items()}}}


def submit(auth, *writes, expected=200):
    return call(":commit", auth, expected, {"writes": writes})


def snapshot(auth, parent):
    return call(f"{parent}:runQuery", auth, data={"structuredQuery": {
        "from": [{"collectionId": "entregas"}], "where": {"fieldFilter": {
            "field": {"fieldPath": "dia"}, "op": "EQUAL", "value": {"stringValue": "2026-12-09"}
        }}}})


pilot, unlinked = token(PILOT,"anonymous"), token(UNLINKED,"anonymous")
rider, other = token(RIDER,"password"), token(OTHER,"password")
order = dict(folio="0098", estado="listo", revision=1, creadoMs=1796851000000,
             cobrarCentavos=20500, riderUid=RIDER, colonia="Colonia de prueba",
             direccion="Domicilio ficticio · no entregar", referencias="Caja piloto · pedido simulado")
summary = dict(folio="0098", dia="2026-12-09", entregadoMs=1796877300000, comisionCentavos=2000, porCobrarCentavos=20500)

submit("owner", put(f"cajaPiloto/{PILOT}", {"riderUid": RIDER}))
submit(unlinked, put(ORDER, order), expected=403)
submit(pilot, put(ORDER, order))
call(ORDER, rider)
submit(pilot, put(SUMMARY, summary), expected=403)
delivered = dict(order, estado="entregado", revision=2)
submit(pilot, put(ORDER, delivered), put(SUMMARY, dict(summary, direccion="No debe pasar")), expected=403)
submit(pilot, put(ORDER, delivered), put(SUMMARY, summary))
call(ORDER, rider, 403)
call(SUMMARY, other, 403)
call(SUMMARY, pilot, 403)
fields = snapshot(rider, PARENT)[0]["document"]["fields"]
assert fields["comisionCentavos"]["integerValue"] == "2000" and fields["porCobrarCentavos"]["integerValue"] == "20500"
submit(pilot, put(SUMMARY, dict(summary, comisionCentavos=9000)), expected=403)
submit(pilot, put(ORDER, dict(delivered, revision=3, cobrarCentavos=0)),
       put(SUMMARY, dict(summary, porCobrarCentavos=0)))
fields = snapshot(rider, PARENT)[0]["document"]["fields"]
assert fields["comisionCentavos"]["integerValue"] == "2000" and fields["porCobrarCentavos"]["integerValue"] == "0"
submit(pilot, put(ORDER, delivered), put(SUMMARY, summary), expected=403)
submit(pilot, put(ORDER, dict(delivered, estado="anulado", revision=4, cobrarCentavos=0)),
       {"delete": f"{BASE}/{SUMMARY}"})
assert all("document" not in row for row in snapshot(rider, PARENT))
print("Firestore: acceso aislado, entrega y cobro tardío sin duplicados, anulación y rechazo de domicilios.")
