export type EventType = 'mail' | 'alert' | 'warning';

export type RootStackParamList = {
  Home: undefined;
  MailDetail: { eventId: string };
  OwnerFace: undefined;
};

export interface MailEvent {
  id: string;
  type: EventType;
  title: string;
  body: string;
  seen: boolean;
  /** ISO string. La couche Firebase convertira les Timestamp plus tard. */
  createdAt: string;
  /** Base64 JPEG du colis vu par la caméra intérieure (640 px de large max). */
  imageBase64?: string | null;
  /** Base64 JPEG de la personne vue par la caméra extérieure (640 px de large max). */
  faceSnapshotBase64?: string | null;
  /** Base64 JPEG de la photo ajoutée depuis l'app (640 px de large max). */
  userImageBase64?: string | null;
  face?: string;
  items?: number;
  source?: 'pi' | 'demo';
}

/**
 * Contrat utilisé par les écrans. Peu importe d'où viennent les données :
 * du mock maintenant, de Firebase plus tard.
 */
export interface MailboxApi {
  subscribe(
    listener: (events: MailEvent[]) => void,
    onError?: (error: unknown) => void,
  ): () => void;
  getEvent(id: string): Promise<MailEvent | undefined>;
  markSeen(id: string): Promise<void>;
  addUserPhoto(id: string, localUri: string): Promise<void>;
  simulateDeposit(): Promise<void>;

  // Photo de référence du visage du propriétaire
  subscribeOwnerFace(listener: (uri: string | null) => void): () => void;
  getOwnerFace(): Promise<string | null>;
  setOwnerFace(uri: string): Promise<void>;
  clearOwnerFace(): Promise<void>;
}
