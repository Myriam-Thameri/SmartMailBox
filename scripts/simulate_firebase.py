#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
simulate_firebase.py - Simulation Firebase sans Raspberry Pi
===========================================================

Teste réellement la chaîne utilisée par l'application mobile :

    1. connexion anonyme à Firebase Auth (même API que signIn())
    2. création d'un événement dans Firestore avec les deux photos base64
       (imageBase64 = colis, faceSnapshotBase64 = personne)
    3. relecture du document
    4. mise à jour comme quand l'app ajoute sa photo (userImageBase64)

Les règles firestore.rules sont donc exercées pour de vrai. Aucun bucket Storage,
aucun Raspberry Pi, aucune clé de service : uniquement la clé API publique déjà
présente dans google-services.json.

Usage
    python scripts/simulate_firebase.py
"""
from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

HERE = Path(__file__).resolve().parent
APP_DIR = HERE.parent
CONFIG_FILE = APP_DIR / "google-services.json"
MAILBOX_ID = "boite_1"

# 1x1 JPEG valide : suffit pour valider le format base64 des règles Firestore.
MINI_JPEG = (
    "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRof"
    "Hh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPDs0NDT/2wBDAQkJCQwLDBgNDRgyIRwh"
    "MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAB"
    "AAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA"
    "/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEA"
    "PwA/8A/9k="
)


def api_key() -> str:
    config = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    return config["client"][0]["api_key"][0]["current_key"]


def request_json(url: str, method: str = "GET", body: Dict[str, Any] | None = None,
                 token: str | None = None) -> Dict[str, Any]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code} sur {url}\n{detail}") from exc


def sign_in_anonymous(key: str) -> Dict[str, str]:
    url = ("https://identitytoolkit.googleapis.com/v1/accounts:signUp"
           f"?key={urllib.parse.quote(key)}")
    result = request_json(url, "POST", {"returnSecureToken": True})
    return {
        "uid": result["localId"],
        "idToken": result["idToken"],
    }


def firestore_url(project_id: str, path: str, query: str = "") -> str:
    return ("https://firestore.googleapis.com/v1/projects/"
            f"{urllib.parse.quote(project_id)}/databases/(default)/documents/"
            f"{path}{query}")


def string(value: str) -> Dict[str, str]:
    return {"stringValue": value}


def event_fields(title: str, created_at: str) -> Dict[str, Any]:
    return {
        "type": string("mail"),
        "title": string(title),
        "body": string("Simulation Firebase : aucun Raspberry Pi, aucune image réelle."),
        "seen": {"booleanValue": False},
        "createdAt": {"timestampValue": created_at},
        "source": string("demo"),
        "items": {"integerValue": "1"},
        "imageBase64": string(MINI_JPEG),
        "faceSnapshotBase64": string(MINI_JPEG),
    }


def create_verdict_events(project_id: str, base_path: str, token: str) -> None:
    """Crée 4 documents pour valider les 3 valeurs de face plus le cas alert."""
    cases = [
        ("TEST_OWNER", "OWNER", "mail", "✅ Test OWNER"),
        ("TEST_NOT_OWNER_MAIL", "NOT_OWNER", "mail", "🙋 Test NOT_OWNER (mail)"),
        ("TEST_NOT_OWNER_ALERT", "NOT_OWNER", "alert", "🚨 Test NOT_OWNER (alert)"),
        ("TEST_NO_FACE", "NO_FACE", "mail", "⚠️ Test NO_FACE"),
    ]
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    print("\n5) Événements de test du verdict ...")
    for doc_id, face, event_type, title in cases:
        fields = event_fields(title, now)
        fields["type"] = string(event_type)
        fields["face"] = string(face)
        created = request_json(
            firestore_url(project_id, base_path, f"?documentId={doc_id}"),
            "POST",
            {"fields": fields},
            token,
        )
        path = created["name"].split("/databases/(default)/documents/", 1)[1]
        read_back = request_json(firestore_url(project_id, path), token=token)
        stored_face = read_back["fields"]["face"]["stringValue"]
        if stored_face != face:
            raise RuntimeError(f"face incorrect pour {doc_id}: {stored_face}")
        print(f"   OK — {path}  (type={event_type}, face={stored_face} vérifié)")


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--verdicts",
        action="store_true",
        help="crée aussi les événements OWNER / NOT_OWNER / NO_FACE",
    )
    args = parser.parse_args()

    key = api_key()
    config = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
    project_id = config["project_info"]["project_id"]

    print(f"1) Connexion anonyme Firebase Auth ({project_id}) ...")
    auth = sign_in_anonymous(key)
    uid = auth["uid"]
    print(f"   OK — uid anonyme : {uid}")

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    base_path = f"users/{uid}/mailboxes/{MAILBOX_ID}/events"
    token = auth["idToken"]

    print("2) Création d'un événement Firestore avec les deux photos ...")
    created = request_json(
        firestore_url(project_id, base_path),
        "POST",
        {"fields": event_fields("📬 Simulation Firebase", now)},
        token,
    )
    doc_path = created["name"].split("/databases/(default)/documents/", 1)[1]
    print(f"   OK — {doc_path}")
    print(f"   champs : {', '.join(sorted(created['fields'].keys()))}")

    print("3) Relecture du document ...")
    read = request_json(firestore_url(project_id, doc_path), token=token)
    fields = read.get("fields", {})
    print(f"   OK — type={fields['type']['stringValue']}, "
          f"imageBase64={len(fields['imageBase64']['stringValue'])} chars, "
          f"faceSnapshotBase64={len(fields['faceSnapshotBase64']['stringValue'])} chars")

    print("4) Mise à jour 'photo utilisateur' (comme l'app) ...")
    updated = request_json(
        firestore_url(project_id, doc_path, "?updateMask.fieldPaths=seen"
                      "&updateMask.fieldPaths=userImageBase64"
                      "&updateMask.fieldPaths=userPhotoAt"),
        "PATCH",
        {
            "fields": {
                "seen": {"booleanValue": True},
                "userImageBase64": string(MINI_JPEG),
                "userPhotoAt": {"timestampValue": now},
            }
        },
        token,
    )
    print(f"   OK — seen={updated['fields']['seen']['booleanValue']}, "
          f"userImageBase64={len(updated['fields']['userImageBase64']['stringValue'])} chars")

    if args.verdicts:
        create_verdict_events(project_id, base_path, token)

    print("\nSimulation terminée : Auth anonyme + Firestore (lecture/écriture) fonctionnent.")
    print("Note : cet uid est nouveau, donc ses événements ne sont pas ceux de ton app")
    print("       installée. Pour tester depuis l'app, ouvre-la et tape sur « 🧪 Simuler ».")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (RuntimeError, KeyError, json.JSONDecodeError) as exc:
        print(f"ÉCHEC : {exc}", file=sys.stderr)
        raise SystemExit(1)
