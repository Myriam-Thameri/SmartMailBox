import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { api } from '../data';
import type { EventType, MailEvent, RootStackParamList } from '../types';
import { decodeBase64Image } from '../utils/images';

type Nav = NativeStackNavigationProp<RootStackParamList, 'Home'>;
type Filter = EventType | 'all';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Tous' },
  { key: 'mail', label: '📬 Courriers' },
  { key: 'alert', label: '🚨 Alertes' },
  { key: 'warning', label: '⚠️ Watchdog' },
];

export default function HomeScreen() {
  const navigation = useNavigation<Nav>();
  const [events, setEvents] = useState<MailEvent[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [ownerFace, setOwnerFace] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [simulateError, setSimulateError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    return api.subscribe(
      list => {
        setEvents(list);
        setLoading(false);
      },
      error => {
        setLoadError(error instanceof Error ? error.message : String(error));
        setLoading(false);
      },
    );
  }, [retryKey]);
  useEffect(() => api.subscribeOwnerFace(setOwnerFace), []);

  // Recharge la photo dès qu'on revient sur l'accueil (après l'écran "visage").
  useFocusEffect(
    useCallback(() => {
      let active = true;
      api.getOwnerFace()
        .then(value => {
          if (active) setOwnerFace(value);
        })
        .catch(() => undefined);
      return () => { active = false; };
    }, []),
  );

  async function simulate() {
    setSimulateError(null);
    try {
      await api.simulateDeposit();
    } catch (error) {
      setSimulateError(error instanceof Error ? error.message : String(error));
    }
  }

  const unread = events.filter(event => !event.seen).length;
  const visible = useMemo(
    () => filter === 'all' ? events : events.filter(event => event.type === filter),
    [events, filter],
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Ma boîte aux lettres 📬</Text>
          <Text style={styles.subtitle}>Historique des événements</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={styles.avatarButton}
            onPress={() => navigation.navigate('OwnerFace')}
          >
            {decodeBase64Image(ownerFace)
              ? <Image source={{ uri: decodeBase64Image(ownerFace)! }} style={styles.avatar} />
              : <Text style={styles.avatarIcon}>👤</Text>}
          </Pressable>
          {unread > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unread}</Text>
            </View>
          )}
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters}>
        {FILTERS.map(item => (
          <Pressable
            key={item.key}
            onPress={() => setFilter(item.key)}
            style={[styles.chip, filter === item.key && styles.chipActive]}
          >
            <Text style={[styles.chipText, filter === item.key && styles.chipTextActive]}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <Pressable style={styles.simulate} onPress={simulate}>
        <Text style={styles.simulateText}>🧪 Simuler une arrivée de courrier</Text>
      </Pressable>

      {simulateError && <Text style={styles.actionError}>⚠️ {simulateError}</Text>}

      {loading ? (
        <View style={styles.stateBox}>
          <ActivityIndicator color="#2f54d6" />
          <Text style={styles.stateText}>Chargement des événements…</Text>
        </View>
      ) : loadError ? (
        <View style={styles.stateBox}>
          <Text style={styles.errorText}>⚠️ Impossible de charger Firestore</Text>
          <Text style={styles.stateText}>{loadError}</Text>
          <Pressable style={styles.retry} onPress={() => setRetryKey(key => key + 1)}>
            <Text style={styles.retryText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : visible.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyIcon}>📭</Text>
          <Text style={styles.emptyText}>Aucun événement dans cette catégorie.</Text>
        </View>
      ) : (
        visible.map(event => (
          <Pressable
            key={event.id}
            style={styles.card}
            onPress={() => navigation.navigate('MailDetail', { eventId: event.id })}
          >
            {decodeBase64Image(event.imageBase64)
              ? <Image source={{ uri: decodeBase64Image(event.imageBase64)! }} style={styles.thumb} />
              : <View style={[styles.thumb, styles.placeholder]} />}

            <View style={styles.cardBody}>
              <Text style={styles.cardTitle} numberOfLines={1}>{event.title}</Text>
              <Text style={styles.cardText} numberOfLines={2}>{event.body}</Text>
              <Text style={styles.cardDate}>
                {new Date(event.createdAt).toLocaleString('fr-FR')}
              </Text>
            </View>

            {!event.seen && <View style={styles.dot} />}
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f6fa' },
  content: { padding: 16, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 24, fontWeight: '800', marginTop: 10, color: '#16213e' },
  subtitle: { color: '#7a8296', marginTop: 4 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatarButton: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: '#e6e9f2',
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarIcon: { fontSize: 20 },
  badge: {
    backgroundColor: '#2f54d6', borderRadius: 14, minWidth: 28,
    paddingHorizontal: 7, paddingVertical: 4, alignItems: 'center',
  },
  badgeText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  filters: { marginTop: 18, marginBottom: 6 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20,
    backgroundColor: '#e6e9f2', marginRight: 8,
  },
  chipActive: { backgroundColor: '#2f54d6' },
  chipText: { color: '#5b6478', fontWeight: '600', fontSize: 13 },
  chipTextActive: { color: '#fff' },
  simulate: {
    backgroundColor: '#2f54d6', padding: 14, borderRadius: 12,
    alignItems: 'center', marginTop: 12, marginBottom: 16,
  },
  simulateText: { color: '#fff', fontWeight: '700' },
  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    borderRadius: 14, padding: 12, marginBottom: 10,
    shadowColor: '#000', shadowOpacity: 0.07, shadowRadius: 5, elevation: 2,
  },
  thumb: { width: 64, height: 64, borderRadius: 10 },
  placeholder: { backgroundColor: '#dfe3ee' },
  cardBody: { flex: 1, marginLeft: 12 },
  cardTitle: { fontWeight: '700', fontSize: 15, color: '#16213e' },
  cardText: { color: '#5b6478', marginTop: 3, fontSize: 13 },
  cardDate: { color: '#a2a9b8', fontSize: 11, marginTop: 6 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#2f54d6', marginLeft: 6 },
  stateBox: {
    backgroundColor: '#fff', borderRadius: 14, padding: 24, alignItems: 'center',
    marginTop: 20,
  },
  stateText: { color: '#7a8296', fontSize: 13, marginTop: 10, textAlign: 'center' },
  errorText: { color: '#c0392b', fontWeight: '700', fontSize: 14, textAlign: 'center' },
  retry: {
    marginTop: 14, backgroundColor: '#2f54d6', paddingHorizontal: 18,
    paddingVertical: 9, borderRadius: 10,
  },
  retryText: { color: '#fff', fontWeight: '700' },
  actionError: {
    color: '#c0392b', backgroundColor: '#fdecec', borderRadius: 10,
    padding: 12, marginBottom: 12, fontSize: 13,
  },
  empty: { alignItems: 'center', marginTop: 50 },
  emptyIcon: { fontSize: 44 },
  emptyText: { color: '#8a92a6', marginTop: 10 },
});
