import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatINR } from '../api';
import { COLORS } from '../theme';
import { PaymentRecord } from '../types';

interface Props {
  history: PaymentRecord[];
}

export const HistoryScreen: React.FC<Props> = ({ history }) => {
  const [filter, setFilter] = useState<'all' | 'completed' | 'flagged'>('all');
  const [selected, setSelected] = useState<PaymentRecord | null>(null);

  const filtered = history.filter((item) => (filter === 'all' ? true : item.status === filter));

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Passbook & History</Text>

      <View style={styles.filters}>
        {(['all', 'completed', 'flagged'] as const).map((f) => (
          <TouchableOpacity key={f} style={[styles.chip, filter === f && styles.chipActive]} onPress={() => setFilter(f)}>
            <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>{f.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {filtered.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="receipt-outline" size={42} color={COLORS.textMuted} />
          <Text style={styles.emptyText}>No transactions found.</Text>
        </View>
      ) : (
        filtered.map((item) => (
          <TouchableOpacity key={item.id} style={styles.row} onPress={() => setSelected(item)}>
            <View style={[styles.iconBox, item.status === 'flagged' ? styles.iconWarn : styles.iconOk]}>
              <Ionicons
                name={item.status === 'flagged' ? 'warning' : 'arrow-up-outline'}
                size={20}
                color={item.status === 'flagged' ? COLORS.warning : COLORS.primary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{item.recipient_name}</Text>
              <Text style={styles.meta}>
                {item.payment_mode.toUpperCase()} · {new Date(item.created_at).toLocaleDateString()}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.amount}>-{formatINR(item.amount_minor)}</Text>
              <Text style={[styles.riskBadge, item.risk_tier === 'HIGH' ? styles.riskHigh : styles.riskLow]}>
                {item.risk_tier} RISK
              </Text>
            </View>
          </TouchableOpacity>
        ))
      )}

      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <View style={styles.overlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Transaction Receipt</Text>
            {selected && (
              <>
                <Text style={styles.modalAmount}>{formatINR(selected.amount_minor)}</Text>
                <Text style={styles.modalSub}>To {selected.recipient_name}</Text>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLine}>UTR: {selected.utr_number}</Text>
                  <Text style={styles.detailLine}>Mode: {selected.payment_mode.toUpperCase()}</Text>
                  <Text style={styles.detailLine}>Status: {selected.status.toUpperCase()}</Text>
                  <Text style={styles.detailLine}>FraudShield Risk: {selected.risk_tier} ({selected.risk_index}/100)</Text>
                  {selected.note ? <Text style={styles.detailLine}>Note: {selected.note}</Text> : null}
                </View>
              </>
            )}
            <TouchableOpacity style={styles.closeBtn} onPress={() => setSelected(null)}>
              <Text style={styles.closeBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 20, paddingBottom: 100 },
  heading: { color: COLORS.text, fontSize: 20, fontWeight: '800', marginBottom: 14 },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  chip: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  chipActive: { borderColor: COLORS.primary, backgroundColor: 'rgba(16,185,129,0.14)' },
  chipText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: COLORS.primary },
  emptyBox: { backgroundColor: COLORS.surface, borderRadius: 18, padding: 30, alignItems: 'center', gap: 8, borderWidth: 1, borderColor: COLORS.border },
  emptyText: { color: COLORS.textMuted, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.surface, padding: 14, borderRadius: 16, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  iconBox: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  iconOk: { backgroundColor: 'rgba(16,185,129,0.14)' },
  iconWarn: { backgroundColor: 'rgba(245,158,11,0.14)' },
  name: { color: COLORS.text, fontWeight: '700', fontSize: 15 },
  meta: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  amount: { color: COLORS.text, fontWeight: '700', fontSize: 15 },
  riskBadge: { fontSize: 10, fontWeight: '800', marginTop: 2 },
  riskLow: { color: COLORS.primary },
  riskHigh: { color: COLORS.warning },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { backgroundColor: COLORS.surface, borderRadius: 22, padding: 22, width: '100%', maxWidth: 340, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center' },
  modalTitle: { color: COLORS.textMuted, fontSize: 13, fontWeight: '700' },
  modalAmount: { color: COLORS.text, fontSize: 30, fontWeight: '800', marginTop: 8 },
  modalSub: { color: COLORS.primary, fontSize: 14, fontWeight: '600', marginTop: 4, marginBottom: 16 },
  detailBox: { width: '100%', backgroundColor: COLORS.bg, borderRadius: 14, padding: 14, gap: 6 },
  detailLine: { color: COLORS.text, fontSize: 12 },
  closeBtn: { backgroundColor: COLORS.primary, borderRadius: 12, paddingVertical: 12, width: '100%', alignItems: 'center', marginTop: 18 },
  closeBtnText: { color: '#fff', fontWeight: '700' },
});
