import { USE_MOCK } from '../config';
import type { MailboxApi } from '../types';
import { mockApi } from './mock';
import { firebaseApi } from './firebase.impl';

/**
 * Un seul point d'entrée pour les données.
 * Les écrans ne savent pas si les données viennent du mock ou de Firebase.
 */
export const api: MailboxApi = USE_MOCK ? mockApi : firebaseApi;
