import React, { useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { parseUpiQrUri } from '../api';
import { COLORS } from '../theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  onScanned: (data: { upiId: string; name: string; amount?: string; note?: string }) => void;
}

const DEMO_QRS = [
  { label: 'Chai Point (₹120)', uri: 'upi://pay?pa=chaipoint@okaxis&pn=Chai%20Point&am=120&tn=Masala%20Chai' },
  { label: 'Metro Mart (₹850)', uri: 'upi://pay?pa=metromart@ybl&pn=Metro%20Mart&am=850&tn=Groceries' },
  { label: 'Unknown Intl (₹45,000)', uri: 'upi://pay?pa=globalfx@icici&pn=Global%20FX%20Desk&am=45000&tn=Crypto%20Topup' },
];

export const ScannerModal: React.FC<Props> = ({ visible, onClose, onScanned }) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [manualUri, setManualUri] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleRaw = (raw: string) => {
    const parsed = parseUpiQrUri(raw);
    if (!parsed) {
      setError('Not a valid UPI QR code (expected upi://pay?pa=...)');
      return;
    }
    setError(null);
    onScanned(parsed);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Scan & Pay (UPI QR)</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color={COLORS.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.cameraBox}>
          {permission?.granted ? (
            <CameraView
              style={StyleSheet.absoluteFillObject}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => handleRaw(data)}
            />
          ) : (
            <View style={styles.permBox}>
              <Ionicons name="qr-code-outline" size={56} color={COLORS.primary} />
              <Text style={styles.permText}>Camera permission is needed to scan live QR codes.</Text>
              <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
                <Text style={styles.permBtnText}>Allow Camera</Text>
              </TouchableOpacity>
            </View>
          )}
          <View style={styles.scanFrame} pointerEvents="none" />
        </View>

        {error && <Text style={styles.error}>{error}</Text>}

        <View style={styles.bottomSheet}>
          <Text style={styles.sectionLabel}>Quick Demo QR Presets</Text>
          <View style={styles.presets}>
            {DEMO_QRS.map((q) => (
              <TouchableOpacity key={q.label} style={styles.presetChip} onPress={() => handleRaw(q.uri)}>
                <Ionicons name="qr-code" size={14} color={COLORS.primary} />
                <Text style={styles.presetText}>{q.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.sectionLabel}>Or Paste UPI QR / ID</Text>
          <View style={styles.manualRow}>
            <TextInput
              style={styles.input}
              placeholder="upi://pay?pa=merchant@okaxis&pn=Shop"
              placeholderTextColor={COLORS.textMuted}
              value={manualUri}
              onChangeText={setManualUri}
              autoCapitalize="none"
            />
            <TouchableOpacity style={styles.goBtn} onPress={() => handleRaw(manualUri)}>
              <Ionicons name="arrow-forward" size={20} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg, paddingTop: 48 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginBottom: 14 },
  title: { color: COLORS.text, fontSize: 20, fontWeight: '700' },
  closeBtn: { padding: 6, backgroundColor: COLORS.surface, borderRadius: 20 },
  cameraBox: { flex: 1, marginHorizontal: 20, borderRadius: 24, overflow: 'hidden', backgroundColor: COLORS.surface, justifyContent: 'center', alignItems: 'center' },
  scanFrame: { width: 220, height: 220, borderWidth: 2, borderColor: COLORS.primary, borderRadius: 20, backgroundColor: 'transparent' },
  permBox: { alignItems: 'center', padding: 24, gap: 12 },
  permText: { color: COLORS.textMuted, textAlign: 'center', fontSize: 14 },
  permBtn: { backgroundColor: COLORS.primary, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12 },
  permBtnText: { color: '#fff', fontWeight: '700' },
  error: { color: COLORS.danger, textAlign: 'center', marginTop: 10, fontSize: 13 },
  bottomSheet: { padding: 20, gap: 10 },
  sectionLabel: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  presetChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  presetText: { color: COLORS.text, fontSize: 12, fontWeight: '600' },
  manualRow: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: COLORS.text },
  goBtn: { backgroundColor: COLORS.primary, borderRadius: 12, width: 46, alignItems: 'center', justifyContent: 'center' },
});
