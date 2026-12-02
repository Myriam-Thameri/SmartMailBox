import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../data';
import { USE_MOCK } from '../config';
import { decodeBase64Image } from '../utils/images';

// Image fournie avec le projet : permet de tester le flux complet sur l'émulateur,
// dont la galerie est souvent vide ou difficile à remplir.
const DEMO_FACE_URI = Image.resolveAssetSource(require('../../assets/owner-demo.png')).uri;

export default function OwnerFaceScreen() {
  const [uri, setUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<string>('aucune tentative');

  useEffect(() => {
    let active = true;

    const unsubscribe = api.subscribeOwnerFace(value => {
      console.log('[OwnerFace] valeur reçue du store:', value);
      if (active) setUri(value);
    });

    // Relecture directe : protège contre un abonnement perdu lors d'un Fast Refresh.
    api.getOwnerFace().then(value => {
      if (active) setUri(value);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  async function saveFace(localUri: string, label: string) {
    // 1) Mise à jour IMMÉDIATE de l'aperçu (indépendante de l'abonnement).
    setUri(localUri);
    setMessage(null);
    setSaving(true);
    try {
      await api.setOwnerFace(localUri);
      const stored = await api.getOwnerFace();
      setUri(stored ?? localUri);
      setMessage(label);
    } catch (error) {
      console.error('[OwnerFace] erreur enregistrement:', error);
      const text = error instanceof Error ? error.message : String(error);
      setMessage(`❌ ${text}`);
    } finally {
      setSaving(false);
    }
  }

  async function pickFace() {
    setMessage(null);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      setLastResult(`permission=${permission.granted}`);
      if (!permission.granted) {
        setMessage('❌ Autorisation refusée : autorise l’accès aux photos dans les réglages de l’app.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        quality: 0.9,
        // Android 14+ redirige vers le Photo Picker ; legacy garde le comportement
        // classique sur les versions plus anciennes.
        legacy: true,
      });

      const pickedUri = result.assets?.[0]?.uri;
      const info = `canceled=${result.canceled} assets=${result.assets?.length ?? 0} uri=${pickedUri ?? 'aucune'}`;
      console.log('[OwnerFace] résultat picker:', info);
      setLastResult(info);

      if (result.canceled) {
        setMessage('ℹ️ Aucune image sélectionnée.');
        return;
      }
      if (!pickedUri) {
        setMessage('❌ Image sélectionnée illisible.');
        return;
      }

      await saveFace(pickedUri, '✅ Photo enregistrée.');
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      console.error('[OwnerFace] erreur picker:', text);
      setLastResult(`erreur: ${text}`);
      setMessage(`❌ Erreur : ${text}`);
    }
  }

  async function takePhoto() {
    setMessage(null);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setMessage('❌ Autorisation caméra refusée.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ quality: 0.9 });
      const pickedUri = result.assets?.[0]?.uri;
      setLastResult(`camera canceled=${result.canceled} uri=${pickedUri ?? 'aucune'}`);
      if (result.canceled || !pickedUri) {
        setMessage('ℹ️ Aucune photo prise.');
        return;
      }
      await saveFace(pickedUri, '✅ Photo prise et enregistrée.');
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      setLastResult(`erreur caméra: ${text}`);
      setMessage(`❌ Erreur caméra : ${text}`);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Mon visage de référence 🙋</Text>
      <Text style={styles.intro}>
        Cette photo sera utilisée par la boîte pour reconnaître le propriétaire.
        Si un visage inconnu est détecté lors d’une ouverture, l’événement sera
        marqué comme suspect.
      </Text>

      <View style={styles.previewBox}>
        {decodeBase64Image(uri)
          ? <Image source={{ uri: decodeBase64Image(uri)! }} style={styles.preview} />
          : <Text style={styles.placeholderIcon}>👤</Text>}
      </View>

      <Pressable style={styles.button} onPress={pickFace} disabled={saving}>
        {saving
          ? <ActivityIndicator color="#fff" />
          : <Text style={styles.buttonText}>
              {uri ? '📸 Remplacer par une photo' : '📸 Choisir une photo de mon visage'}
            </Text>}
      </Pressable>

      <Pressable style={styles.demoButton} onPress={takePhoto} disabled={saving}>
        <Text style={styles.demoButtonText}>📷 Prendre une photo avec la caméra</Text>
      </Pressable>

      <Pressable
        style={styles.demoButton}
        onPress={() => saveFace(DEMO_FACE_URI, '✅ Image de démonstration enregistrée.')}
        disabled={saving}
      >
        <Text style={styles.demoButtonText}>🧪 Utiliser l’image de démonstration</Text>
      </Pressable>

      {message && <Text style={styles.message}>{message}</Text>}

      {uri && (
        <Pressable
          style={styles.deleteButton}
          onPress={async () => {
            await api.clearOwnerFace();
            setUri(null);
            setMessage('🗑 Référence supprimée.');
          }}
        >
          <Text style={styles.deleteText}>🗑 Supprimer la référence</Text>
        </Pressable>
      )}

      <View style={[styles.status, uri ? statusStyle(true) : statusStyle(false)]}>
        <Text style={styles.statusTitle}>
          {uri ? '✅ Référence enregistrée' : '⏳ Aucune référence pour le moment'}
        </Text>
        <Text style={styles.statusText}>
          {uri
            ? USE_MOCK
              ? 'Mode maquette : l’image reste sur le téléphone. En mode Firebase, elle est encodée en base64 dans Firestore.'
              : 'Image enregistrée en base64 dans Firestore. Le Raspberry Pi la synchronisera dans owner_faces/ pour la comparaison.'
            : 'Ajoutez une photo de face, bien éclairée, pour que la comparaison fonctionne.'}
        </Text>
      </View>

      <Text style={styles.section}>Conseils pour une bonne reconnaissance</Text>
      <Text style={styles.tip}>• Regardez bien face à la caméra</Text>
      <Text style={styles.tip}>• Évitez les lunettes de soleil et les ombres fortes</Text>
      <Text style={styles.tip}>• Utilisez une photo récente et nette</Text>
      <Text style={styles.tip}>• Une seule personne par image</Text>

      <View style={styles.note}>
        <Text style={styles.noteText}>
          ℹ️ La comparaison faciale est faite côté Raspberry Pi. L’app affiche le
          résultat sur chaque événement : « propriétaire reconnu » ou
          « visage inconnu ».
        </Text>
      </View>

      <View style={styles.debugBox}>
        <Text style={styles.debugTitle}>🔧 Diagnostic</Text>
        <Text style={styles.debugText} numberOfLines={3}>
          URI stockée : {uri ?? 'aucune'}
        </Text>
        <Text style={styles.debugText} numberOfLines={3}>
          Sélecteur : {lastResult}
        </Text>
      </View>
    </ScrollView>
  );
}

function statusStyle(ok: boolean) {
  return { backgroundColor: ok ? '#e6f7ed' : '#fff3cd', borderColor: ok ? '#2e9b57' : '#e0a800' };
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f6fa' },
  content: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 23, fontWeight: '800', color: '#16213e', marginTop: 10 },
  intro: { color: '#5b6478', marginTop: 8, lineHeight: 21 },
  previewBox: {
    alignItems: 'center', justifyContent: 'center', marginTop: 20,
    height: 200, borderRadius: 16, backgroundColor: '#e6e9f2',
    overflow: 'hidden',
  },
  preview: { width: 200, height: 200, borderRadius: 100 },
  placeholderIcon: { fontSize: 72, color: '#a8b0c2' },
  button: {
    backgroundColor: '#2f54d6', padding: 15, borderRadius: 12,
    alignItems: 'center', marginTop: 20,
  },
  buttonText: { color: '#fff', fontWeight: '700' },
  demoButton: {
    backgroundColor: '#e9edfb', padding: 13, borderRadius: 12,
    alignItems: 'center', marginTop: 10, borderWidth: 1, borderColor: '#c9d2f5',
  },
  demoButtonText: { color: '#2f54d6', fontWeight: '700', fontSize: 13 },
  message: { marginTop: 10, textAlign: 'center', color: '#5b6478', fontSize: 13 },
  deleteButton: { alignItems: 'center', padding: 14, marginTop: 4 },
  deleteText: { color: '#c0392b', fontWeight: '600' },
  status: { borderWidth: 1, borderRadius: 12, padding: 14, marginTop: 16 },
  statusTitle: { fontWeight: '700', color: '#16213e' },
  statusText: { color: '#5b6478', marginTop: 6, lineHeight: 20, fontSize: 13 },
  section: { fontWeight: '700', marginTop: 24, marginBottom: 8, color: '#16213e' },
  tip: { color: '#5b6478', lineHeight: 24 },
  note: { marginTop: 24, backgroundColor: '#e9edfb', borderRadius: 12, padding: 14 },
  noteText: { color: '#2f54d6', fontSize: 13, lineHeight: 20 },
  debugBox: {
    marginTop: 24, padding: 12, borderRadius: 10,
    backgroundColor: '#eef0f4', borderWidth: 1, borderColor: '#d7dbe4',
  },
  debugTitle: { fontWeight: '700', fontSize: 12, color: '#7a8296' },
  debugText: { fontSize: 11, color: '#7a8296', marginTop: 4 },
});
