# Smart Mailbox — Application mobile

Application React Native / Expo pour la boîte aux lettres intelligente.
**Android d'abord**, iOS plus tard.

Firebase est déjà branché (`USE_MOCK = false`) : Auth anonyme, Firestore temps réel, FCM.
Les images sont stockées en **base64 dans Firestore** : aucun Cloud Storage, aucun plan Blaze.

## Démarrer

Prérequis : Node 20+, Android SDK, JDK 21, émulateur `Pixel_8_Pro_API_35` ou téléphone Android.

```bash
npm install
npx expo prebuild --platform android   # une fois, ou après changement de modules natifs
npx expo run:android
```

Pour lancer seulement le bundler Metro :

```bash
npx expo start --port 8081
```

> Expo Go ne suffit pas : les SDK `@react-native-firebase/*` sont natifs. Il faut le Dev Client généré par `expo run:android`.

## Ce que tu peux tester

| Action | Résultat attendu |
|---|---|
| Ouvrir l'app | Liste des événements Firestore (ou 3 cartes fictives si `USE_MOCK = true`) |
| Appuyer sur un événement | Écran détail avec le colis (`imageBase64`) et la personne (`faceSnapshotBase64`) décodés depuis Firestore |
| « 🧪 Simuler » | Nouvel événement créé dans Firestore + notification FCM |
| « ＋ Ajouter / remplacer ma photo » | Image compressée à 640 px / JPEG 60 puis écrite dans `userImageBase64` |
| « Mon visage de référence » | Image compressée à 256 × 256 / JPEG 70 puis écrite dans `faceImageBase64` |
| Revenir en arrière | L'événement n'est plus marqué « non lu » |

## Où est quoi

```
src/
├── config.ts             # USE_MOCK, MAILBOX_ID = "boite_1"
├── types.ts              # MailEvent + interface MailboxApi
├── firebase.ts           # init lazy (auth, firestore, messaging) — sans Storage
├── utils/images.ts       # resize/compress base64 + decodeBase64Image
├── data/
│   ├── index.ts          # choisit mockApi OU firebaseApi selon USE_MOCK
│   ├── mock.ts           # données fictives
│   └── firebase.impl.ts  # Firestore temps réel + écritures base64
├── services/
│   ├── auth.ts           # UID anonyme partagé (Firestore/FCM/Pi)
│   └── notifications.ts  # permissions + token FCM
└── screens/
    ├── HomeScreen.tsx
    ├── MailDetailScreen.tsx
    └── OwnerFaceScreen.tsx
```

Les écrans ne parlent jamais directement à Firebase : ils appellent `api` (`src/data/index.ts`).

```tsx
import { api } from '../data';
api.subscribe(setEvents);   // identique en mock et en Firebase
```

## Images et budget Firestore

- Visage : 256 × 256 max, JPEG qualité 70 → `users/{uid}.faceImageBase64`.
- Colis : 640 px de large max, JPEG qualité 60 → `events/{id}.imageBase64` (caméra intérieure du Pi).
- Personne : 640 px de large max, JPEG qualité 60 → `events/{id}.faceSnapshotBase64` (caméra extérieure du Pi).
- Photo utilisateur : 640 px de large max, JPEG qualité 60 → `events/{id}.userImageBase64`.
- `MAX_IMAGE_BASE64_CHARS = 320_000` par champ, `MAX_DOCUMENT_BASE64_CHARS = 700_000` par document (~525 Ko). Les deux photos du Pi font au plus 640 000 caractères.
- Affichage : `decodeBase64Image()` transforme la chaîne en `data:image/jpeg;base64,...`.

## Simuler Firestore sans Raspberry Pi

Pour vérifier que **Auth anonyme + Firestore** répondent (sans Pi, sans Storage, sans clé de service) :

```bash
python scripts/simulate_firebase.py
```

Le script crée un uid anonyme de test, écrit un événement avec `imageBase64` et `faceSnapshotBase64`, le relit, puis simule l’ajout de `userImageBase64`. Les règles `firestore.rules` sont donc testées pour de vrai.

> L’uid créé est nouveau : ses événements ne sont pas ceux de l’app déjà installée. Pour tester depuis l’app, ouvre-la et tape sur « 🧪 Simuler ».

Voir [`FIREBASE_BRANCHAGE.md`](FIREBASE_BRANCHAGE.md) pour la configuration Firebase et [`CONTRACT.md`](CONTRACT.md) pour le contrat de données.
