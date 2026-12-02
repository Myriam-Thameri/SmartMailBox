import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import HomeScreen from './src/screens/HomeScreen';
import MailDetailScreen from './src/screens/MailDetailScreen';
import OwnerFaceScreen from './src/screens/OwnerFaceScreen';
import { USE_MOCK } from './src/config';
import { signIn } from './src/services/auth';
import {
  getInitialNotification,
  onForegroundMessage,
  onOpenedFromNotification,
  onTokenRefresh,
  registerFcmToken,
} from './src/services/notifications';
import type { RootStackParamList } from './src/types';

const Stack = createNativeStackNavigator<RootStackParamList>();

type AuthState = 'loading' | 'ready' | 'error';

/** Extrait l'eventId d'une notification et le transmet au routeur. */
function handleNotificationData(
  data: Record<string, unknown> | undefined,
  openEvent: (eventId?: unknown) => void,
) {
  openEvent(data?.eventId);
}

export default function App() {
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const bootstrapped = useRef(false);
  const navReady = useRef(false);
  const pendingEventId = useRef<string | null>(null);
  const [authState, setAuthState] = useState<AuthState>(USE_MOCK ? 'ready' : 'loading');
  const [authError, setAuthError] = useState<string | null>(null);
  const [foregroundNotice, setForegroundNotice] = useState<string | null>(null);

  /** Tap à froid : on garde l'eventId jusqu'à ce que le navigateur soit prêt. */
  const openEvent = useCallback((eventId?: unknown) => {
    if (typeof eventId !== 'string' || eventId.length === 0) return;
    if (navReady.current && navigationRef.isReady()) {
      navigationRef.navigate('MailDetail', { eventId });
      pendingEventId.current = null;
    } else {
      pendingEventId.current = eventId;
    }
  }, [navigationRef]);

  useEffect(() => {
    if (!foregroundNotice) return;
    const timer = setTimeout(() => setForegroundNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [foregroundNotice]);

  useEffect(() => {
    if (USE_MOCK || bootstrapped.current) return;
    bootstrapped.current = true;

    const unsubscribers: Array<() => void> = [];

    unsubscribers.push(
      onForegroundMessage(message => {
        const title = message.notification?.title ?? 'Notification';
        const dataBody = message.data?.body;
        const body = message.notification?.body ?? (typeof dataBody === 'string' ? dataBody : '');
        console.log('[FCM] message reçu au premier plan:', message.data);
        setForegroundNotice(body ? `${title} — ${body}` : title);
      }),
    );

    unsubscribers.push(
      onOpenedFromNotification(message => {
        handleNotificationData(message?.data, openEvent);
      }),
    );

    getInitialNotification()
      .then(message => handleNotificationData(message?.data, openEvent))
      .catch(() => undefined);

    (async () => {
      try {
        const uid = await signIn();
        console.log('[Firebase] UID anonyme:', uid);
        try {
          await registerFcmToken(uid);
        } catch (error) {
          // Une permission refusée ne doit pas bloquer l'affichage des events.
          console.warn('[FCM] token non enregistré:', error);
        }
        try {
          unsubscribers.push(onTokenRefresh(uid));
        } catch (error) {
          console.warn('[FCM] onTokenRefresh indisponible:', error);
        }
        setAuthState('ready');
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        console.error('[Firebase] bootstrap erreur:', error);
        setAuthError(text);
        setAuthState('error');
      }
    })();

    return () => unsubscribers.forEach(off => off());
  }, [navigationRef, openEvent]);

  if (authState === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2d7ff9" />
        <Text style={styles.loadingText}>Connexion à Firebase…</Text>
      </View>
    );
  }

  if (authState === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>⚠️ Connexion Firebase impossible</Text>
        <Text style={styles.errorText}>{authError}</Text>
        <Text style={styles.errorHint}>
          Vérifie qu’Authentication → Anonyme est activée dans la console Firebase.
        </Text>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer
        ref={navigationRef}
        onReady={() => {
          navReady.current = true;
          const eventId = pendingEventId.current;
          if (eventId) {
            navigationRef.navigate('MailDetail', { eventId });
            pendingEventId.current = null;
          }
        }}
      >
        <StatusBar style="dark" />
        {foregroundNotice && (
          <Pressable style={styles.notice} onPress={() => setForegroundNotice(null)}>
            <Text style={styles.noticeText}>🔔 {foregroundNotice}</Text>
          </Pressable>
        )}
        {USE_MOCK && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>🧪 Mode maquette — données fictives</Text>
          </View>
        )}
        <Stack.Navigator>
          <Stack.Screen
            name="Home"
            component={HomeScreen}
            options={{ title: 'Smart Mailbox' }}
          />
          <Stack.Screen
            name="MailDetail"
            component={MailDetailScreen}
            options={{ title: 'Détail de l’événement' }}
          />
          <Stack.Screen
            name="OwnerFace"
            component={OwnerFaceScreen}
            options={{ title: 'Mon visage de référence' }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#fff' },
  loadingText: { marginTop: 12, color: '#555', fontSize: 14 },
  errorTitle: { fontSize: 17, fontWeight: '700', color: '#b00020', marginBottom: 12 },
  errorText: { fontSize: 13, color: '#333', textAlign: 'center' },
  errorHint: { marginTop: 12, fontSize: 12, color: '#777', textAlign: 'center' },
  notice: {
    backgroundColor: '#2f54d6', paddingVertical: 9, paddingHorizontal: 14,
    alignItems: 'center',
  },
  noticeText: { color: '#fff', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  banner: { backgroundColor: '#fff3cd', paddingVertical: 6, alignItems: 'center' },
  bannerText: { color: '#8a6d00', fontSize: 12, fontWeight: '600' },
});
