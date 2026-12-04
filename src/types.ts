export type GamePhase = 'waiting' | 'flying' | 'crashed';

export interface UserProfile {
  id: number | 'admin';
  email: string;
  username: string;
  full_name?: string;
  phone?: string;
  role: 'user' | 'admin';
  balance: number;
}

export interface RoundRecord {
  round_number: number;
  crash_multiplier: number;
  server_seed: string;
  server_seed_hash: string;
  client_seed: string;
  nonce: number;
  started_at: string;
  crashed_at: string;
}

export interface BetRecord {
  id: number;
  round_number: number;
  user_id?: number;
  username: string;
  panel_index: 1 | 2;
  amount: number;
  auto_cashout: number | null;
  cashout_multiplier: number | null;
  payout: number;
  status: 'active' | 'cashed_out' | 'lost';
  created_at: string;
}

export interface GameStateSnapshot {
  phase: GamePhase;
  roundNumber: number;
  serverSeedHash: string;
  currentMultiplier: number;
  waitingEndsAt: number;
  waitingRemainingMs: number;
  flightElapsedMs: number;
  lastCrashMultiplier: number | null;
  bets: BetRecord[];
  queuedBets: BetRecord[];
  history: RoundRecord[];
}

export interface PaymentMethodSetting {
  method: 'telebirr' | 'cbe';
  account_number: string;
  account_name: string;
  instructions: string;
  updated_at: string;
}

export interface DepositRecord {
  id: number;
  user_id?: number;
  username?: string;
  user_email?: string;
  user_current_balance?: number;
  method: 'telebirr' | 'cbe';
  amount: number;
  reference_id: string;
  sender_account: string;
  sender_name: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_note: string;
  reviewed_by?: string;
  reviewed_at?: string | null;
  created_at: string;
  screenshot_url?: string;
  screenshot_data_url?: string;
}

export interface AnalyticsSummary {
  totalRounds: number;
  sampleSize: number;
  avgMultiplier: number;
  medianMultiplier: number;
  maxMultiplier: number;
  minMultiplier: number;
  currentLowStreak: number;
  maxLowStreak: number;
  roundsSince10x: number;
  over2xRate: number;
  over10xRate: number;
  distribution: {
    under1_5: number;
    between1_5_2: number;
    between2_5: number;
    between5_10: number;
    over10: number;
  };
}

export interface AuditLogEntry {
  id: number;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string;
  details: string;
  ip_address: string;
  created_at: string;
}

export interface AdminUserRow {
  id: number;
  email: string;
  username: string;
  full_name?: string;
  phone: string;
  balance: number;
  is_frozen: number;
  created_at: string;
  total_wagered: number;
  total_won: number;
}
