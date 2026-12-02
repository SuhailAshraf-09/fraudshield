import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, SafeAreaView, ScrollView, StatusBar as RNStatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { api, formatINR } from './src/api';
import { COLORS } from './src/theme';
import { BankAccount, PaymentMode, PaymentRecord, UserPublic } from './src/types';
import { AuthScreen } from './src/screens/AuthScreen';
import { ScannerModal } from './src/screens/ScannerModal';
import { SendMoneyModal } from './src/screens/SendMoneyModal';
import { BankAccountsScreen } from './src/screens/BankAccountsScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { MoreScreen } from './src/screens/MoreScreen';

type Tab = 'home' | 'banks' | 'history' | 'more';

const DEMO_ACCOUNTS: BankAccount[] = [
  {
    id: 'demo_hdfc',
    bank_name: 'HDFC Bank',
    account_number_last4: '4821',
    ifsc_code: 'HDFC0001234',
    account_holder_name: 'Demo User',
    upi_id: 'demo.4821@hdfcbank',
    balance_minor: 4520000,
    is_primary: true,
    created_at: new Date().toISOString(),
  },
  {
    id: 'demo_sbi',
    bank_name: 'State Bank of India (SBI)',
    account_number_last4: '9012',
    ifsc_code: 'SBIN0004321',
    account_holder_name: 'Demo User',
    upi_id: 'demo.9012@sbi',
    balance_minor: 1850000,
    is_primary: false,
    created_at: new Date().toISOString(),
  },
];

const QUICK_CONTACTS = [
  { initials: 'RS', name: 'Rahul', upiId: 'rahul@okaxis', color: '#6366F1' },
  { initials: 'AK', name: 'Ananya', upiId: 'ananya@ybl', color: '#EC4899' },
  { initials: 'PM', name: 'Priya', upiId: 'priya@okicici', color: '#10B981' },
  { initials: 'VS', name: 'Vikram', upiId: 'vikram@sbi', color: '#F59E0B' },
  { initials: 'NK', name: 'Neha', upiId: 'neha@hdfcbank', color: '#38BDF8' },
];

