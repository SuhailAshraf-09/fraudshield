import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { COLORS } from '../theme';
import { UserPublic } from '../types';

interface Props {
  user: UserPublic;
  demoMode: boolean;
  onNavigateBanks: () => void;
  onUpdateUser: (updated: UserPublic) => void;
  onLogout: () => void;
}

export const MoreScreen: React.FC<Props> = ({ user, demoMode, onNavigateBanks, onUpdateUser, onLogout }) => {
  const [appLock, setAppLock] = useState(false);
  const [fraudAlerts, setFraudAlerts] = useState(true);
  const [upiLite, setUpiLite] = useState(false);
  const [serverUrl, setServerUrl] = useState(api.getBaseUrl());
  const [showServer, setShowServer] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [displayName, setDisplayName] = useState(user.email);

  useEffect(() => {
    AsyncStorage.getItem('fs_pay_biometric_enabled').then((val) => {
      if (val === 'true') setAppLock(true);
    });
  }, []);

  const handleToggleAppLock = async (next: boolean) => {
    if (next) {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHw || !enrolled) {
        Alert.alert('Biometrics Unavailable', 'Please enroll Fingerprint or Face Unlock in your phone settings first.');
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Confirm Fingerprint or Face to enable App Lock',
      });
      if (!res.success) return;
    }
    setAppLock(next);
    await AsyncStorage.setItem('fs_pay_biometric_enabled', next ? 'true' : 'false');
  };

  const saveServer = async () => {
    await api.setBaseUrl(serverUrl);
    setShowServer(false);
    Alert.alert('Saved', 'Backend server URL updated.');
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.heading}>More & Settings</Text>

      {/* Profile Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(user.email?.[0] || 'U').toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.userPhone}>{user.email}</Text>
          <View style={styles.badgeRow}>
            <Ionicons name="shield-checkmark" size={13} color={COLORS.primary} />
            <Text style={styles.badgeText}>FraudShield Verified</Text>
          </View>
        </View>
        <TouchableOpacity onPress={() => setEditingProfile(!editingProfile)} style={{ padding: 6 }}>
          <Ionicons name={editingProfile ? 'close' : 'create-outline'} size={20} color={COLORS.primary} />
        </TouchableOpacity>
      </View>

      {editingProfile && (
        <View style={[styles.group, { padding: 14, gap: 10 }]}>
          <Text style={styles.rowTitle}>Update Display Name / Mobile</Text>
          <TextInput
            style={styles.input}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="Your Name or Mobile"
            placeholderTextColor={COLORS.textMuted}
          />
          <TouchableOpacity
            style={[styles.saveBtn, { paddingVertical: 10, alignItems: 'center' }]}
            onPress={() => {
              if (!displayName.trim()) return;
              onUpdateUser({ ...user, email: displayName.trim() });
              setEditingProfile(false);
              Alert.alert('Profile Updated', 'Your profile has been saved.');
            }}
          >
            <Text style={[styles.saveBtnText, { color: '#fff' }]}>Save Profile</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Security & FraudShield */}
      <Text style={styles.sectionLabel}>SECURITY & FRAUDSHIELD</Text>
      <View style={styles.group}>
        <ToggleRow
          icon="finger-print"
          title="Biometric / Face Lock"
          sub="Require fingerprint or face unlock on app open"
          value={appLock}
          onChange={handleToggleAppLock}
        />
        <ToggleRow
          icon="shield-half"
          title="Real-Time Fraud Alerts"
          sub="Warn before high-risk UPI or bank transfers"
          value={fraudAlerts}
          onChange={setFraudAlerts}
        />
        <ToggleRow
          icon="flash"
          title="UPI Lite (PIN-less ≤ ₹500)"
          sub="Instant small-value offline payments"
          value={upiLite}
          onChange={setUpiLite}
          last
        />
      </View>

      {/* Payment & Banking */}
      <Text style={styles.sectionLabel}>PAYMENTS & BANKING</Text>
      <View style={styles.group}>
        <LinkRow icon="business" title="Linked Bank Accounts" sub="Add, remove, or set primary bank" onPress={onNavigateBanks} />
        <LinkRow
          icon="repeat"
          title="UPI AutoPay & Mandates"
          sub="Manage recurring subscriptions"
          onPress={() => Alert.alert('UPI AutoPay', 'No active recurring mandates.')}
        />
        <LinkRow
          icon="speedometer"
          title="Daily Transfer Limit"
          sub="₹1,00,000 / day (NPCI Standard)"
          onPress={() => Alert.alert('Transfer Limit', 'Your daily UPI limit is ₹1,00,000.')}
          last
        />
      </View>

      {/* App & Support */}
      <Text style={styles.sectionLabel}>APP & SUPPORT</Text>
      <View style={styles.group}>
        <LinkRow
          icon="server"
          title="Backend Server URL"
          sub={serverUrl}
          onPress={() => setShowServer(!showServer)}
        />
        {showServer && (
          <View style={styles.serverBox}>
            <TextInput
              style={styles.input}
              value={serverUrl}
              onChangeText={setServerUrl}
              autoCapitalize="none"
              placeholderTextColor={COLORS.textMuted}
            />
            <TouchableOpacity style={styles.saveBtn} onPress={saveServer}>
              <Text style={styles.saveBtnText}>Save</Text>
            </TouchableOpacity>
          </View>
        )}
        <LinkRow
          icon="help-circle"
          title="24x7 Help & Dispute Center"
          sub="Report failed or suspicious transactions"
          onPress={() => Alert.alert('Help & Support', 'FraudShield Support is active 24x7.')}
        />
        <LinkRow
          icon="information-circle"
          title="About FraudShield Pay"
          sub="Version 1.0.0 · Android & iOS"
          onPress={() => Alert.alert('FraudShield Pay', 'Version 1.0.0 — Protected by FraudShield AI.')}
          last
        />
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
        <Ionicons name="log-out-outline" size={18} color={COLORS.danger} />
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
};

