import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import { apiFetch, fetchAuthenticatedBlobUrl, getAuthenticatedImageUrl } from '../lib/api';
import type {
  AdminUserRow,
  AuditLogEntry,
  DepositRecord,
  PaymentMethodSetting,
  UserProfile,
} from '../types';
import { CbeBankLogo, TelebirrLogo } from './PaymentLogos';

interface AdminPanelProps {
  user: UserProfile | null;
  onAdminAuthenticated: (token: string, profile: UserProfile) => void;
  onToast: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

interface DepositStats {
  pendingCount: number;
  pendingVolume: number;
  approvedCount: number;
  approvedVolume: number;
  rejectedCount: number;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  user,
  onAdminAuthenticated,
  onToast,
}) => {
  // Auth state
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [email, setEmail] = useState('yonasdesalegntak@gmail.com');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Admin workspace state
  const [activeTab, setActiveTab] = useState<'deposits' | 'payments' | 'users' | 'audit'>('deposits');
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [stats, setStats] = useState<DepositStats | null>(null);
  const [selectedDeposit, setSelectedDeposit] = useState<DepositRecord | null>(null);
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [screenshotLoading, setScreenshotLoading] = useState(false);
  const [adminNote, setAdminNote] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodSetting[]>([]);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  useEffect(() => {
    if (user?.role === 'admin') return;
    setStatusError(null);
    apiFetch<{ needsSetup: boolean; adminEmailHint: string }>('/api/admin/status')
      .then((res) => {
        setNeedsSetup(res.needsSetup);
        if (res.adminEmailHint) setEmail(res.adminEmailHint);
      })
      .catch((err) => {
        setNeedsSetup(false);
        setStatusError(err instanceof Error ? err.message : 'Unable to reach admin API.');
      });
  }, [user?.role]);

  const loadAdminDeposits = () => {
    apiFetch<{ deposits: DepositRecord[]; stats: DepositStats }>(
      `/api/admin/deposits?status=${statusFilter}`
    )
      .then((res) => {
        setDeposits(res.deposits);
        setStats(res.stats);
        if (selectedDeposit) {
          const updated = res.deposits.find((d) => d.id === selectedDeposit.id) || null;
          setSelectedDeposit(updated);
        }
      })
      .catch((err) => onToast(err.message, 'error'));
  };

  const loadPaymentSettings = () => {
    apiFetch<{ methods: PaymentMethodSetting[] }>('/api/payments/methods')
      .then((res) => setPaymentMethods(res.methods))
      .catch(() => {});
  };

  const loadUsers = () => {
    apiFetch<{ users: AdminUserRow[] }>('/api/admin/users')
      .then((res) => setUsersList(res.users))
      .catch(() => {});
  };

  const loadAuditLogs = () => {
    apiFetch<{ logs: AuditLogEntry[] }>('/api/admin/audit-logs')
      .then((res) => setAuditLogs(res.logs))
      .catch(() => {});
  };

  useEffect(() => {
    if (user?.role !== 'admin') return;
    loadAdminDeposits();
    if (activeTab === 'payments') loadPaymentSettings();
    if (activeTab === 'users') loadUsers();
    if (activeTab === 'audit') loadAuditLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.role, activeTab, statusFilter]);

  // Securely fetch screenshot with Bearer token when a deposit is selected
  useEffect(() => {
    let active = true;
    let currentObjUrl: string | null = null;

    if (!selectedDeposit || user?.role !== 'admin') {
      setScreenshotUrl(null);
      return;
    }

    // 1. If base64 data URL is already embedded in the deposit payload, display instantly
    if (selectedDeposit.screenshot_data_url) {
      setScreenshotUrl(selectedDeposit.screenshot_data_url);
      setScreenshotLoading(false);
      return;
    }

    // 2. Fetch authenticated screenshot with fallback to direct authenticated URL
    setScreenshotLoading(true);
    fetchAuthenticatedBlobUrl(`/api/deposits/${selectedDeposit.id}/screenshot`)
      .then((objUrl) => {
        if (!active) {
          URL.revokeObjectURL(objUrl);
          return;
        }
        currentObjUrl = objUrl;
        setScreenshotUrl(objUrl);
      })
      .catch(() => {
        if (active) {
          // Direct fallback using query token
          const directUrl = getAuthenticatedImageUrl(`/api/deposits/${selectedDeposit.id}/screenshot`);
          setScreenshotUrl(directUrl);
        }
      })
      .finally(() => {
        if (active) setScreenshotLoading(false);
      });

    return () => {
      active = false;
      if (currentObjUrl && currentObjUrl.startsWith('blob:')) {
        URL.revokeObjectURL(currentObjUrl);
      }
    };
  }, [selectedDeposit?.id, selectedDeposit?.screenshot_data_url, user?.role]);

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needsSetup && password !== confirmPassword) {
      onToast('Passwords do not match.', 'error');
      return;
    }
    setAuthBusy(true);
    try {
      const endpoint = needsSetup ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await apiFetch<{ token: string; user: UserProfile }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setPassword('');
      setConfirmPassword('');
      onAdminAuthenticated(res.token, res.user);
      onToast('Administrator session verified.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Admin authentication failed', 'error');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleApproveDeposit = async (id: number) => {
    setActionBusy(true);
    try {
      await apiFetch(`/api/admin/deposits/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ note: adminNote || 'Verified receipt and credited ETB wallet' }),
      });
      setAdminNote('');
      onToast('Deposit approved and user ETB wallet credited.', 'success');
      loadAdminDeposits();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Approval failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRejectDeposit = async (id: number) => {
    setActionBusy(true);
    try {
      await apiFetch(`/api/admin/deposits/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ note: adminNote || 'Screenshot or reference could not be verified' }),
      });
      setAdminNote('');
      onToast('Deposit rejected.', 'info');
      loadAdminDeposits();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Rejection failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSavePaymentMethod = async (setting: PaymentMethodSetting) => {
    try {
      await apiFetch('/api/admin/payment-settings', {
        method: 'PUT',
        body: JSON.stringify({
          method: setting.method,
          accountNumber: setting.account_number,
          accountName: setting.account_name,
          instructions: setting.instructions,
        }),
      });
      onToast(`${setting.method.toUpperCase()} payment settings updated.`, 'success');
      loadPaymentSettings();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleToggleFreeze = async (userId: number) => {
    try {
      await apiFetch(`/api/admin/users/${userId}/toggle-freeze`, { method: 'POST' });
      loadUsers();
      onToast('Player account status updated.', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update user', 'error');
    }
  };

  // Unauthenticated Admin Gate
  if (user?.role !== 'admin') {
    return (
      <section className="max-w-md mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center">
              <Lock className="w-5 h-5 text-[#E50914]" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                {needsSetup ? 'Initialize Admin Security' : 'Administrator Verification'}
              </h1>
              <p className="text-xs text-slate-600">
                {needsSetup
                  ? 'First-run claim: bind & hash your admin password with scrypt.'
                  : 'Protected by rate limiting, brute-force lockout & HMAC tokens.'}
              </p>
            </div>
          </div>

          {statusError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
              {statusError}
            </div>
          )}

          <form onSubmit={handleAdminAuth} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Admin Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#E50914] focus:ring-2 focus:ring-[#E50914]/15"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter administrator password"
                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E50914] focus:ring-2 focus:ring-[#E50914]/15"
              />
            </div>

            {needsSetup && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Confirm Admin Password</label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E50914] focus:ring-2 focus:ring-[#E50914]/15"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy || needsSetup === null}
              className="w-full py-2.5 rounded-xl bg-[#E50914] hover:bg-[#C90812] disabled:opacity-50 text-white text-sm font-bold cursor-pointer transition-colors"
            >
              {authBusy
                ? 'Verifying...'
                : needsSetup
                ? 'Claim & Lock Admin Account'
                : 'Sign In to Admin Panel'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1440px] mx-auto px-4 lg:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Admin Verification & Security Console
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Signed in as <span className="text-slate-900 font-semibold">{user.email}</span> · All receipt inspections and balance credits are logged atomically.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            loadAdminDeposits();
            loadUsers();
            loadAuditLogs();
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 shadow-xs text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Queue
        </button>
      </div>

      {/* 4-Card Deposit KPI Strip */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white border border-slate-200 shadow-xs rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Pending Receipts</div>
            <div className="font-mono text-2xl font-extrabold text-amber-600 mt-1 tabular-nums">
              {stats.pendingCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200 shadow-xs rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Pending Volume</div>
            <div className="font-mono text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {stats.pendingVolume.toLocaleString()} ETB
            </div>
          </div>
          <div className="bg-white border border-slate-200 shadow-xs rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Approved Volume ({stats.approvedCount})</div>
            <div className="font-mono text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
              {stats.approvedVolume.toLocaleString()} ETB
            </div>
          </div>
          <div className="bg-white border border-slate-200 shadow-xs rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Rejected Receipts</div>
            <div className="font-mono text-2xl font-extrabold text-rose-600 mt-1 tabular-nums">
              {stats.rejectedCount}
            </div>
          </div>
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 overflow-x-auto max-w-full">
        {([
          { id: 'deposits', label: 'Deposit Approvals' },
          { id: 'payments', label: 'Telebirr & CBE Accounts' },
          { id: 'users', label: 'Players & Balances' },
          { id: 'audit', label: 'Security Audit Log' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-all ${
              activeTab === t.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Deposit Verification Queue + Split Screenshot Inspector */}
      {activeTab === 'deposits' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 shadow-xs rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-slate-900">Deposit Requests</h2>
              <div className="inline-flex bg-slate-100 p-1 rounded-lg border border-slate-200/80">
                {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1 text-xs font-semibold rounded capitalize cursor-pointer transition-all ${
                      statusFilter === st
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {deposits.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No {statusFilter === 'all' ? '' : statusFilter} deposit requests found.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[580px] overflow-y-auto">
                {deposits.map((d) => {
                  const isSelected = selectedDeposit?.id === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedDeposit(d)}
                      className={`w-full text-left p-4 flex items-center justify-between gap-4 transition-colors cursor-pointer ${
                        isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {d.method === 'telebirr' ? <TelebirrLogo compact /> : <CbeBankLogo compact />}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-900 truncate">{d.username}</span>
                            <span className="text-xs text-slate-500 font-mono">#{d.id}</span>
                          </div>
                          <div className="text-xs text-slate-500 font-mono truncate">
                            Ref: {d.reference_id} · {d.sender_account}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {d.amount.toLocaleString()} ETB
                        </div>
                        <div
                          className={`text-[11px] font-semibold capitalize ${
                            d.status === 'approved'
                              ? 'text-emerald-700'
                              : d.status === 'rejected'
                              ? 'text-rose-600'
                              : 'text-amber-600'
                          }`}
                        >
                          {d.status}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Secure Screenshot Inspector & Approval Actions */}
          <div className="lg:col-span-5 bg-white border border-slate-200 shadow-xs rounded-2xl p-5">
            {!selectedDeposit ? (
              <div className="py-16 text-center space-y-2 text-slate-500">
                <Eye className="w-8 h-8 mx-auto text-slate-400" />
                <div className="text-sm font-semibold text-slate-700">Select a deposit request</div>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  Click any Telebirr or CBE deposit row to inspect the uploaded receipt screenshot and approve or reject funds.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                  <div className="flex items-center gap-2.5">
                    {selectedDeposit.method === 'telebirr' ? <TelebirrLogo compact /> : <CbeBankLogo compact />}
                    <div>
                      <div className="font-display font-bold text-slate-900">
                        Deposit #{selectedDeposit.id} · {selectedDeposit.amount.toLocaleString()} ETB
                      </div>
                      <div className="text-xs text-slate-600">
                        {selectedDeposit.username} ({selectedDeposit.user_email})
                      </div>
                    </div>
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-2 gap-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div>
                    <span className="text-slate-500 block">Transaction Ref</span>
                    <span className="font-mono font-bold text-slate-900">{selectedDeposit.reference_id}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Sender Account</span>
                    <span className="font-mono text-slate-800">{selectedDeposit.sender_account}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Sender Name</span>
                    <span className="text-slate-800">{selectedDeposit.sender_name}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Player Balance</span>
                    <span className="font-mono font-bold text-emerald-700 tabular-nums">
                      {(selectedDeposit.user_current_balance ?? 0).toFixed(2)} ETB
                    </span>
                  </div>
                </div>

                {/* Authenticated Screenshot Viewer */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col items-center justify-center min-h-[220px] gap-2">
                  {screenshotLoading ? (
                    <span className="text-xs text-slate-500">Decrypting & loading receipt image...</span>
                  ) : screenshotUrl ? (
                    <>
                      <img
                        src={screenshotUrl}
                        alt={`Receipt ${selectedDeposit.reference_id}`}
                        className="max-h-80 w-full object-contain rounded-lg shadow-xs"
                        onError={() => {
                          const directUrl = getAuthenticatedImageUrl(`/api/deposits/${selectedDeposit.id}/screenshot`);
                          if (screenshotUrl !== directUrl) {
                            setScreenshotUrl(directUrl);
                          }
                        }}
                      />
                      <div className="w-full flex items-center justify-between text-[11px] pt-1 border-t border-slate-200/60">
                        <span className="text-slate-500 font-mono">Ref: {selectedDeposit.reference_id}</span>
                        <a
                          href={getAuthenticatedImageUrl(`/api/deposits/${selectedDeposit.id}/screenshot`)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-blue-600 hover:text-blue-800 underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          Open Original Image ↗
                        </a>
                      </div>
                    </>
                  ) : (
                    <div className="text-center space-y-1.5 py-4">
                      <span className="text-xs text-rose-600 font-medium block">Receipt image preview unavailable.</span>
                      <a
                        href={getAuthenticatedImageUrl(`/api/deposits/${selectedDeposit.id}/screenshot`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 underline inline-block"
                      >
                        Try Opening Receipt Directly ↗
                      </a>
                    </div>
                  )}
                </div>

                {selectedDeposit.status === 'pending' ? (
                  <div className="space-y-3 pt-2">
                    <input
                      type="text"
                      value={adminNote}
                      onChange={(e) => setAdminNote(e.target.value)}
                      placeholder="Optional verification note or rejection reason..."
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-500"
                    />

                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleApproveDeposit(selectedDeposit.id)}
                        className="py-2.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Approve & Credit
                      </button>

                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleRejectDeposit(selectedDeposit.id)}
                        className="py-2.5 rounded-xl bg-[#D92D3A] hover:bg-[#E13845] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        Reject Receipt
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                    <div>
                      Status:{' '}
                      <strong className={selectedDeposit.status === 'approved' ? 'text-emerald-700' : 'text-rose-600'}>
                        {selectedDeposit.status.toUpperCase()}
                      </strong>
                    </div>
                    <div>Reviewed by: {selectedDeposit.reviewed_by || 'Admin'}</div>
                    {selectedDeposit.admin_note && <div>Note: {selectedDeposit.admin_note}</div>}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Telebirr & CBE Payment Accounts Config */}
      {activeTab === 'payments' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {paymentMethods.map((pm) => (
            <div key={pm.method} className="bg-white border border-slate-200 shadow-xs rounded-2xl p-5 space-y-4">
              {pm.method === 'telebirr' ? <TelebirrLogo /> : <CbeBankLogo />}

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    {pm.method === 'telebirr' ? 'Merchant Phone Number' : 'CBE Account Number'}
                  </label>
                  <input
                    type="text"
                    value={pm.account_number}
                    onChange={(e) =>
                      setPaymentMethods((prev) =>
                        prev.map((item) =>
                          item.method === pm.method ? { ...item, account_number: e.target.value } : item
                        )
                      )
                    }
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Account Holder Name</label>
                  <input
                    type="text"
                    value={pm.account_name}
                    onChange={(e) =>
                      setPaymentMethods((prev) =>
                        prev.map((item) =>
                          item.method === pm.method ? { ...item, account_name: e.target.value } : item
                        )
                      )
                    }
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Deposit Instructions</label>
                  <textarea
                    rows={3}
                    value={pm.instructions}
                    onChange={(e) =>
                      setPaymentMethods((prev) =>
                        prev.map((item) =>
                          item.method === pm.method ? { ...item, instructions: e.target.value } : item
                        )
                      )
                    }
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleSavePaymentMethod(pm)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                >
                  Save {pm.method === 'telebirr' ? 'telebirr' : 'CBE'} Details
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: Player Accounts */}
      {activeTab === 'users' && (
        <div className="bg-white border border-slate-200 shadow-xs rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Player</th>
                  <th className="py-3 px-4 font-semibold">Full Name</th>
                  <th className="py-3 px-4 font-semibold">Phone / Account</th>
                  <th className="py-3 px-4 font-semibold text-right">Balance</th>
                  <th className="py-3 px-4 font-semibold text-right">Total Wagered</th>
                  <th className="py-3 px-4 font-semibold text-right">Total Won</th>
                  <th className="py-3 px-4 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersList.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-semibold text-slate-900 font-mono">{u.username}</td>
                    <td className="py-3 px-4 text-slate-800">{u.full_name || '—'}</td>
                    <td className="py-3 px-4 text-slate-600 font-mono">
                      {u.phone || u.email}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 tabular-nums">
                      {u.balance.toFixed(2)} ETB
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums">
                      {u.total_wagered.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums">
                      {u.total_won.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleFreeze(u.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                          u.is_frozen
                            ? 'bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100'
                            : 'bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {u.is_frozen ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                        {u.is_frozen ? 'Frozen' : 'Active'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Security Audit Log */}
      {activeTab === 'audit' && (
        <div className="bg-white border border-slate-200 shadow-xs rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h2 className="font-display text-base font-bold text-slate-900">Security & Verification Audit Trail</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                  <th className="py-2.5 px-4 font-semibold">Action</th>
                  <th className="py-2.5 px-4 font-semibold">Actor</th>
                  <th className="py-2.5 px-4 font-semibold">Details</th>
                  <th className="py-2.5 px-4 font-semibold">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => {
                  const isAlert =
                    log.action.includes('FAILED') ||
                    log.action.includes('LOCKOUT') ||
                    log.action.includes('REJECTED') ||
                    log.action.includes('RATE_LIMIT') ||
                    log.action.includes('UNAUTHORIZED');
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                        {new Date(log.created_at + 'Z').toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold whitespace-nowrap">
                        <span className={isAlert ? 'text-amber-700 inline-flex items-center gap-1' : 'text-emerald-700'}>
                          {isAlert && <ShieldAlert className="w-3.5 h-3.5" />}
                          {log.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{log.actor_email}</td>
                      <td className="py-2.5 px-4 text-slate-600">{log.details}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{log.ip_address}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
