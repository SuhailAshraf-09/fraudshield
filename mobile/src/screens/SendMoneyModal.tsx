import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { api, formatINR } from '../api';
import { COLORS } from '../theme';
import { BankAccount, PaymentMode, PaymentRecord } from '../types';

interface Props {
  visible: boolean;
  mode: PaymentMode;
  accounts: BankAccount[];
  demoMode: boolean;
  prefill?: { upiId?: string; name?: string; amount?: string; note?: string };
  onClose: () => void;
  onSuccess: (record: PaymentRecord) => void;
}

export const SendMoneyModal: React.FC<Props> = ({
  visible,
  mode,
  accounts,
  demoMode,
  prefill,
  onClose,
  onSuccess,
}) => {
  const [sourceId, setSourceId] = useState<string>('');
  const [recipientName, setRecipientName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [simulateRisk, setSimulateRisk] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PaymentRecord | null>(null);

  useEffect(() => {
    if (visible) {
      const primary = accounts.find((a) => a.is_primary) || accounts[0];
      setSourceId(primary?.id || '');
      setRecipientName(prefill?.name || '');
      setUpiId(prefill?.upiId || '');
      setAmount(prefill?.amount || '');
      setNote(prefill?.note || '');
      setAccountNumber('');
      setIfsc('');
      setPin('');
      setError(null);
      setReceipt(null);
      setSimulateRisk(false);
    }
  }, [visible, prefill, accounts]);

  const titleMap: Record<PaymentMode, string> = {
    qr: 'QR Scan Payment',
    upi: 'Pay to UPI ID / Mobile',
    bank_account: 'Bank Account Transfer',
    self_transfer: 'Self Account Transfer',
    bill_pay: 'Bill & Recharge',
  };

  const isPhone = /^\d{10}$/.test(upiId.trim());

  useEffect(() => {
    if (!visible || demoMode || receipt) return;
    if (mode !== 'upi' && mode !== 'qr') return;
    const ident = upiId.trim();
    if (ident.length < 3 || (!ident.includes('@') && !/^\d{10}$/.test(ident))) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = await api.resolveRecipient(ident);
        if (!cancelled && res.found && res.name) {
          setRecipientName((prev) => (prev.trim() ? prev : res.name || ''));
        }
      } catch {
        // ignore lookup failures; user can type the name manually
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [upiId, visible, demoMode, mode, receipt]);

  const handlePay = async () => {
    setError(null);
    const numAmount = parseFloat(amount);
    if (!sourceId) return setError('Please add and select a source bank account.');
    if (!recipientName.trim()) return setError('Recipient name is required.');
    if ((mode === 'upi' || mode === 'qr') && !upiId.includes('@') && !isPhone) {
      return setError('Enter a valid UPI ID (e.g. name@okaxis) or 10-digit mobile number.');
    }
    if (mode === 'bank_account' && (accountNumber.length < 8 || ifsc.length !== 11)) {
      return setError('Enter valid Account Number (8+ digits) and 11-char IFSC.');
    }
    if (isNaN(numAmount) || numAmount <= 0) return setError('Enter a valid amount.');
    if (pin.length < 4) return setError('Enter your 4 or 6 digit UPI PIN.');

    setLoading(true);
    try {
      const amountMinor = Math.round(numAmount * 100);
      const features = simulateRisk
        ? { new_device: true, international: true, tx_24h: 12, distance_km: 1200, hour: 2 }
        : { new_device: false, international: false, tx_24h: 1, distance_km: 2, hour: new Date().getHours() };

      let record: PaymentRecord;
      if (demoMode) {
        const riskIndex = simulateRisk ? 86 : 5;
        const riskTier = simulateRisk ? 'HIGH' : 'LOW';
        record = {
          id: `demo_${Date.now()}`,
          transaction_id: `PAY_${Date.now()}`,
          payment_mode: mode,
          recipient_name: recipientName.trim(),
          recipient_upi_id: upiId || null,
          recipient_account_last4: accountNumber ? accountNumber.slice(-4) : null,
          recipient_ifsc: ifsc ? ifsc.toUpperCase() : null,
          amount_minor: amountMinor,
          currency: 'INR',
          note: note || null,
          status: simulateRisk ? 'flagged' : 'completed',
          utr_number: `UTR${Math.floor(100000000000 + Math.random() * 900000000000)}`,
          risk_index: riskIndex,
          risk_tier: riskTier,
          reasons: simulateRisk
            ? ['Transaction from a new device', 'Cross-border transaction', 'Elevated 24-hour transaction count']
            : ['No configured demonstration risk indicators triggered'],
          created_at: new Date().toISOString(),
        };
      } else {
        record = await api.sendPayment({
          source_account_id: sourceId,
          payment_mode: mode,
          recipient_name: recipientName.trim(),
          recipient_upi_id: !isPhone && upiId ? upiId : undefined,
          recipient_phone: isPhone ? upiId.trim() : undefined,
          recipient_account_number: accountNumber || undefined,
          recipient_ifsc: ifsc || undefined,
          amount_minor: amountMinor,
          note: note || undefined,
          upi_pin: pin,
          merchant_category: mode,
          features,
        });
      }

      Haptics.notificationAsync(
        record.risk_tier === 'HIGH' ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success
      ).catch(() => {});
      setReceipt(record);
      onSuccess(record);
    } catch (e: any) {
      setError(e?.message || 'Payment failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>{receipt ? 'Payment Receipt' : titleMap[mode]}</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={COLORS.text} />
          </TouchableOpacity>
        </View>

        {receipt ? (
          <ScrollView contentContainerStyle={styles.receiptBox}>
            <View style={[styles.statusBadge, receipt.status === 'flagged' ? styles.badgeWarn : styles.badgeOk]}>
              <Ionicons
                name={receipt.status === 'flagged' ? 'warning' : 'checkmark-circle'}
                size={44}
                color={receipt.status === 'flagged' ? COLORS.warning : COLORS.primary}
              />
            </View>
            <Text style={styles.receiptAmount}>{formatINR(receipt.amount_minor)}</Text>
            <Text style={styles.receiptStatus}>
              {receipt.status === 'flagged' ? 'Completed (Flagged by FraudShield)' : 'Payment Successful'}
            </Text>
            <Text style={styles.receiptTo}>Paid to {receipt.recipient_name}</Text>

            <View style={styles.detailCard}>
              <Row label="UTR / Ref No" value={receipt.utr_number} />
              <Row label="Mode" value={receipt.payment_mode.toUpperCase()} />
              {receipt.recipient_upi_id && <Row label="UPI ID" value={receipt.recipient_upi_id} />}
              {receipt.recipient_account_last4 && <Row label="Account" value={`•••• ${receipt.recipient_account_last4} (${receipt.recipient_ifsc})`} />}
              <Row label="FraudShield Risk" value={`${receipt.risk_tier} (${receipt.risk_index}/100)`} />
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={onClose}>
              <Text style={styles.primaryBtnText}>Done</Text>
            </TouchableOpacity>
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
            {error && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <Text style={styles.label}>From Bank Account</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              {accounts.map((acc) => (
                <TouchableOpacity
                  key={acc.id}
                  style={[styles.accChip, sourceId === acc.id && styles.accChipActive]}
                  onPress={() => setSourceId(acc.id)}
                >
                  <Text style={styles.accChipBank}>{acc.bank_name}</Text>
                  <Text style={styles.accChipSub}>•••• {acc.account_number_last4} · {formatINR(acc.balance_minor)}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.label}>Recipient Name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Rahul Sharma"
              placeholderTextColor={COLORS.textMuted}
              value={recipientName}
              onChangeText={setRecipientName}
            />

            {(mode === 'upi' || mode === 'qr' || mode === 'self_transfer' || mode === 'bill_pay') && (
              <>
                <Text style={styles.label}>{mode === 'bill_pay' ? 'Biller UPI / Consumer ID' : 'UPI ID / Mobile Number'}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="name@okaxis or 98765 43210"
                  placeholderTextColor={COLORS.textMuted}
                  autoCapitalize="none"
                  keyboardType="default"
                  value={upiId}
                  onChangeText={setUpiId}
                />
              </>
            )}

            {mode === 'bank_account' && (
              <>
                <Text style={styles.label}>Account Number</Text>
                <TextInput
                  style={styles.input}
                  placeholder="123456789012"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="number-pad"
                  value={accountNumber}
                  onChangeText={setAccountNumber}
                />
                <Text style={styles.label}>IFSC Code</Text>
                <TextInput
                  style={styles.input}
                  placeholder="HDFC0001234"
                  placeholderTextColor={COLORS.textMuted}
                  autoCapitalize="characters"
                  maxLength={11}
                  value={ifsc}
                  onChangeText={setIfsc}
                />
              </>
            )}

            <Text style={styles.label}>Amount (INR ₹)</Text>
            <TextInput
              style={[styles.input, styles.amountInput]}
              placeholder="₹ 0.00"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
            />

            <Text style={styles.label}>Note (Optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="Dinner, Rent, etc."
              placeholderTextColor={COLORS.textMuted}
              value={note}
              onChangeText={setNote}
            />

            <Text style={styles.label}>UPI PIN (4–6 digits)</Text>
            <TextInput
              style={styles.input}
              placeholder="••••"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              value={pin}
              onChangeText={setPin}
            />

            <View style={styles.riskToggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.riskTitle}>Simulate High-Risk Activity</Text>
                <Text style={styles.riskSub}>Tests FraudShield real-time alert & flagging</Text>
              </View>
              <Switch value={simulateRisk} onValueChange={setSimulateRisk} trackColor={{ true: COLORS.warning }} />
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={handlePay} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Verify & Pay {amount ? `₹${amount}` : ''}</Text>}
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
};

const Row = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.detailRow}>
    <Text style={styles.detailLabel}>{label}</Text>
    <Text style={styles.detailValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg, paddingTop: 48 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginBottom: 12 },
  title: { color: COLORS.text, fontSize: 20, fontWeight: '700' },
  closeBtn: { padding: 6, backgroundColor: COLORS.surface, borderRadius: 20 },
  form: { padding: 20, paddingBottom: 40 },
  label: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 10 },
  input: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: COLORS.text, fontSize: 15 },
  amountInput: { fontSize: 24, fontWeight: '700' },
  accChip: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 12, marginRight: 10, minWidth: 160 },
  accChipActive: { borderColor: COLORS.primary, backgroundColor: 'rgba(16,185,129,0.12)' },
  accChipBank: { color: COLORS.text, fontWeight: '700', fontSize: 13 },
  accChipSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  riskToggleRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surface, borderRadius: 14, padding: 14, marginTop: 16, borderWidth: 1, borderColor: COLORS.border },
  riskTitle: { color: COLORS.text, fontWeight: '600', fontSize: 14 },
  riskSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  primaryBtn: { backgroundColor: COLORS.primary, borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 20 },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(239,68,68,0.12)', padding: 10, borderRadius: 10, marginBottom: 10 },
  errorText: { color: COLORS.danger, fontSize: 13, flex: 1 },
  receiptBox: { padding: 24, alignItems: 'center' },
  statusBadge: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  badgeOk: { backgroundColor: 'rgba(16,185,129,0.15)' },
  badgeWarn: { backgroundColor: 'rgba(245,158,11,0.15)' },
  receiptAmount: { fontSize: 34, fontWeight: '800', color: COLORS.text },
  receiptStatus: { color: COLORS.primary, fontWeight: '600', fontSize: 14, marginTop: 6 },
  receiptTo: { color: COLORS.textMuted, fontSize: 14, marginTop: 4, marginBottom: 20 },
  detailCard: { width: '100%', backgroundColor: COLORS.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: COLORS.border, gap: 12 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between' },
  detailLabel: { color: COLORS.textMuted, fontSize: 13 },
  detailValue: { color: COLORS.text, fontWeight: '600', fontSize: 13 },
});
