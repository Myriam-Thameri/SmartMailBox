# Contrat d'interface — partie mobile

> Document à transmettre à la personne qui s'occupe de Firebase + Raspberry Pi.
> L'app mobile est **consommatrice** de ce contrat : si un nom change, il faut me le signaler.
>
> ⚠️ **Plus de Firebase Storage.** Le projet reste sur le plan gratuit : les images sont
> encodées en base64 et stockées directement dans Firestore. Ne pas activer Storage/Blaze.

## 1. Authentification

- Firebase **Authentication** → méthode **Anonyme** activée.
- L'app appelle `signInAnonymously()` et utilise l'`uid` retourné comme clé partout.
- L'app écrit elle-même son token FCM dans :

```
users/{uid}/fcmToken            (string)
users/{uid}/tokenUpdatedAt      (timestamp)
```

⚠️ Le backend doit **lire ce champ** pour envoyer la notification. Si le token n'est pas là, aucune notification.

## 2. Firestore — événements

```/users/{uid}/mailboxes/{mailboxId}/events/{eventId}```

`mailboxId` utilisé par l'app : **`boite_1`** (modifiable dans `src/config.ts`).

Champs d'un événement attendus par l'app :

| Champ | Type | Obligatoire | Utilisé pour |
|---|---|---|---|
| `type` | string (`mail` / `alert` / `warning`) | ✅ | icône dans la liste |
| `title` | string | ⭕ | titre de la carte / notif |
| `body` | string | ⭕ | description |
| `seen` | boolean | ✅ | pastille « non lu » |
| `createdAt` | timestamp | ✅ | tri + date affichée |
| `imageBase64` | string (JPEG base64) | ⭕ | colis vu par la caméra intérieure (640 px de large max, qualité 60) |
| `faceSnapshotBase64` | string (JPEG base64) | ⭕ | personne vue par la caméra extérieure (640 px de large max, qualité 60) |
| `userImageBase64` | string (JPEG base64) | ⭕ | photo ajoutée depuis l'app (640 px de large max, qualité 60) |
| `userPhotoAt` | timestamp | ⭕ | date de la photo utilisateur |
| `face` | string | ⭕ | verdict reconnaissance (`OWNER`, `NOT_OWNER`…) |
| `items` | number | ⭕ | nombre d'objets détectés |
| `source` | string (`pi` / `demo`) | ⭕ | origine de l'événement |

L'app **met à jour** uniquement `seen`, `userImageBase64` et `userPhotoAt`. Elle ne modifie jamais les autres champs.

## 3. Images en base64 dans Firestore

Aucun bucket, aucune URL signée, aucun champ `imagePath` / `userImagePath` / `ownerFacePath`.

| Image | Champ Firestore | Limites |
|---|---|---|
| Visage de référence | `users/{uid}.faceImageBase64` | 256 × 256 max, JPEG qualité 70 |
| Colis (caméra intérieure) | `events/{eventId}.imageBase64` | 640 px de large max, JPEG qualité 60 |
| Personne (caméra extérieure) | `events/{eventId}.faceSnapshotBase64` | 640 px de large max, JPEG qualité 60 |
| Photo de l'utilisateur | `events/{eventId}.userImageBase64` | 640 px de large max, JPEG qualité 60 |

Budgets appliqués côté mobile **et** côté Pi :

- `MAX_IMAGE_BASE64_CHARS = 320_000` par champ (~240 Ko d'image binaire) ;
- `MAX_DOCUMENT_BASE64_CHARS = 700_000` par document (~525 Ko), donc largement sous la limite de 1 Mo de Firestore.

Affichage : l'app préfixe la chaîne avec `data:image/jpeg;base64,` avant de la passer à `<Image>`.
Le Pi encode ses deux photos avec **Pillow** avant l'écriture Firestore. Si le total dépasse le budget, `faceSnapshotBase64` est retiré avant `imageBase64` (le colis reste prioritaire).

## 4. Notifications FCM

Payload `data` envoyé avec la notification (valeurs **string** obligatoirement) :

```json
{
  "uid": "...",
  "mailboxId": "boite_1",
  "eventId": "...",
  "type": "mail"
}
```

Le base64 **ne part pas** dans la notification : l'app recharge l'événement depuis Firestore après le tap.
L'app lit `uid`, `mailboxId`, `eventId` au tap sur la notification pour ouvrir directement l'écran détail.

Canal Android : canal par défaut (pas de `channelId` personnalisé).

## 5. Ce que j'attends de l'équipe backend

- [ ] Fichiers `google-services.json` et `GoogleService-Info.plist` du projet Firebase
- [ ] Auth anonyme activée
- [ ] Règles **Firestore** déployées (`firebase_rules/firestore.rules`)
- [ ] Cloud Function `onNewMailEvent` déployée
- [ ] Clé **APNs** enregistrée dans Firebase pour iOS (sinon iOS ne reçoit rien)
- [ ] Confirmation que les noms de champs / chemins ci-dessus sont respectés
- [ ] UID de test + accès au projet Firebase pour vérifier les écritures
- [ ] Aucune activation de Storage / du plan Blaze

## 6. Visage de référence du propriétaire

L'app mobile permet à l'utilisateur d'enregistrer **sa photo de référence** (écran « Mon visage de référence »).

| Élément | Valeur |
|---|---|
| Champ Firestore | `users/{uid}.faceImageBase64` (JPEG base64, 256 × 256 max) |
| Horodatage | `users/{uid}.ownerFaceUpdatedAt` (timestamp) |
| Règle | lecture/écriture uniquement si `request.auth.uid == uid` |

**Important pour le backend** : la comparaison faciale est déjà faite par `smart_box.py` avec `face_recognition` et le dossier `owner_faces/`. `firebase_bridge.py` synchronise automatiquement `faceImageBase64` vers :

```
smart_box_test/owner_faces/<uid>.png
```

(avec un marqueur `.sha256` pour éviter de réécrire l'image à chaque événement).
Sans cette synchronisation, le Pi continuerait à comparer avec l'ancienne image.

Le résultat est renvoyé dans le champ `face` de chaque événement :

| Valeur `face` | Signification | Affichage dans l'app |
|---|---|---|
| `OWNER` | propriétaire reconnu | ✅ vert |
| `NOT_OWNER` | visage inconnu | 🚨 rouge « vol possible » |
| `NO_FACE` / `UNAVAILABLE` | non identifié | ⚠️ orange |

## 7. Ce que je livre côté mobile

- `App.tsx` — navigation, bootstrap auth, ouverture depuis notification
- `src/firebase.ts` — initialisation des SDK (sans Storage)
- `src/utils/images.ts` — redimensionnement, compression, budgets base64 et décodage
- `src/services/auth.ts` — connexion anonyme
- `src/services/notifications.ts` — permissions (dont `POST_NOTIFICATIONS` Android 13+), token, listeners
- `src/data/index.ts` — sélectionne `mockApi` ou `firebaseApi`
- `src/data/firebase.impl.ts` — Firestore temps réel + écritures base64
- `src/screens/HomeScreen.tsx` — liste des événements
- `src/screens/MailDetailScreen.tsx` — photos + ajout de photo
- `src/screens/OwnerFaceScreen.tsx` — visage de référence
