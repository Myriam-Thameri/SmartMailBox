import type { MailEvent, MailboxApi } from '../types';

/** Données fictives : elles simulent les 3 scénarios du Raspberry Pi. */
const INITIAL: MailEvent[] = [
  {
    id: 'demo-1',
    type: 'mail',
    title: '📬 Nouveau courrier',
    body: 'Un courrier vient d’être déposé dans votre boîte.',
    seen: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
    imageBase64: 'https://picsum.photos/seed/smart-mail/800/600',
    faceSnapshotBase64: 'https://picsum.photos/seed/smart-person/800/600',
    face: 'NOT_OWNER',
    items: 1,
    source: 'pi',
  },
  {
    id: 'demo-2',
    type: 'alert',
    title: '🚨 Retrait non autorisé',
    body: 'Une personne non reconnue a ouvert la boîte.',
    seen: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
    imageBase64: 'https://picsum.photos/seed/smart-alert/800/600',
    faceSnapshotBase64: 'https://picsum.photos/seed/smart-intruder/800/600',
    face: 'NOT_OWNER',
    items: 0,
    source: 'pi',
  },
  {
    id: 'demo-3',
    type: 'warning',
    title: '⚠️ Boîte restée ouverte',
    body: 'La porte est restée ouverte plus de 30 secondes.',
    seen: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
    imageBase64: 'https://picsum.photos/seed/smart-watchdog/800/600',
    faceSnapshotBase64: 'https://picsum.photos/seed/smart-watchdog-person/800/600',
    face: 'NO_FACE',
    source: 'pi',
  },
  {
    id: 'demo-4',
    type: 'mail',
    title: '📬 Courrier récupéré',
    body: 'Le propriétaire a ouvert la boîte après le dépôt.',
    seen: true,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 50).toISOString(),
    imageBase64: 'https://picsum.photos/seed/smart-owner/800/600',
    faceSnapshotBase64: 'https://picsum.photos/seed/smart-owner-person/800/600',
    face: 'OWNER',
    items: 0,
    source: 'pi',
  },
];

let events: MailEvent[] = [...INITIAL];
let ownerFaceUrl: string | null = null;

const listeners = new Set<(list: MailEvent[]) => void>();
const profileListeners = new Set<(uri: string | null) => void>();

function emit() {
  listeners.forEach(listener => listener([...events]));
}

function emitProfile() {
  profileListeners.forEach(listener => listener(ownerFaceUrl));
}

export const mockApi: MailboxApi = {
  subscribe(listener, _onError) {
    listeners.add(listener);
    listener([...events]); // chargement immédiat
    return () => { listeners.delete(listener); };
  },

  async getEvent(id) {
    return events.find(event => event.id === id);
  },

  async markSeen(id) {
    events = events.map(event => event.id === id ? { ...event, seen: true } : event);
    emit();
  },

  async addUserPhoto(id, localUri) {
    events = events.map(event =>
      event.id === id ? { ...event, userImageBase64: localUri, seen: true } : event,
    );
    emit();
  },

  async simulateDeposit() {
    const event: MailEvent = {
      id: `demo-${Date.now()}`,
      type: 'mail',
      title: '📬 Nouveau courrier (simulation)',
      body: 'Test de l’interface, sans Raspberry Pi.',
      seen: false,
      createdAt: new Date().toISOString(),
      imageBase64: 'https://picsum.photos/seed/smart-sim/800/600',
      faceSnapshotBase64: 'https://picsum.photos/seed/smart-sim-person/800/600',
      items: 1,
      source: 'demo',
    };
    events = [event, ...events];
    emit();
  },

  subscribeOwnerFace(listener) {
    profileListeners.add(listener);
    listener(ownerFaceUrl);
    return () => { profileListeners.delete(listener); };
  },

  async getOwnerFace() {
    return ownerFaceUrl;
  },

  async setOwnerFace(uri) {
    ownerFaceUrl = uri;
    emitProfile();
  },

  async clearOwnerFace() {
    ownerFaceUrl = null;
    emitProfile();
  },
};
