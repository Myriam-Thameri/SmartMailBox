import firebase from '@react-native-firebase/app';
import '@react-native-firebase/auth';
import '@react-native-firebase/firestore';
import '@react-native-firebase/messaging';

/**
 * Initialisation LAZY : les écrans restent utilisables en mode maquette sans
 * toucher aux SDK natifs. Les images sont en base64 dans Firestore, donc aucun
 * module Storage n'est chargé ici.
 */
let initialized = false;

export function initFirebase(): void {
  if (initialized || firebase.apps.length > 0) {
    initialized = true;
    return;
  }
  firebase.initializeApp(undefined as never); // lit google-services.json / le plist
  initialized = true;
}

export function getAuth() {
  initFirebase();
  return firebase.auth();
}

export function getDb() {
  initFirebase();
  return firebase.firestore();
}

export function getMessaging() {
  initFirebase();
  return firebase.messaging();
}

export const serverTimestamp = () => firebase.firestore.FieldValue.serverTimestamp();
