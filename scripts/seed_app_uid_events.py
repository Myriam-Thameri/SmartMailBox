#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
seed_app_uid_events.py - Test visuel des verdicts sous l'UID de l'app installée
=============================================================================

 Le script simulate_firebase.py crée un NOUVEL uid anonyme à chaque exécution :
 ses événements ne sont donc pas visibles dans l'app déjà installée.

 Celui-ci récupère le token Firebase de l'app sur l'émulateur (build debug,
 via `adb shell run-as`), le rafraîchit, puis crée 4 documents directement sous
 `users/<uid de l'app>/mailboxes/boite_1/events/` avec les valeurs de `face`
 attendues. Il relit chaque document pour vérifier ce qui a réellement été
 stocké. Aucune modification du code de l'app.

 Usage
     python scripts/seed_app_uid_events.py
     python scripts/seed_app_uid_events.py --delete   # nettoie les 4 documents

 Les 4 documents sont des DONNÉES DE TEST : à supprimer après le contrôle visuel.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from simulate_firebase import (MAILBOX_ID, MINI_JPEG, firestore_url,
                               request_json, string)

ADB = Path(r"C:\Users\nour-\AppData\Local\Android\Sdk\platform-tools\adb.exe")
PACKAGE = "com.example.smartmailbox"
AUTH_PREFS_PREFIX = "com.google.firebase.auth.api.Store."
TOKEN_KEY_PREFIX = "com.google.firebase.auth.GET_TOKEN_RESPONSE."

CASES = [
    ("TEST_OWNER", "OWNER", "mail", "✅ Test OWNER"),
    ("TEST_NOT_OWNER_MAIL", "NOT_OWNER", "mail", "🙋 Test NOT_OWNER (mail)"),
    ("TEST_NOT_OWNER_ALERT", "NOT_OWNER", "alert", "🚨 Test NOT_OWNER (alert)"),
    ("TEST_NO_FACE", "NO_FACE", "mail", "⚠️ Test NO_FACE"),
]


def adb_run_as(*args: str) -> str:
    cmd = [str(ADB), "shell", "run-as", PACKAGE, *args]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(
            f"adb run-as a échoué : {result.stderr.strip() or result.stdout.strip()}\n"
            f"Vérifie que l'app est installée en debug et que l'émulateur est connectsé."
        )
    return result.stdout


def app_auth_xml() -> str:
    listing = adb_run_as("ls", "shared_prefs")
    names = [
        line.strip() for line in listing.splitlines()
        if line.strip().startswith(AUTH_PREFS_PREFIX) and line.strip().endswith(".xml")
    ]
    if len(names) != 1:
        raise RuntimeError(f"Fichier de session Firebase introuvable : {names}")
    return adb_run_as("cat", f"shared_prefs/{names[0]}")


def app_uid(xml: str) -> str:
    uids = re.findall(r'<string name="' + re.escape(TOKEN_KEY_PREFIX) + r'([^"]+)">', xml)
    if not uids:
        raise RuntimeError("Aucun UID Firebase trouvé dans la session de l'app.")
    return uids[0]


def refresh_token(xml: str, uid: str) -> str:
    key = TOKEN_KEY_PREFIX + uid
    match = re.search(r'<string name="' + re.escape(key) + r'">(.*?)</string>', xml, re.S)
    if not match:
        raise RuntimeError(f"Token de rafraîchissement introuvable pour {uid}.")
    payload = json.loads(html.unescape(match.group(1)))
    return payload["refresh_token"]


def fresh_id_token(api_key: str, refresh: str) -> str:
    """Le token de l'app peut être expiré : on en demande un neuf au même compte."""
    url = "https://securetoken.googleapis.com/v1/token?key=" + urllib.parse.quote(api_key)
    body = urllib.parse.urlencode({
        "grant_type": "refresh_token",
        "refresh_token": refresh,
    }).encode("utf-8")
    req = urllib.request.Request(
        url, data=body, method="POST",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    with urllib.request.urlopen(req, timeout=20) as response:
        return json.loads(response.read().decode("utf-8"))["id_token"]


def fields_for(face: str, event_type: str, title: str) -> dict:
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    return {
        "type": string(event_type),
        "title": string(title),
        "body": string("Donnée de test : contrôle visuel du verdict, sans Raspberry Pi."),
        "face": string(face),
        "seen": {"booleanValue": False},
        "createdAt": {"timestampValue": now},
        "source": string("demo"),
        "items": {"integerValue": "1"},
        "imageBase64": string(MINI_JPEG),
        "faceSnapshotBase64": string(MINI_JPEG),
    }


def delete_doc(project_id: str, path: str, token: str) -> None:
    req = urllib.request.Request(
        firestore_url(project_id, path), method="DELETE",
        headers={"Authorization": f"Bearer {token}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=20):
            pass
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code} suppression {path}\n{detail}") from exc


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser()
    parser.add_argument("--uid", help="UID cible (défaut : celui de l'app sur l'émulateur)")
    parser.add_argument("--delete", action="store_true", help="supprime les 4 documents de test")
    args = parser.parse_args()

    config = json.loads((Path(__file__).resolve().parent.parent / "google-services.json")
                        .read_text(encoding="utf-8"))
    project_id = config["project_info"]["project_id"]
    api_key = config["client"][0]["api_key"][0]["current_key"]

    xml = app_auth_xml()
    uid = args.uid or app_uid(xml)
    token = fresh_id_token(api_key, refresh_token(xml, uid))
    base_path = f"users/{uid}/mailboxes/{MAILBOX_ID}/events"

    print(f"Projet : {project_id}")
    print(f"UID de l'app : {uid}")
    print(f"Chemin : {base_path}\n")

    if args.delete:
        print("Suppression des 4 documents de test ...")
        for doc_id, _, _, _ in CASES:
            delete_doc(project_id, f"{base_path}/{doc_id}", token)
            print(f"   supprimé — {doc_id}")
        return 0

    print("Création des 4 documents de test ...")
    for doc_id, face, event_type, title in CASES:
        created = request_json(
            firestore_url(project_id, base_path, f"?documentId={doc_id}"),
            "POST",
            {"fields": fields_for(face, event_type, title)},
            token,
        )
        path = created["name"].split("/databases/(default)/documents/", 1)[1]
        read_back = request_json(firestore_url(project_id, path), token=token)
        stored = read_back["fields"]
        got_face = stored["face"]["stringValue"]
        got_type = stored["type"]["stringValue"]
        if got_face != face or got_type != event_type:
            raise RuntimeError(
                f"Vérification échouée pour {doc_id} : face={got_face}, type={got_type}"
            )
        print(f"   OK — {doc_id} : face={got_face}, type={got_type} (vérifié en relecture)")

    print("\nTerminé. Ouvre l'app : les 4 cartes doivent apparaître en temps réel.")
    print("Après contrôle visuel : python scripts/seed_app_uid_events.py --delete")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (RuntimeError, KeyError, json.JSONDecodeError) as exc:
        print(f"ÉCHEC : {exc}", file=sys.stderr)
        raise SystemExit(1)
