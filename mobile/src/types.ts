export type PaymentMode = 'qr' | 'upi' | 'bank_account' | 'self_transfer' | 'bill_pay';

export interface UserPublic {
  id: string;
  email: string;
  role: string;
  phone?: string | null;
}

export interface BankAccount {
  id: string;
  bank_name: string;
  account_number_last4: string;
  ifsc_code: string;
  account_holder_name: string;
  upi_id: string;
  balance_minor: number;
  is_primary: boolean;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  transaction_id: string;
  payment_mode: PaymentMode;
  recipient_name: string;
  recipient_upi_id?: string | null;
  recipient_account_last4?: string | null;
  recipient_ifsc?: string | null;
  amount_minor: number;
  currency: string;
  note?: string | null;
  status: 'completed' | 'flagged' | 'blocked';
  utr_number: string;
  risk_index: number;
  risk_tier: 'LOW' | 'MEDIUM' | 'HIGH';
  reasons: string[];
  created_at: string;
}

export interface RiskFeatures {
  new_device: boolean;
  international: boolean;
  tx_24h: number;
  distance_km: number;
  hour: number;
}
