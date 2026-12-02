import { PermissionsAndroid, Platform } from 'react-native';
import messagingModule from '@react-native-firebase/messaging';
import type { FirebaseMessagingTypes } from '@react-native-firebase/messaging';
import { getDb, getMessaging, serverTimestamp } from '../firebase';

/** Android 13+ demande POST_NOTIFICATIONS, iOS passe par le dialog FCM. */
export async function requestPermission(): Promise<boolean> {
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS as never,
    );
    if (result !== PermissionsAndroid.RESULTS.GRANTED) return false;
  }

  const status = await getMessaging().requestPermission();
  return (
    status === messagingModule.AuthorizationStatus.AUTHORIZED ||
    status === messagingModule.AuthorizationStatus.PROVISIONAL
  );
}

/** Écrit le token dans users/{uid} (appelé au login et à chaque renouvellement). */
export async function saveFcmToken(uid: string, token: string): Promise<string> {
  await getDb().collection('users').doc(uid).set(
    { fcmToken: token, tokenUpdatedAt: serverTimestamp() },
    { merge: true },
  );
  return token;
}

/** Le token est lu par firebase_bridge.py au moment de créer l'événement. */
export async function registerFcmToken(uid: string): Promise<string | null> {
  const ok = await requestPermission();
  if (!ok) return null;

  const token = await getMessaging().getToken();
  if (!token) return null;

  return saveFcmToken(uid, token);
}

/** FCM renouvelle parfois le token : on le réenregistre sans redemander la permission. */
export function onTokenRefresh(
  uid: string,
  onError?: (error: unknown) => void,
): () => void {
  return getMessaging().onTokenRefresh(token => {
    saveFcmToken(uid, token).catch(error => {
      console.warn('[FCM] renouvellement de token non enregistré:', error);
      onError?.(error);
    });
  });
}

export function onForegroundMessage(
  cb: (message: FirebaseMessagingTypes.RemoteMessage) => void,
): () => void {
  return getMessaging().onMessage(cb);
}

export function onOpenedFromNotification(
  cb: (message: FirebaseMessagingTypes.RemoteMessage | null) => void,
): () => void {
  return getMessaging().onNotificationOpenedApp(cb);
}

export function getInitialNotification(): Promise<FirebaseMessagingTypes.RemoteMessage | null> {
  return getMessaging().getInitialNotification();
}