export default function App() {
  const [initializing, setInitializing] = useState(true);
  const [user, setUser] = useState<UserPublic | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [locked, setLocked] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const appState = useRef(AppState.currentState);
  const [tab, setTab] = useState<Tab>('home');
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [history, setHistory] = useState<PaymentRecord[]>([]);
  const [showBalance, setShowBalance] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [sendModal, setSendModal] = useState<{
    visible: boolean;
    mode: PaymentMode;
    prefill?: { upiId?: string; name?: string; amount?: string; note?: string };
  }>({ visible: false, mode: 'upi' });

  const handleLogout = async () => {
    await api.logout();
    await AsyncStorage.multiRemove(['fs_pay_user', 'fs_pay_demo']);
    setLocked(false);
    setUser(null);
    setAccounts([]);
    setHistory([]);
    setTab('home');
  };

  const promptBiometric = async () => {
    setAuthError(null);
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock FraudShield Pay',
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });
    if (res.success) {
      setLocked(false);
    } else {
      setAuthError('Biometric / Face verification failed. Try again.');
    }
  };

  useEffect(() => {
    (async () => {
      await api.init();
      const [savedUser, savedDemo, bioEnabled] = await Promise.all([
        AsyncStorage.getItem('fs_pay_user'),
        AsyncStorage.getItem('fs_pay_demo'),
        AsyncStorage.getItem('fs_pay_biometric_enabled'),
      ]);
      if (savedUser) {
        setUser(JSON.parse(savedUser));
        setDemoMode(savedDemo === 'true');
        if (bioEnabled === 'true') {
          setLocked(true);
          promptBiometric();
        }
      } else if (api.getToken()) {
        try {
          const me = await api.me();
          setUser(me);
        } catch {
          await api.logout();
        }
      }
      setInitializing(false);
    })();

    const sub = AppState.addEventListener('change', async (nextState) => {
      if (appState.current.match(/inactive|background/) && nextState === 'active') {
        const bioEnabled = await AsyncStorage.getItem('fs_pay_biometric_enabled');
        const savedUser = await AsyncStorage.getItem('fs_pay_user');
        if (bioEnabled === 'true' && savedUser) {
          setLocked(true);
          promptBiometric();
        }
      }
      appState.current = nextState;
    });
    return () => sub.remove();
  }, []);

  const refreshData = async () => {
    if (!user || demoMode) return;
    try {
      const [accs, hist] = await Promise.all([api.listBankAccounts(), api.getHistory()]);
      setAccounts(accs);
      setHistory(hist);
    } catch {
      // ignore transient errors
    }
  };

  useEffect(() => {
    if (user && !demoMode) {
      refreshData();
    } else if (user && demoMode && accounts.length === 0) {
      setAccounts(DEMO_ACCOUNTS);
    }
  }, [user, demoMode]);

  if (initializing) {
    return (
      <SafeAreaView style={[styles.safe, { justifyContent: 'center', alignItems: 'center' }]}>
        <StatusBar style="light" />
        <Ionicons name="shield-checkmark" size={52} color={COLORS.primary} />
      </SafeAreaView>
    );
  }

  if (!user) {
    return (
      <>
        <StatusBar style="light" />
        <AuthScreen
          onAuthenticated={async (u, isDemo) => {
            await AsyncStorage.setItem('fs_pay_user', JSON.stringify(u));
            await AsyncStorage.setItem('fs_pay_demo', isDemo ? 'true' : 'false');
            setDemoMode(isDemo);
            setUser(u);
          }}
        />
      </>
    );
  }

  if (locked) {
    return (
      <SafeAreaView style={[styles.safe, { justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <StatusBar style="light" />
        <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: 'rgba(124,58,237,0.18)', borderWidth: 1, borderColor: COLORS.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 18 }}>
          <Ionicons name="finger-print" size={42} color={COLORS.primary} />
        </View>
        <Text style={{ color: COLORS.text, fontSize: 22, fontWeight: '800' }}>FraudShield Pay Locked</Text>
        <Text style={{ color: COLORS.textMuted, fontSize: 13, textAlign: 'center', marginTop: 8, marginBottom: 24 }}>
          {authError || 'Verify with Fingerprint or Face Unlock to continue'}
        </Text>
        <TouchableOpacity style={{ backgroundColor: COLORS.primary, paddingHorizontal: 28, paddingVertical: 14, borderRadius: 14 }} onPress={promptBiometric}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>Unlock Now</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const primaryAccount = accounts.find((a) => a.is_primary) || accounts[0];
  const userInitial = (user.email?.[0] || 'F').toUpperCase();

  const handlePaymentSuccess = (record: PaymentRecord) => {
    if (demoMode) {
      setHistory((prev) => [record, ...prev]);
      setAccounts((prev) =>
        prev.map((a) => (a.id === primaryAccount?.id ? { ...a, balance_minor: Math.max(0, a.balance_minor - record.amount_minor) } : a))
      );
    } else {
      refreshData();
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />

      {/* Top Header */}
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{userInitial}</Text>
          </View>
          <View>
            <Text style={styles.brandText}>FraudShield Pay</Text>
            <View style={styles.shieldRow}>
              <Ionicons name="shield-checkmark" size={12} color={COLORS.primary} />
              <Text style={styles.shieldText}>AI Fraud Protection Active</Text>
            </View>
          </View>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color={COLORS.textMuted} />
        </TouchableOpacity>
      </View>

      {tab === 'home' && (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.homeContent} showsVerticalScrollIndicator={false}>
          {/* Electric Blue-Violet Balance Card */}
          <LinearGradient colors={['#0284C7', '#2563EB', '#6D28D9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.balanceCard}>
            <View style={styles.cardTopRow}>
              <View style={styles.bankPill}>
                <Ionicons name="business" size={13} color="#A7F3D0" />
                <Text style={styles.balanceLabel}>
                  {primaryAccount ? `${primaryAccount.bank_name} •••• ${primaryAccount.account_number_last4}` : 'No Bank Linked'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setShowBalance(!showBalance)} style={styles.eyeBtn}>
                <Ionicons name={showBalance ? 'eye-outline' : 'eye-off-outline'} size={18} color="#CBD5E1" />
              </TouchableOpacity>
            </View>

            <Text style={styles.balanceValue}>
              {primaryAccount ? (showBalance ? formatINR(primaryAccount.balance_minor) : '₹ ••••••') : '₹0.00'}
            </Text>

            <View style={styles.cardBottomRow}>
              <Text style={styles.upiLine}>{primaryAccount ? primaryAccount.upi_id : 'Tap Banks tab to link an account'}</Text>
              <TouchableOpacity style={styles.cardActionBtn} onPress={() => setTab('banks')}>
                <Text style={styles.cardActionText}>Manage</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>

          {/* Spend & FraudShield Insights Strip */}
          <View style={styles.statsRow}>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>This Month</Text>
              <Text style={styles.statValue}>₹14,280</Text>
              <Text style={styles.statSub}>12 UPI payments</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>Rewards</Text>
              <Text style={[styles.statValue, { color: COLORS.accent }]}>1,240 pts</Text>
              <Text style={styles.statSub}>₹310 cashback</Text>
            </View>
          </View>

          {/* Rewards Banner */}
          <LinearGradient colors={['#312E81', '#5B21B6', '#7C3AED']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.promoBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.promoTitle}>5% Instant Cashback</Text>
              <Text style={styles.promoSub}>Scan any merchant QR & earn POPcoins</Text>
            </View>
            <TouchableOpacity style={styles.promoBtn} onPress={() => setScannerOpen(true)}>
              <Text style={styles.promoBtnText}>Scan Now</Text>
            </TouchableOpacity>
          </LinearGradient>

          {/* Money Transfers */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Money Transfers</Text>
            <View style={styles.quickGrid}>
              <QuickTile icon="qr-code" label="Scan Any QR" accent="#10B981" onPress={() => setScannerOpen(true)} />
              <QuickTile icon="at" label="Pay UPI ID" accent="#38BDF8" onPress={() => setSendModal({ visible: true, mode: 'upi' })} />
              <QuickTile icon="business" label="Bank A/C" accent="#6366F1" onPress={() => setSendModal({ visible: true, mode: 'bank_account' })} />
              <QuickTile icon="swap-horizontal" label="Self Transfer" accent="#F59E0B" onPress={() => setSendModal({ visible: true, mode: 'self_transfer' })} />
            </View>
          </View>

          {/* Quick People */}
          <Text style={styles.sectionHeader}>People</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.peopleScroll}>
            {QUICK_CONTACTS.map((c) => (
              <TouchableOpacity
                key={c.upiId}
                style={styles.personItem}
                onPress={() => setSendModal({ visible: true, mode: 'upi', prefill: { name: c.name, upiId: c.upiId } })}
              >
                <View style={[styles.personAvatar, { backgroundColor: `${c.color}25`, borderColor: c.color }]}>
                  <Text style={[styles.personInitials, { color: c.color }]}>{c.initials}</Text>
                </View>
                <Text style={styles.personName}>{c.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Bills & Recharges */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Bills & Recharges</Text>
            <View style={styles.quickGrid}>
              <QuickTile
                icon="phone-portrait"
                label="Mobile"
                accent="#EC4899"
                onPress={() => setSendModal({ visible: true, mode: 'bill_pay', prefill: { name: 'Jio Prepaid', upiId: 'jio@okaxis', note: 'Mobile Recharge' } })}
              />
              <QuickTile
                icon="flash"
                label="Electricity"
                accent="#F59E0B"
                onPress={() => setSendModal({ visible: true, mode: 'bill_pay', prefill: { name: 'State Power', upiId: 'power@sbi', note: 'Electricity Bill' } })}
              />
              <QuickTile
                icon="tv"
                label="DTH"
                accent="#8B5CF6"
                onPress={() => setSendModal({ visible: true, mode: 'bill_pay', prefill: { name: 'Tata Play', upiId: 'tataplay@icici', note: 'DTH Recharge' } })}
              />
              <QuickTile
                icon="car"
                label="FASTag"
                accent="#10B981"
                onPress={() => setSendModal({ visible: true, mode: 'bill_pay', prefill: { name: 'NHAI FASTag', upiId: 'fastag@hdfcbank', note: 'Toll Recharge' } })}
              />
            </View>
          </View>

          {/* Recent Activity */}
          <View style={styles.recentHeader}>
            <Text style={styles.sectionHeader}>Recent Activity</Text>
            {history.length > 0 && (
              <TouchableOpacity onPress={() => setTab('history')}>
                <Text style={styles.seeAll}>See All</Text>
              </TouchableOpacity>
            )}
          </View>

          {history.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="sparkles-outline" size={24} color={COLORS.primary} />
              <Text style={styles.emptyText}>No payments yet. Tap Scan Any QR or pick a contact above!</Text>
            </View>
          ) : (
            history.slice(0, 4).map((item) => (
              <View key={item.id} style={styles.txRow}>
                <View style={[styles.txIcon, item.status === 'flagged' ? styles.txIconWarn : styles.txIconOk]}>
                  <Ionicons
                    name={item.status === 'flagged' ? 'warning' : 'arrow-up'}
                    size={18}
                    color={item.status === 'flagged' ? COLORS.warning : COLORS.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txName}>{item.recipient_name}</Text>
                  <Text style={styles.txSub}>{item.payment_mode.toUpperCase()} · {item.risk_tier} RISK</Text>
                </View>
                <Text style={styles.txAmt}>-{formatINR(item.amount_minor)}</Text>
              </View>
            ))
          )}
        </ScrollView>
      )}

      {tab === 'banks' && (
        <BankAccountsScreen
          accounts={accounts}
          demoMode={demoMode}
          onRefresh={refreshData}
          onAddDemoAccount={(acc) => setAccounts((prev) => [...prev, acc])}
          onSetDemoPrimary={(id) => setAccounts((prev) => prev.map((a) => ({ ...a, is_primary: a.id === id })))}
          onDeleteDemoAccount={(id) => setAccounts((prev) => prev.filter((a) => a.id !== id))}
        />
      )}

      {tab === 'history' && <HistoryScreen history={history} />}

      {tab === 'more' && (
        <MoreScreen
          user={user}
          demoMode={demoMode}
          onNavigateBanks={() => setTab('banks')}
          onUpdateUser={async (updated) => {
            setUser(updated);
            await AsyncStorage.setItem('fs_pay_user', JSON.stringify(updated));
          }}
          onLogout={handleLogout}
        />
      )}

      {/* Bottom Navigation */}
      <View style={styles.bottomNav}>
        <NavBtn icon="home" label="Home" active={tab === 'home'} onPress={() => setTab('home')} />
        <NavBtn icon="business" label="Banks" active={tab === 'banks'} onPress={() => setTab('banks')} />
        <TouchableOpacity style={styles.scanFab} onPress={() => setScannerOpen(true)}>
          <Ionicons name="qr-code-outline" size={26} color="#fff" />
        </TouchableOpacity>
        <NavBtn icon="receipt" label="History" active={tab === 'history'} onPress={() => setTab('history')} />
        <NavBtn icon="grid" label="More" active={tab === 'more'} onPress={() => setTab('more')} />
      </View>

      <ScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanned={(data) => {
          setScannerOpen(false);
          setSendModal({ visible: true, mode: 'qr', prefill: data });
        }}
      />

      <SendMoneyModal
        visible={sendModal.visible}
        mode={sendModal.mode}
        accounts={accounts}
        demoMode={demoMode}
        prefill={sendModal.prefill}
        onClose={() => setSendModal({ ...sendModal, visible: false })}
        onSuccess={handlePaymentSuccess}
      />
    </SafeAreaView>
  );
}

const QuickTile = ({ icon, label, accent, onPress }: { icon: any; label: string; accent: string; onPress: () => void }) => (
  <TouchableOpacity style={styles.tile} onPress={onPress}>
    <View style={[styles.tileIcon, { backgroundColor: `${accent}1A`, borderColor: `${accent}40` }]}>
      <Ionicons name={icon} size={22} color={accent} />
    </View>
    <Text style={styles.tileLabel}>{label}</Text>
  </TouchableOpacity>
);

const NavBtn = ({ icon, label, active, onPress }: { icon: any; label: string; active: boolean; onPress: () => void }) => (
  <TouchableOpacity style={styles.navBtn} onPress={onPress}>
    <Ionicons name={icon} size={22} color={active ? COLORS.primary : COLORS.textMuted} />
    <Text style={[styles.navLabel, active && { color: COLORS.primary }]}>{label}</Text>
  </TouchableOpacity>
);

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg, paddingTop: Platform.OS === 'android' ? (RNStatusBar.currentHeight || 28) + 6 : 0 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(16,185,129,0.18)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.45)', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: COLORS.primary, fontSize: 16, fontWeight: '800' },
  brandText: { color: COLORS.text, fontSize: 17, fontWeight: '800' },
  shieldRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  shieldText: { color: COLORS.textMuted, fontSize: 11, fontWeight: '500' },
  demoPill: { backgroundColor: 'rgba(99,102,241,0.22)', color: COLORS.indigo, fontSize: 9, fontWeight: '800', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, marginLeft: 4 },
  logoutBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border },
  scroll: { flex: 1 },
  homeContent: { padding: 18, paddingBottom: 110 },
  balanceCard: { borderRadius: 24, padding: 22, marginBottom: 18, borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)' },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bankPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.28)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  balanceLabel: { color: '#A7F3D0', fontSize: 12, fontWeight: '600' },
  eyeBtn: { padding: 4 },
  balanceValue: { color: '#fff', fontSize: 34, fontWeight: '800', marginTop: 14, letterSpacing: 0.5 },
  cardBottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  upiLine: { color: '#CBD5E1', fontSize: 12 },
  cardActionBtn: { backgroundColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  cardActionText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  sectionCard: { backgroundColor: COLORS.surface, borderRadius: 22, padding: 16, marginBottom: 18, borderWidth: 1, borderColor: COLORS.border },
  sectionTitle: { color: COLORS.text, fontSize: 15, fontWeight: '700', marginBottom: 14 },
  sectionHeader: { color: COLORS.text, fontSize: 16, fontWeight: '700', marginBottom: 12 },
  quickGrid: { flexDirection: 'row', justifyContent: 'space-between' },
  tile: { width: '23%', alignItems: 'center', gap: 8 },
  tileIcon: { width: 54, height: 54, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { color: COLORS.text, fontSize: 11, fontWeight: '600', textAlign: 'center' },
  peopleScroll: { marginBottom: 18 },
  personItem: { alignItems: 'center', marginRight: 16, gap: 6 },
  personAvatar: { width: 54, height: 54, borderRadius: 27, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  personInitials: { fontSize: 16, fontWeight: '800' },
  personName: { color: COLORS.text, fontSize: 12, fontWeight: '600' },
  recentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  seeAll: { color: COLORS.primary, fontSize: 13, fontWeight: '700', marginBottom: 12 },
  emptyCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.surface, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border },
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  statCard: { flex: 1, backgroundColor: COLORS.surface, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  statLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '600' },
  statValue: { color: COLORS.text, fontSize: 20, fontWeight: '800', marginTop: 4 },
  statSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  promoBanner: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, padding: 16, marginBottom: 18, borderWidth: 1, borderColor: 'rgba(139,92,246,0.4)' },
  promoTitle: { color: '#fff', fontSize: 15, fontWeight: '800' },
  promoSub: { color: '#DDD6FE', fontSize: 11, marginTop: 2 },
  promoBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  promoBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  emptyText: { color: COLORS.textMuted, fontSize: 13, flex: 1 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.surface, padding: 14, borderRadius: 16, marginBottom: 8, borderWidth: 1, borderColor: COLORS.border },
  txIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  txIconOk: { backgroundColor: 'rgba(16,185,129,0.15)' },
  txIconWarn: { backgroundColor: 'rgba(245,158,11,0.15)' },
  txName: { color: COLORS.text, fontWeight: '700', fontSize: 14 },
  txSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  txAmt: { color: COLORS.text, fontWeight: '700', fontSize: 14 },
  bottomNav: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 10, paddingBottom: 16 },
  navBtn: { alignItems: 'center', gap: 3 },
  navLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '600' },
  scanFab: { width: 58, height: 58, borderRadius: 29, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center', marginTop: -28, shadowColor: COLORS.primary, shadowOpacity: 0.5, shadowRadius: 10, elevation: 8 },
});
