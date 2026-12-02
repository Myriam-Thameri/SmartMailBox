import type { FirebaseFirestoreTypes } from '@react-native-firebase/firestore';
import { MAILBOX_ID } from '../config';
import { getDb, serverTimestamp } from '../firebase';
import { currentUid } from '../services/auth';
import type { EventType, MailboxApi, MailEvent } from '../types';
import {
  assertDocumentSize,
  decodeBase64Image,
  encodeFaceImage,
  encodeMailImage,
} from '../utils/images';

type DocData = FirebaseFirestoreTypes.DocumentData;

function userDoc() {
  return getDb().collection('users').doc(currentUid());
}

function eventsCollection() {
  return userDoc().collection('mailboxes').doc(MAILBOX_ID).collection('events');
}

/** Firestore Timestamp -> ISO string attendu par les écrans. */
function toEvent(id: string, data: DocData): MailEvent {
  const date = data.createdAt?.toDate?.() as Date | undefined;
  return {
    id,
    type: (data.type ?? 'mail') as EventType,
    title: data.title ?? '',
    body: data.body ?? '',
    seen: Boolean(data.seen),
    createdAt: (date ?? new Date()).toISOString(),
    imageBase64: decodeBase64Image(data.imageBase64),
    faceSnapshotBase64: decodeBase64Image(data.faceSnapshotBase64),
    userImageBase64: decodeBase64Image(data.userImageBase64),
    face: data.face,
    items: data.items,
    source: data.source === 'demo' ? 'demo' : 'pi',
  };
}

/**
 * Implémentation Firebase de MailboxApi.
 *
 * Les images sont des chaînes base64 stockées dans les documents Firestore :
 * aucun bucket Storage n'est nécessaire (utile sans plan Blaze).
 */
export const firebaseApi: MailboxApi = {
  subscribe(listener, onError) {
    return eventsCollection()
      .orderBy('createdAt', 'desc')
      .limit(50)
      .onSnapshot(
        snapshot => {
          listener(snapshot.docs.map(doc => toEvent(doc.id, doc.data())));
        },
        error => {
          console.error('[Firestore] écoute des événements impossible:', error);
          onError?.(error);
        },
      );
  },

  async getEvent(id) {
    const snapshot = await eventsCollection().doc(id).get();
    if (!snapshot.exists) return undefined;
    return toEvent(snapshot.id, snapshot.data()!);
  },

  async markSeen(id) {
    await eventsCollection().doc(id).update({ seen: true });
  },

  async addUserPhoto(id, localUri) {
    const imageBase64 = await encodeMailImage(localUri);
    const ref = eventsCollection().doc(id);
    const current = await ref.get();
    const existingPi = current.get('imageBase64') as string | null | undefined;
    const existingFace = current.get('faceSnapshotBase64') as string | null | undefined;
    assertDocumentSize({
      imageBase64: existingPi,
      faceSnapshotBase64: existingFace,
      userImageBase64: imageBase64,
    });

    await ref.update({
      userImageBase64: imageBase64,
      userPhotoAt: serverTimestamp(),
      seen: true,
    });
  },

  async simulateDeposit() {
    // La Cloud Function lit fcmToken sur l'événement pour envoyer la notif.
    const profile = await userDoc().get();
    const fcmToken = profile.get('fcmToken') as string | null | undefined;

    await eventsCollection().add({
      type: 'mail',
      title: '📬 Nouveau courrier (simulation)',
      body: 'Test depuis l’application mobile.',
      source: 'demo',
      seen: false,
      createdAt: serverTimestamp(),
      items: 1,
      ...(fcmToken ? { fcmToken } : {}),
    });
  },

  subscribeOwnerFace(listener) {
    return userDoc().onSnapshot(snapshot => {
      const base64 = snapshot.get('faceImageBase64') as string | null | undefined;
      listener(decodeBase64Image(base64));
    });
  },

  async getOwnerFace() {
    const snapshot = await userDoc().get();
    const base64 = snapshot.get('faceImageBase64') as string | null | undefined;
    return decodeBase64Image(base64);
  },

  async setOwnerFace(uri) {
    const faceImageBase64 = await encodeFaceImage(uri);
    assertDocumentSize({ faceImageBase64 });
    await userDoc().set(
      { faceImageBase64, ownerFaceUpdatedAt: serverTimestamp() },
      { merge: true },
    );
  },

  async clearOwnerFace() {
    await userDoc().set(
      {
        faceImageBase64: null,
        ownerFaceUpdatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  },
};