const ToggleRow = ({
  icon,
  title,
  sub,
  value,
  onChange,
  last,
}: {
  icon: any;
  title: string;
  sub: string;
  value: boolean;
  onChange: (v: boolean) => void;
  last?: boolean;
}) => (
  <View style={[styles.row, !last && styles.rowBorder]}>
    <Ionicons name={icon} size={20} color={COLORS.primary} style={{ width: 28 }} />
    <View style={{ flex: 1 }}>
      <Text style={styles.rowTitle}>{title}</Text>
      <Text style={styles.rowSub}>{sub}</Text>
    </View>
    <Switch value={value} onValueChange={onChange} trackColor={{ true: COLORS.primary }} />
  </View>
);

const LinkRow = ({
  icon,
  title,
  sub,
  onPress,
  last,
}: {
  icon: any;
  title: string;
  sub: string;
  onPress: () => void;
  last?: boolean;
}) => (
  <TouchableOpacity style={[styles.row, !last && styles.rowBorder]} onPress={onPress}>
    <Ionicons name={icon} size={20} color={COLORS.primary} style={{ width: 28 }} />
    <View style={{ flex: 1 }}>
      <Text style={styles.rowTitle}>{title}</Text>
      <Text style={styles.rowSub} numberOfLines={1}>{sub}</Text>
    </View>
    <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
  </TouchableOpacity>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 20, paddingBottom: 110 },
  heading: { color: COLORS.text, fontSize: 22, fontWeight: '800', marginBottom: 16 },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: COLORS.surface, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: COLORS.border, marginBottom: 20 },
  avatar: { width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(212,175,55,0.16)', borderWidth: 1, borderColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: COLORS.primary, fontSize: 20, fontWeight: '800' },
  userPhone: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  badgeText: { color: COLORS.textMuted, fontSize: 12 },
  sectionLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.8, marginBottom: 8, marginLeft: 4 },
  group: { backgroundColor: COLORS.surface, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, marginBottom: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: COLORS.border },
  rowTitle: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  rowSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  serverBox: { flexDirection: 'row', gap: 8, padding: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  input: { flex: 1, backgroundColor: COLORS.bg, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, color: COLORS.text, fontSize: 12 },
  saveBtn: { backgroundColor: COLORS.primary, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
  saveBtnText: { color: '#000', fontWeight: '800', fontSize: 12 },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)', borderRadius: 16, paddingVertical: 14, marginTop: 6 },
  logoutText: { color: COLORS.danger, fontWeight: '700', fontSize: 15 },
});
