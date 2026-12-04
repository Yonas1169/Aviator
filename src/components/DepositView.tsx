import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  History,
  ImagePlus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { DepositRecord, PaymentMethodSetting, UserProfile } from '../types';

interface DepositViewProps {
  user: UserProfile | null;
  onRequireAuth: () => void;
  onToast: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

const PRESET_AMOUNTS = [100, 500, 1000, 5000];

type DepositStep = 'select' | 'proof' | 'history';

const METHOD_META = {
  telebirr: {
    title: 'telebirr',
    subtitle: 'Ethio Telecom Mobile Money',
    logoSrc: '/assets/logos/telebirr.png',
    logoAlt: 'Official telebirr logo',
    accountLabel: 'Official telebirr Merchant Number',
    senderLabel: 'Your Telebirr Phone Number',
    senderPlaceholder: '0911XXXXXX',
  },
  cbe: {
    title: 'CBE Bank',
    subtitle: 'Commercial Bank of Ethiopia',
    logoSrc: '/assets/logos/cbe.png',
    logoAlt: 'Official Commercial Bank of Ethiopia (CBE) logo',
    accountLabel: 'Official CBE Deposit Account',
    senderLabel: 'Your CBE Account Number',
    senderPlaceholder: '1000XXXXXXXXX',
  },
} as const;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DepositView: React.FC<DepositViewProps> = ({ user, onRequireAuth, onToast }) => {
  const [methods, setMethods] = useState<PaymentMethodSetting[]>([]);
  const [step, setStep] = useState<DepositStep>('select');
  const [selectedMethod, setSelectedMethod] = useState<'telebirr' | 'cbe'>('telebirr');
  const [amount, setAmount] = useState('500');
  const [senderAccount, setSenderAccount] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [myDeposits, setMyDeposits] = useState<DepositRecord[]>([]);

  const loadData = async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const methodsRes = await apiFetch<{ methods: PaymentMethodSetting[] }>('/api/payments/methods');
      setMethods(methodsRes.methods);
    } catch {
      // ignore transient fetch failure
    }

