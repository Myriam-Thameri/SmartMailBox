import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { api } from '../data';
import type { EventType, MailEvent, RootStackParamList } from '../types';
import { decodeBase64Image } from '../utils/images';

type Props = NativeStackScreenProps<RootStackParamList, 'MailDetail'>;

function getVerdict(face: string | undefined, type: EventType) {
  // Comparaisons strictes : 'NOT_OWNER' contient 'OWNER', un includes invertirait le verdict.
  if (face === 'OWNER') {
    return {
      label: '✅ Propriétaire reconnu',
      text: 'Le visage détecté correspond à votre référence.',
      kind: 'ok',
    };
  }
  if (face === 'NOT_OWNER') {
    // Un visage inconnu est normal lors d'un dépôt : ce n'est pas un vol.
    if (type === 'alert') {
      return {
        label: '🚨 Visage inconnu — vol possible',
        text: 'Une personne non reconnue a ouvert la boîte.',
        kind: 'danger',
      };
    }
    return {
      label: '🙋 Personne non reconnue',
      text: 'Une personne inconnue était présente ; aucun vol n’a été détecté.',
      kind: 'neutral',
    };
  }
  return {
    label: '⚠️ Visage non identifié',
    text: 'Aucune correspondance fiable n’a pu être établie.',
    kind: 'unknown',
  };
}

function verdictColors(kind: string) {
  if (kind === 'ok') return { backgroundColor: '#e6f7ed', borderColor: '#2e9b57' };
  if (kind === 'danger') return { backgroundColor: '#fdecec', borderColor: '#c0392b' };
  if (kind === 'neutral') return { backgroundColor: '#eef1f6', borderColor: '#b9c1d1' };
  return { backgroundColor: '#fff3cd', borderColor: '#e0a800' };
}

export default function MailDetailScreen({ route }: Props) {
  const { eventId } = route.params;
  const [event, setEvent] = useState<MailEvent | undefined>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    (async () => {
      try {
        // getEvent() interroge directement le document : un événement plus ancien
        // que les 50 derniers reste accessible (notamment depuis une notification).
        const found = await api.getEvent(eventId);
        if (!active) return;
        if (!found) {
          setLoadError('Cet événement est introuvable.');
          return;
        }
        setEvent(found);
        try {
          await api.markSeen(eventId);
        } catch (error) {
          console.warn('[Détail] marquage "vu" impossible:', error);
        }
      } catch (error) {
        if (!active) return;
        setLoadError(error instanceof Error ? error.message : String(error));
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => { active = false; };
  }, [eventId]);

  async function addPhoto() {
    setActionError(null);
    let result: ImagePicker.ImagePickerResult;
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        quality: 0.8,
        legacy: true,
      });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Ouverture de la galerie impossible.');
      return;
    }
    if (result.canceled) return;
    const uri = result.assets?.[0]?.uri;
    if (!uri) return;

    setUploading(true);
    try {
      await api.addUserPhoto(eventId, uri);
      const updated = await api.getEvent(eventId);
      if (updated) setEvent(updated);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setUploading(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
        <Text style={styles.loading}>Chargement...</Text>
      </View>
    );
  }

  if (loadError || !event) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>⚠️ Événement indisponible</Text>
        <Text style={styles.errorText}>{loadError ?? 'Introuvable.'}</Text>
      </View>
    );
  }

  const verdict = getVerdict(event.face, event.type);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{event.title}</Text>
      <Text style={styles.body}>{event.body}</Text>
      <Text style={styles.date}>
        {new Date(event.createdAt).toLocaleString('fr-FR')}
      </Text>

      <View style={[styles.verdict, verdictColors(verdict.kind)]}>
        <Text style={styles.verdictTitle}>{verdict.label}</Text>
        <Text style={styles.verdictText}>{verdict.text}</Text>
      </View>

      {(event.face || event.items !== undefined) && (
        <View style={styles.metaBox}>
          {event.face && <Text style={styles.meta}>Visage détecté : {event.face}</Text>}
          {event.items !== undefined && <Text style={styles.meta}>Objets : {event.items}</Text>}
        </View>
      )}

      <Text style={styles.section}>📦 Colis (caméra intérieure)</Text>
      {decodeBase64Image(event.imageBase64)
        ? <Image source={{ uri: decodeBase64Image(event.imageBase64)! }} style={styles.photo} />
        : <View style={[styles.photo, styles.placeholder]} />}

      <Text style={styles.section}>🙋 Personne vue (caméra extérieure)</Text>
      {decodeBase64Image(event.faceSnapshotBase64)
        ? <Image source={{ uri: decodeBase64Image(event.faceSnapshotBase64)! }} style={styles.photo} />
        : <View style={[styles.photo, styles.placeholder]} />}

      <Text style={styles.section}>🙋 Votre photo</Text>
      {decodeBase64Image(event.userImageBase64)
        ? <Image source={{ uri: decodeBase64Image(event.userImageBase64)! }} style={styles.photo} />
        : <View style={[styles.photo, styles.placeholder]}>
            <Text style={styles.placeholderText}>Aucune photo ajoutée</Text>
          </View>}

      {actionError && <Text style={styles.actionError}>⚠️ {actionError}</Text>}

      <Pressable style={styles.button} onPress={addPhoto} disabled={uploading}>
        {uploading
          ? <ActivityIndicator color="#fff" />
          : <Text style={styles.buttonText}>＋ Ajouter / remplacer ma photo</Text>}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f6fa' },
  content: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loading: { marginTop: 10, color: '#7a8296' },
  errorTitle: { color: '#c0392b', fontWeight: '800', fontSize: 16, textAlign: 'center' },
  errorText: { color: '#7a8296', fontSize: 13, marginTop: 8, textAlign: 'center', padding: 20 },
  actionError: {
    color: '#c0392b', backgroundColor: '#fdecec', borderRadius: 10,
    padding: 12, marginTop: 18, fontSize: 13,
  },
  title: { fontSize: 22, fontWeight: '800', color: '#16213e' },
  body: { color: '#4a5266', marginTop: 8, fontSize: 15 },
  date: { color: '#a2a9b8', fontSize: 12, marginTop: 8, marginBottom: 18 },
  verdict: { borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 18 },
  verdictTitle: { fontWeight: '800', color: '#16213e', fontSize: 15 },
  verdictText: { color: '#5b6478', marginTop: 5, fontSize: 13, lineHeight: 19 },
  metaBox: {
    backgroundColor: '#e9edfb', borderRadius: 10, padding: 12, marginBottom: 18,
  },
  meta: { color: '#2f54d6', fontSize: 13, marginVertical: 2 },
  section: { fontWeight: '700', color: '#16213e', marginTop: 14, marginBottom: 8 },
  photo: {
    width: '100%', height: 220, borderRadius: 12, backgroundColor: '#dfe3ee',
  },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  placeholderText: { color: '#98a1b3', fontSize: 13 },
  button: {
    backgroundColor: '#2f54d6', padding: 15, borderRadius: 12,
    alignItems: 'center', marginTop: 26,
  },
  buttonText: { color: '#fff', fontWeight: '700' },
});
