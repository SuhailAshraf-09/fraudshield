import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { api, formatINR } from '../api';
import { COLORS, POPULAR_BANKS } from '../theme';
import { BankAccount } from '../types';

interface Props {
  accounts: BankAccount[];
  demoMode: boolean;
  onRefresh: () => void;
  onAddDemoAccount: (acc: BankAccount) => void;
  onSetDemoPrimary: (id: string) => void;
  onDeleteDemoAccount: (id: string) => void;
}

export const BankAccountsScreen: React.FC<Props> = ({
  accounts,
  demoMode,
  onRefresh,
  onAddDemoAccount,
  onSetDemoPrimary,
  onDeleteDemoAccount,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [qrAccount, setQrAccount] = useState<BankAccount | null>(null);
  const [bankName, setBankName] = useState(POPULAR_BANKS[0]);
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('HDFC0001234');
  const [holderName, setHolderName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAdd = async () => {
    setError(null);
    if (accountNumber.length < 8) return setError('Account number must be at least 8 digits.');
    if (ifsc.length !== 11) return setError('IFSC must be 11 characters (e.g. HDFC0001234).');
    if (!holderName.trim()) return setError('Account holder name is required.');
    if (pin.length < 4) return setError('Set a 4–6 digit UPI PIN.');

    setLoading(true);
    try {
      if (demoMode) {
        const slug = bankName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
        onAddDemoAccount({
          id: `bank_${Date.now()}`,
          bank_name: bankName,
          account_number_last4: accountNumber.slice(-4),
          ifsc_code: ifsc.toUpperCase(),
          account_holder_name: holderName.trim(),
          upi_id: (upiId || `${holderName.trim().toLowerCase().replace(/\s+/g, '.')}.${accountNumber.slice(-4)}@${slug}`).toLowerCase(),
          balance_minor: 2500000,
          is_primary: accounts.length === 0,
          created_at: new Date().toISOString(),
        });
      } else {
        await api.addBankAccount({
          bank_name: bankName,
          account_number: accountNumber,
          ifsc_code: ifsc.toUpperCase(),
          account_holder_name: holderName.trim(),
          upi_id: upiId.trim() || undefined,
          upi_pin: pin,
        });
        onRefresh();
      }
      setShowAdd(false);
      setAccountNumber('');
      setHolderName('');
      setUpiId('');
      setPin('');
    } catch (e: any) {
      setError(e?.message || 'Failed to add bank account');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.topRow}>
        <Text style={styles.heading}>Linked Bank Accounts</Text>
        <TouchableOpacity style={styles.addBtn} onPress={() => setShowAdd(true)}>
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.addBtnText}>Add Bank</Text>
        </TouchableOpacity>
      </View>

      {accounts.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="business-outline" size={44} color={COLORS.textMuted} />
          <Text style={styles.emptyText}>No bank accounts linked yet. Tap "Add Bank" to link your first account.</Text>
        </View>
      ) : (
        accounts.map((acc) => (
          <View key={acc.id} style={styles.card}>
            <View style={styles.cardTop}>
              <View>
                <Text style={styles.bankName}>{acc.bank_name}</Text>
                <Text style={styles.accMeta}>A/C •••• {acc.account_number_last4} · {acc.ifsc_code}</Text>
                <Text style={styles.upiText}>{acc.upi_id}</Text>
              </View>
              {acc.is_primary && (
                <View style={styles.primaryBadge}>
                  <Text style={styles.primaryBadgeText}>PRIMARY</Text>
                </View>
              )}
            </View>

            <Text style={styles.balanceText}>Balance: {formatINR(acc.balance_minor)}</Text>

            <View style={styles.actions}>
              <TouchableOpacity style={styles.actionBtn} onPress={() => setQrAccount(acc)}>
                <Ionicons name="qr-code-outline" size={16} color={COLORS.primary} />
                <Text style={styles.actionText}>My QR</Text>
              </TouchableOpacity>
              {!acc.is_primary && (
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => (demoMode ? onSetDemoPrimary(acc.id) : api.setPrimaryAccount(acc.id).then(onRefresh))}
                >
                  <Ionicons name="star-outline" size={16} color={COLORS.accent} />
                  <Text style={styles.actionText}>Set Primary</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => (demoMode ? onDeleteDemoAccount(acc.id) : api.deleteBankAccount(acc.id).then(onRefresh))}
              >
                <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
                <Text style={[styles.actionText, { color: COLORS.danger }]}>Remove</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))
      )}

      <Modal visible={showAdd} animationType="slide" onRequestClose={() => setShowAdd(false)}>
        <ScrollView style={styles.modalBg} contentContainerStyle={{ padding: 20, paddingTop: 50 }}>
          <View style={styles.topRow}>
            <Text style={styles.heading}>Link Bank Account</Text>
            <TouchableOpacity onPress={() => setShowAdd(false)}>
              <Ionicons name="close" size={24} color={COLORS.text} />
            </TouchableOpacity>
          </View>

          {error && <Text style={styles.error}>{error}</Text>}

          <Text style={styles.label}>Select Bank</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            {POPULAR_BANKS.map((b) => (
              <TouchableOpacity key={b} style={[styles.bankChip, bankName === b && styles.bankChipActive]} onPress={() => setBankName(b)}>
                <Text style={styles.bankChipText}>{b}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={styles.label}>Account Holder Name</Text>
          <TextInput style={styles.input} placeholder="Full Name" placeholderTextColor={COLORS.textMuted} value={holderName} onChangeText={setHolderName} />

          <Text style={styles.label}>Account Number</Text>
          <TextInput style={styles.input} placeholder="123456789012" placeholderTextColor={COLORS.textMuted} keyboardType="number-pad" value={accountNumber} onChangeText={setAccountNumber} />

          <Text style={styles.label}>IFSC Code</Text>
          <TextInput style={styles.input} placeholder="HDFC0001234" placeholderTextColor={COLORS.textMuted} autoCapitalize="characters" maxLength={11} value={ifsc} onChangeText={setIfsc} />

          <Text style={styles.label}>Custom UPI ID (Optional — auto-generated from your mobile number)</Text>
          <TextInput style={styles.input} placeholder="98765 43210@hdfcbank (leave blank to auto-create)" placeholderTextColor={COLORS.textMuted} autoCapitalize="none" value={upiId} onChangeText={setUpiId} />

          <Text style={styles.label}>Set UPI PIN (4–6 digits)</Text>
          <TextInput style={styles.input} placeholder="••••" placeholderTextColor={COLORS.textMuted} keyboardType="number-pad" secureTextEntry maxLength={6} value={pin} onChangeText={setPin} />

          <TouchableOpacity style={styles.submitBtn} onPress={handleAdd} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Link Bank Account</Text>}
          </TouchableOpacity>
        </ScrollView>
      </Modal>

      <Modal visible={!!qrAccount} transparent animationType="fade" onRequestClose={() => setQrAccount(null)}>
        <View style={styles.qrOverlay}>
          <View style={styles.qrCard}>
            <Text style={styles.qrTitle}>{qrAccount?.account_holder_name}</Text>
            <Text style={styles.qrSub}>{qrAccount?.upi_id}</Text>
            <View style={styles.qrWrap}>
              {qrAccount && (
                <QRCode
                  value={`upi://pay?pa=${qrAccount.upi_id}&pn=${encodeURIComponent(qrAccount.account_holder_name)}`}
                  size={190}
                />
              )}
            </View>
            <Text style={styles.qrHint}>Scan with any UPI app to pay directly to {qrAccount?.bank_name}</Text>
            <TouchableOpacity style={styles.submitBtn} onPress={() => setQrAccount(null)}>
              <Text style={styles.submitBtnText}>Close</Text>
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
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  heading: { color: COLORS.text, fontSize: 20, fontWeight: '800' },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.primary, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  addBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  emptyBox: { backgroundColor: COLORS.surface, borderRadius: 18, padding: 30, alignItems: 'center', gap: 10, borderWidth: 1, borderColor: COLORS.border },
  emptyText: { color: COLORS.textMuted, textAlign: 'center', fontSize: 13 },
  card: { backgroundColor: COLORS.surface, borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: COLORS.border },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  bankName: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  accMeta: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  upiText: { color: COLORS.primary, fontSize: 12, fontWeight: '600', marginTop: 4 },
  primaryBadge: { backgroundColor: 'rgba(16,185,129,0.16)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  primaryBadgeText: { color: COLORS.primary, fontSize: 10, fontWeight: '800' },
  balanceText: { color: COLORS.text, fontSize: 15, fontWeight: '700', marginTop: 12 },
  actions: { flexDirection: 'row', gap: 14, marginTop: 14, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actionText: { color: COLORS.text, fontSize: 12, fontWeight: '600' },
  modalBg: { flex: 1, backgroundColor: COLORS.bg },
  label: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600', marginTop: 10, marginBottom: 6 },
  input: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: COLORS.text },
  bankChip: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, marginRight: 8 },
  bankChipActive: { borderColor: COLORS.primary, backgroundColor: 'rgba(16,185,129,0.14)' },
  bankChipText: { color: COLORS.text, fontSize: 12, fontWeight: '600' },
  submitBtn: { backgroundColor: COLORS.primary, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 20, width: '100%' },
  submitBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  error: { color: COLORS.danger, marginBottom: 8, fontSize: 13 },
  qrOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  qrCard: { backgroundColor: COLORS.surface, borderRadius: 24, padding: 24, alignItems: 'center', width: '100%', maxWidth: 340, borderWidth: 1, borderColor: COLORS.border },
  qrTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700' },
  qrSub: { color: COLORS.primary, fontSize: 13, marginTop: 4, marginBottom: 18 },
  qrWrap: { backgroundColor: '#fff', padding: 16, borderRadius: 16 },
  qrHint: { color: COLORS.textMuted, fontSize: 12, textAlign: 'center', marginTop: 14 },
});
