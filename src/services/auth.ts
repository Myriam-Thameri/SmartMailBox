import { getAuth, getDb, serverTimestamp } from '../firebase';

/**
 * Connexion anonyme : l'uid retourné est la clé utilisée partout
 * (Firestore, FCM, et la config du Raspberry Pi).
 */
export async function signIn(): Promise<string> {
  const auth = getAuth();
  const current = auth.currentUser;
  if (current) return current.uid;

  const { user } = await auth.signInAnonymously();
  if (!user) throw new Error('Connexion anonyme impossible');

  await getDb().collection('users').doc(user.uid).set(
    { createdAt: serverTimestamp(), provider: 'anonymous' },
    { merge: true },
  );

  return user.uid;
}

/** UID courant, sans déclencher de connexion. */
export function currentUid(): string {
  const uid = getAuth().currentUser?.uid;
  if (!uid) throw new Error('Utilisateur non connecté — appelle signIn() avant');
  return uid;
}
