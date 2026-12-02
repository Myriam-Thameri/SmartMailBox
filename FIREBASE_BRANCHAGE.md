# Brancher Firebase — état actuel

Le code mobile est **écrit et typechecké** (`npx tsc --noEmit` passe).
Firebase est déjà actif dans l'app (`USE_MOCK = false`) : Auth anonyme, Firestore temps réel et FCM.

Il ne manque plus que la configuration du projet, le rebuild natif après le retrait de Storage et le déploiement des règles/functions.

> **Pas de Cloud Storage**, donc pas de plan Blaze : les images sont encodées en base64 dans Firestore.

## Ce qui est déjà fait ✅

| Fichier | Rôle |
|---|---|
| `src/firebase.ts` | Initialisation **lazy** de Firebase (ne plante pas en mode maquette), sans module Storage |
| `src/utils/images.ts` | Redimensionnement + compression JPEG + budgets base64 + décodage image |
| `src/services/auth.ts` | Connexion anonyme, retourne l'`uid` |
| `src/services/notifications.ts` | Permission FCM, token, listeners |
| `src/data/firebase.impl.ts` | Implémentation complète de `MailboxApi` (Firestore + images base64) |
| `src/data/index.ts` | Sélectionne `mockApi` ou `firebaseApi` selon `USE_MOCK` |
| `App.tsx` | Bootstrap : `signIn()` + `registerFcmToken()` + navigation depuis notification |

## 1. Console Firebase (à faire dans ton navigateur)

1. https://console.firebase.google.com → projet `smart-mailbox-b6a45`.
2. **Authentication** → activer **Anonyme**.
3. **Firestore Database** → base créée (mode production, région `europe-west1`).
4. **Cloud Messaging** → actif par défaut.
5. **Paramètres du projet → Vos applications → Android**
   - package : `com.example.smartmailbox`
   - télécharger **`google-services.json`**
6. **Paramètres du projet → Comptes de service → Générer une clé privée** (JSON, pour le Pi).
7. **Ne pas activer Storage** : le bucket reste non initialisé, c'est volontaire.

## 2. Copier la config

```powershell
Copy-Item "$env:USERPROFILE\Downloads\google-services.json" `
  "C:\Users\nour-\Downloads\smart_box_test (1)\smart_mailbox_app\android\app\google-services.json"
```

> iOS plus tard : `GoogleService-Info.plist` dans `ios/SmartMailboxApp/`, plus clé APNs dans Firebase.

## 3. Vérifier l'interrupteur

`src/config.ts` contient déjà :

```ts
export const USE_MOCK = false;
export const MAILBOX_ID = 'boite_1';
```

Au premier lancement, l'UID anonyme apparaît dans les logs :

```
[Firebase] UID anonyme: xK00dredhWfEuqKgfcpdtvmitq13
```

Le même UID doit être reporté dans `smart_box_test/firebase_settings.json`.

## 4. Rebuild natif (important après retrait de Storage)

Le module `@react-native-firebase/storage` a été désinstallé : l'autolinking Android doit être régénéré.

```powershell
cd "C:\Users\nour-\Downloads\smart_box_test (1)\smart_mailbox_app"
npx expo prebuild --platform android
npx expo run:android
```

`android/local.properties` contient déjà :

```
sdk.dir=C\:\\Users\\nour-\\AppData\\Local\\Android\\Sdk
```

Si tu utilises `npx expo prebuild --platform android --clean`, ce fichier est supprimé : le recréer, puis ajouter à `android/gradle.properties` :

```
org.gradle.java.home=C:/Program Files/Java/jdk-21
```

## 5. Déployer les règles et la function

```bash
cd firebase_functions && npm install && npm run build && cd ..
firebase deploy --only firestore:rules,functions
```

Ne **pas** déployer `storage` : `firebase.json` ne contient plus cette section et `firebase_rules/storage.rules` a été supprimé.

## 6. Raspberry Pi

```bash
cd smart_box_test
python3 -m venv venv && source venv/bin/activate
pip install -r requirements-firebase.txt
cp firebase_settings.example.json firebase_settings.json
nano firebase_settings.json        # uid, chemin de la clé de service
```

Le fichier ne contient **pas** de `storageBucket` :

```json
{
  "serviceAccount": "keys/serviceAccount.json",
  "uid": "xK00dredhWfEuqKgfcpdtvmitq13",
  "mailboxId": "boite_1",
  "ownerFacesDir": "owner_faces",
  "captureFromCamera": true,
  "interiorCamera": 1,
  "exteriorCamera": 0
}
```

`interiorCamera` filme le **colis** (`imageBase64`), `exteriorCamera` filme la **personne** (`faceSnapshotBase64`). Quand `captureFromCamera` est à `true`, le bridge prend une photo fraîche avec chaque caméra ; sinon il réutilise le dernier snapshot de `smart_box.py` pour la personne.

`requirements-firebase.txt` inclut `Pillow` : le bridge compresse les deux photos en JPEG 640 px max / qualité 60 avant de les écrire dans Firestore.

Puis lancer **deux terminaux** :

```bash
# Terminal 1 : la boîte (inchangée)
python smart_box.py

# Terminal 2 : le pont Firebase
python firebase_bridge.py
```

Le bridge synchronise aussi `users/{uid}.faceImageBase64` vers `smart_box_test/owner_faces/<uid>.png`.
Redémarrer `smart_box.py` après la première synchronisation pour que `face_recognition` recharge la référence.

Voir `../smart_box_test/firebase_settings.example.json` et `CONTRACT.md`.
