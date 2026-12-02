/**
 * Interrupteur de source de données.
 *
 * false = Firebase actif (Auth anonyme, Firestore temps réel, FCM).
 * true  = mode maquette local (données fictives, aucun SDK natif requis).
 */
export const USE_MOCK = false;

export const DEMO_UID = 'demo-user';
export const MAILBOX_ID = 'boite_1';
