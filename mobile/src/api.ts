import AsyncStorage from '@react-native-async-storage/async-storage';
import { BankAccount, PaymentMode, PaymentRecord, RiskFeatures, UserPublic } from './types';

const TOKEN_KEY = 'fs_pay_token';
const BASE_URL_KEY = 'fs_pay_base_url';

export class PaymentApiClient {
  private baseUrl = 'http://127.0.0.1:8000';
  private token: string | null = null;

  async init() {
    const savedUrl = await AsyncStorage.getItem(BASE_URL_KEY);
    if (savedUrl) this.baseUrl = savedUrl;
    this.token = await AsyncStorage.getItem(TOKEN_KEY);
  }

  getBaseUrl() {
    return this.baseUrl;
  }

  async setBaseUrl(url: string) {
    this.baseUrl = url.replace(/\/+$/, '');
    await AsyncStorage.setItem(BASE_URL_KEY, this.baseUrl);
  }

  getToken() {
    return this.token;
  }

  async logout() {
    this.token = null;
    await AsyncStorage.removeItem(TOKEN_KEY);
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }
    const res = await this.fetchWithFallback(path, { ...options, headers });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
      throw new Error(err.detail || `Request failed (${res.status})`);
    }
    if (res.status === 204) return undefined as T;
    return res.json();
  }

  // Works both over USB (adb reverse -> 127.0.0.1) and Wi-Fi (PC LAN IP).
  private static NETWORK_FALLBACKS = ['http://127.0.0.1:8000', 'http://192.168.1.50:8000'];

  private async fetchWithFallback(path: string, init: RequestInit): Promise<Response> {
    const urls = [this.baseUrl, ...PaymentApiClient.NETWORK_FALLBACKS.filter((u) => u !== this.baseUrl)];
    let lastError: unknown = null;
    for (const base of urls) {
      try {
        const res = await fetch(`${base}${path}`, init);
        if (base !== this.baseUrl) this.baseUrl = base;
        return res;
      } catch (e) {
        lastError = e;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Network request failed');
  }

  async login(identifier: string, password: string): Promise<UserPublic> {
    const id = identifier.trim();
    const body = /^\d{10}$/.test(id) ? { phone: id, password } : { email: id, password };
    const data = await this.request<{ access_token: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    this.token = data.access_token;
    await AsyncStorage.setItem(TOKEN_KEY, data.access_token);
    return this.me();
  }

  async register(identifier: string, password: string): Promise<UserPublic> {
    const id = identifier.trim();
    const body = /^\d{10}$/.test(id) ? { phone: id, password, role: 'analyst' } : { email: id, password, role: 'analyst' };
    await this.request<UserPublic>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return this.login(id, password);
  }

  async resolveRecipient(identifier: string): Promise<{
    found: boolean;
    name?: string | null;
    upi_id?: string | null;
    phone?: string | null;
    bank_name?: string | null;
  }> {
    return this.request(`/api/v1/resolve?identifier=${encodeURIComponent(identifier.trim())}`);
  }

  async me(): Promise<UserPublic> {
    return this.request<UserPublic>('/api/v1/auth/me');
  }

  async listBankAccounts(): Promise<BankAccount[]> {
    return this.request<BankAccount[]>('/api/v1/bank-accounts');
  }

  async addBankAccount(payload: {
    bank_name: string;
    account_number: string;
    ifsc_code: string;
    account_holder_name: string;
    upi_id?: string;
    upi_pin: string;
  }): Promise<BankAccount> {
    return this.request<BankAccount>('/api/v1/bank-accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async setPrimaryAccount(accountId: string): Promise<BankAccount> {
    return this.request<BankAccount>(`/api/v1/bank-accounts/${accountId}/primary`, {
      method: 'PATCH',
    });
  }

  async deleteBankAccount(accountId: string): Promise<void> {
    return this.request<void>(`/api/v1/bank-accounts/${accountId}`, {
      method: 'DELETE',
    });
  }

  async checkBalance(accountId: string, upi_pin: string): Promise<{ balance_minor: number; bank_name: string }> {
    return this.request(`/api/v1/bank-accounts/${accountId}/balance`, {
      method: 'POST',
      body: JSON.stringify({ upi_pin }),
    });
  }

  async sendPayment(payload: {
    source_account_id: string;
    payment_mode: PaymentMode;
    recipient_name: string;
    recipient_upi_id?: string;
    recipient_phone?: string;
    recipient_account_number?: string;
    recipient_ifsc?: string;
    amount_minor: number;
    note?: string;
    upi_pin: string;
    merchant_category?: string;
    features?: RiskFeatures;
  }): Promise<PaymentRecord> {
    return this.request<PaymentRecord>('/api/v1/payments/send', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        currency: 'INR',
        features: payload.features || {
          new_device: false,
          international: false,
          tx_24h: 1,
          distance_km: 2,
          hour: new Date().getHours(),
        },
      }),
    });
  }

  async getHistory(): Promise<PaymentRecord[]> {
    return this.request<PaymentRecord[]>('/api/v1/payments/history');
  }
}

export const api = new PaymentApiClient();

export function formatINR(amountMinor: number): string {
  const rupees = amountMinor / 100;
  return `₹${rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function parseUpiQrUri(raw: string): { upiId: string; name: string; amount?: string; note?: string } | null {
  const trimmed = raw.trim();
  if (trimmed.toLowerCase().startsWith('upi://pay')) {
    const query = trimmed.split('?')[1] || '';
    const params = new URLSearchParams(query);
    const pa = params.get('pa');
    if (!pa) return null;
    return {
      upiId: pa,
      name: params.get('pn') || pa.split('@')[0],
      amount: params.get('am') || undefined,
      note: params.get('tn') || undefined,
    };
  }
  if (trimmed.includes('@') && !trimmed.includes(' ')) {
    return { upiId: trimmed, name: trimmed.split('@')[0] };
  }
  return null;
}