    if (user && user.role === 'user') {
      try {
        const depositsRes = await apiFetch<{ deposits: DepositRecord[] }>('/api/deposits/my');
        setMyDeposits(depositsRes.deposits);
      } catch {
        // ignore transient fetch failure
      }
    } else {
      setMyDeposits([]);
    }
    if (showSpinner) setRefreshing(false);
  };

  useEffect(() => {
    void loadData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.balance]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const activeSetting = methods.find((m) => m.method === selectedMethod);
  const activeMeta = METHOD_META[selectedMethod];

  const handleSelectMethod = (methodKey: 'telebirr' | 'cbe') => {
    setSelectedMethod(methodKey);
    setCopied(false);
    setStep('proof');
  };

  const compressReceiptIfNeeded = async (picked: File): Promise<File> => {
    if (picked.size <= 350 * 1024) return picked;
    try {
      const bitmapUrl = URL.createObjectURL(picked);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = bitmapUrl;
      });
      URL.revokeObjectURL(bitmapUrl);

      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return picked;
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85)
      );
      if (blob && blob.size > 0 && blob.size < picked.size) {
        const baseName = picked.name.replace(/\.[^.]+$/, '') || 'receipt';
        return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
      }
      return picked;
    } catch {
      return picked;
    }
  };

  const handleFileChange = (picked: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (!picked) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    const allowedMimes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    const hasAllowedExt = /\.(png|jpe?g|webp)$/i.test(picked.name);
    if (!allowedMimes.includes(picked.type.toLowerCase()) && !(picked.type === '' && hasAllowedExt)) {
      onToast('Please upload a PNG, JPG, or WEBP receipt screenshot.', 'error');
      return;
    }
    if (picked.size > 5 * 1024 * 1024) {
      onToast('Screenshot must be under 5 MB.', 'error');
      return;
    }
    setFile(picked);
    setPreviewUrl(URL.createObjectURL(picked));
  };

  const handleCopyAccount = async () => {
    if (!activeSetting) return;
    try {
      await navigator.clipboard.writeText(activeSetting.account_number.replace(/\s+/g, ''));
      setCopied(true);
      onToast(`${activeMeta.title} account number copied.`, 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast('Unable to copy automatically. Please copy the number manually.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || user.role !== 'user') {
      onRequireAuth();
      return;
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 50 || numericAmount > 500000) {
      onToast('Deposit amount must be between 50 ETB and 500,000 ETB.', 'error');
      return;
    }

    if (!file) {
      onToast('Please upload your Telebirr or CBE receipt screenshot.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const uploadFile = await compressReceiptIfNeeded(file);
      const formData = new FormData();
      formData.append('method', selectedMethod);
      formData.append('amount', amount);
      formData.append('senderAccount', senderAccount.trim());
      formData.append('screenshot', uploadFile);

      await apiFetch('/api/deposits', {
        method: 'POST',
        body: formData,
      });

      onToast('Deposit receipt submitted! Admin verification typically completes within minutes.', 'success');
      handleFileChange(null);
      await loadData(false);
      setStep('history');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to submit deposit', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="max-w-[920px] mx-auto px-3 sm:px-6 py-3 sm:py-5 text-slate-900">
      <div>
        {/* STEP 1: PAYMENT METHOD SELECTION SCREEN */}
        {step === 'select' && (
          <div className="space-y-4 sm:space-y-5">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  Deposit Funds
                </h1>
                <p className="text-xs sm:text-sm text-slate-600">
                  Select telebirr or CBE Bank to submit your ETB deposit.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setStep('history')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-xs cursor-pointer shrink-0 whitespace-nowrap transition-colors"
              >
                <History className="w-4 h-4 text-slate-500" />
                History{myDeposits.length > 0 ? ` (${myDeposits.length})` : ''}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-5">
              {(['telebirr', 'cbe'] as const).map((methodKey) => {
                const meta = METHOD_META[methodKey];
                const setting = methods.find((m) => m.method === methodKey);
                const hoverStyle =
                  methodKey === 'telebirr'
                    ? 'hover:border-[#0072CE] hover:shadow-md'
                    : 'hover:border-[#B45309] hover:shadow-md';
                const buttonAccent =
                  methodKey === 'telebirr'
                    ? 'bg-[#0072CE] group-hover:bg-[#005DA8]'
                    : 'bg-[#6A1B78] group-hover:bg-[#53145E]';

                return (
                  <button
                    key={methodKey}
                    type="button"
                    onClick={() => handleSelectMethod(methodKey)}
                    className={`group p-4 sm:p-5 rounded-2xl bg-white border border-slate-200 shadow-xs text-left transition-all duration-150 cursor-pointer flex flex-col justify-between gap-4 min-h-[156px] sm:min-h-[198px] ${hoverStyle} active:scale-[0.99]`}
                  >
                    <div className="w-full h-20 sm:h-24 rounded-xl bg-[#F8FAFC] border border-slate-100 p-3 flex items-center justify-center">
                      <img
                        src={meta.logoSrc}
                        alt={meta.logoAlt}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        className="max-h-full max-w-full w-auto h-auto object-contain select-none"
                      />
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-display text-lg font-bold text-slate-900">{meta.title}</div>
                        <div className="text-xs text-slate-500 truncate">{meta.subtitle}</div>
                        {setting && (
                          <div className="font-mono text-xs font-medium text-slate-700 mt-1 tabular-nums truncate">
                            Acct: {setting.account_number}
                          </div>
                        )}
                      </div>
                      <span
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white transition-colors shrink-0 ${buttonAccent}`}
                      >
                        Deposit
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2: COMPACT NO-SCROLL SUBMIT PAYMENT PROOF PAGE */}
        {step === 'proof' && (
          <div className="space-y-2.5 sm:space-y-3.5">
            {/* Compact Top Navigation Bar */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep('select')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] rounded-xl bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-xs cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>

              <div className="flex items-center gap-2 min-w-0">
                <div className="h-8 px-2 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                  <img
                    src={activeMeta.logoSrc}
                    alt={activeMeta.logoAlt}
                    referrerPolicy="no-referrer"
                    className="h-6 w-auto object-contain"
                  />
                </div>
                <span className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                  {activeMeta.title}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setStep('history')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] rounded-xl bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-xs cursor-pointer shrink-0"
              >
                <History className="w-4 h-4 text-slate-500" />
                <span className="hidden xs:inline">History</span>
              </button>
            </div>

            {/* Compact Merchant Account Card */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs px-3.5 py-2.5 sm:px-4 sm:py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500 truncate">{activeMeta.accountLabel}</div>
                  <div className="font-mono text-base sm:text-xl font-bold text-slate-900 tracking-wide tabular-nums truncate">
                    {activeSetting ? activeSetting.account_number : 'Loading...'}
                  </div>
                  {activeSetting && (
                    <div className="text-[11px] text-slate-600 truncate">
                      {activeSetting.account_name} · <span className="text-amber-700 font-medium">Do not write betting words in remark</span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!activeSetting}
                  onClick={() => void handleCopyAccount()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 border border-slate-200 text-xs font-semibold text-slate-800 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-600" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            {/* Compact Payment Proof Form */}
            <form
              onSubmit={handleSubmit}
              className="bg-white border border-slate-200 rounded-xl shadow-xs p-3 sm:p-4 space-y-2.5 sm:space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">Submit Payment Proof</h2>
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">50 – 500,000 ETB</span>
              </div>

              {/* Amount Presets + Input */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-4 gap-1.5">
                  {PRESET_AMOUNTS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAmount(String(val))}
                      className={`min-h-[36px] px-1.5 py-1 rounded-lg border font-mono text-[11px] sm:text-xs font-bold cursor-pointer transition-colors tabular-nums ${
                        Number(amount) === val
                          ? 'bg-[#0072CE] border-[#0072CE] text-white shadow-xs'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {val.toLocaleString()}
                    </button>
                  ))}
                </div>
                <input
                  id="deposit-amount"
                  type="number"
                  required
                  min={50}
                  max={500000}
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  aria-label="Deposit Amount (ETB)"
                  className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 font-mono text-base sm:text-sm font-bold text-slate-900 tabular-nums focus:outline-none focus:border-[#0072CE] focus:ring-2 focus:ring-[#0072CE]/15"
                  placeholder="Enter ETB amount (min 50)"
                />
              </div>

              {/* Sender Account */}
              <div className="space-y-1">
                <label htmlFor="deposit-sender-account" className="block text-xs font-semibold text-slate-700">
                  {activeMeta.senderLabel}
                </label>
                <input
                  id="deposit-sender-account"
                  type="text"
                  required
                  value={senderAccount}
                  onChange={(e) => setSenderAccount(e.target.value)}
                  placeholder={activeMeta.senderPlaceholder}
                  className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-3 py-2 font-mono text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0072CE] focus:ring-2 focus:ring-[#0072CE]/15"
                />
              </div>

              {/* Compact Receipt Screenshot Upload */}
              <div className="space-y-1">
                <span className="block text-xs font-semibold text-slate-700">
                  Receipt Screenshot (PNG, JPG, WEBP · Max 5 MB)
                </span>
                {previewUrl && file ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex items-center justify-between gap-2.5 min-h-[60px]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={previewUrl}
                        alt="Payment screenshot preview"
                        className="w-11 h-11 rounded-lg object-cover border border-emerald-200 bg-white shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-emerald-800 truncate">{file.name}</div>
                        <div className="text-[11px] text-emerald-700/80">{formatBytes(file.size)}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <label className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs text-slate-700 font-semibold cursor-pointer shadow-xs">
                        Replace
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => handleFileChange(null)}
                        aria-label="Remove receipt screenshot"
                        className="p-2 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="flex items-center justify-between gap-3 border border-dashed border-slate-300 hover:border-[#0072CE] rounded-xl bg-slate-50/80 hover:bg-blue-50/40 px-3.5 py-2.5 cursor-pointer transition-colors min-h-[60px]">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                    />
                    <div className="flex items-center gap-3 min-w-0">
                      <ImagePlus className="w-6 h-6 text-[#0072CE] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 truncate">
                          Tap to upload {activeMeta.title} receipt
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">PNG, JPG, WEBP up to 5 MB</div>
                      </div>
                    </div>
                    <span className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 shadow-xs shrink-0">
                      Browse
                    </span>
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                {submitting
                  ? 'Uploading & Verifying Receipt...'
                  : user
                  ? `Submit ${activeMeta.title} Deposit`
                  : 'Sign In to Submit Deposit'}
              </button>
            </form>
          </div>
        )}

        {/* STEP 3: DEPOSIT HISTORY SCREEN */}
        {step === 'history' && (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep('select')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Deposit
                </button>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">Deposit History</h2>
                  <p className="text-xs text-slate-500">Credits update automatically upon admin approval</p>
                </div>
              </div>
              {user && user.role === 'user' && (
                <button
                  type="button"
                  onClick={() => void loadData(true)}
                  aria-label="Refresh deposit history"
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
              )}
            </div>

            {!user || user.role !== 'user' ? (
              <div className="p-8 text-center space-y-3">
                <div className="w-11 h-11 rounded-full bg-slate-100 mx-auto flex items-center justify-center text-slate-500">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <p className="text-sm text-slate-600">
                  Sign in to view your Telebirr & CBE Bank deposit status history.
                </p>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0072CE] hover:bg-[#005DA8] text-xs font-semibold text-white cursor-pointer"
                >
                  Sign In / Register
                </button>
              </div>
            ) : myDeposits.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-700 font-medium">No deposit submissions yet</p>
                <button
                  type="button"
                  onClick={() => setStep('select')}
                  className="px-4 py-2 min-h-[40px] rounded-xl bg-[#0072CE] hover:bg-[#005DA8] text-xs font-semibold text-white cursor-pointer"
                >
                  Start a Deposit
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                {myDeposits.map((dep) => {
                  const depMeta = METHOD_META[dep.method === 'cbe' ? 'cbe' : 'telebirr'];
                  return (
                    <div key={dep.id} className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-14 h-10 rounded-lg bg-[#F8FAFC] border border-slate-200 p-1.5 flex items-center justify-center shrink-0">
                            <img
                              src={depMeta.logoSrc}
                              alt={depMeta.logoAlt}
                              referrerPolicy="no-referrer"
                              className="max-h-full max-w-full w-auto h-auto object-contain"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                              {dep.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} ETB
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 truncate">
                              {depMeta.title} · Ref {dep.reference_id}
                            </div>
                          </div>
                        </div>

                        {dep.status === 'approved' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approved
                          </span>
                        ) : dep.status === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 shrink-0">
                            <XCircle className="w-3.5 h-3.5" />
                            Rejected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 shrink-0">
                            <Clock className="w-3.5 h-3.5" />
                            Pending Review
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>{new Date(dep.created_at).toLocaleString()}</span>
                        {dep.admin_note && <span className="text-slate-700 font-medium">Note: {dep.admin_note}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
