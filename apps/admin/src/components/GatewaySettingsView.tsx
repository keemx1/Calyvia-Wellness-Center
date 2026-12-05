'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Smartphone,
  Wallet,
  ExternalLink,
} from 'lucide-react';

interface GatewaySettingsViewProps {
  token: string | null;
  apiUrl: string;
}

interface GatewaySetting {
  key: string;
  envVar: string;
  label: string;
  group: 'SMS' | 'WHATSAPP';
  description: string;
  secret: boolean;
  options?: string[];
  placeholder?: string;
  value: string;
  source: 'env' | 'database' | 'unset';
  hasValue: boolean;
}

/** Shape returned by GET /communication/whatsapp/status for the Ping Africa driver. */
interface WhatsAppStatus {
  provider?: string;
  connected: boolean;
  instanceName?: string | null;
  profileName?: string | null;
  detail?: string;
  instances?: Array<{ name?: string | null; connectionStatus?: string | null; profileName?: string | null }>;
}

export const GatewaySettingsView: React.FC<GatewaySettingsViewProps> = ({ token, apiUrl }) => {
  const [waStatus, setWaStatus] = useState<WhatsAppStatus | null>(null);
  const [settings, setSettings] = useState<GatewaySetting[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testingSms, setTestingSms] = useState(false);
  const [testResult, setTestResult] = useState<any | null>(null);
  const [balance, setBalance] = useState<any | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const authHeaders = { Authorization: `Bearer ${token}` };

  const fetchWhatsAppStatus = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${apiUrl}/communication/whatsapp/status`, { headers: authHeaders });
      if (res.ok) {
        const data: WhatsAppStatus = await res.json();
        setWaStatus(data);
      }
    } catch (err) {
      console.warn('WhatsApp status fetch error:', err);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, apiUrl]);

  const fetchSettings = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${apiUrl}/system-admin/gateway-settings`, { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        setSettings(Array.isArray(data) ? data : []);
      } else if (res.status === 403) {
        setMsg({ type: 'error', text: 'Gateway settings require a SUPER_ADMIN account.' });
      }
    } catch (err) {
      console.warn('Gateway settings fetch error:', err);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, apiUrl]);

  const fetchBalance = useCallback(async () => {
    if (!token) return;
    setLoadingBalance(true);
    try {
      const res = await fetch(`${apiUrl}/communication/sms-gateway/balance`, {
        headers: authHeaders,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && data.success !== false) {
        throw new Error(data.message || 'SMS balance request failed.');
      }
      setBalance(data);
    } catch (err: any) {
      setBalance({
        success: false,
        detail: err?.message || 'Network error reading the SMS balance.',
      });
    } finally {
      setLoadingBalance(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, apiUrl]);

  useEffect(() => {
    fetchWhatsAppStatus();
    fetchSettings();
    fetchBalance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchWhatsAppStatus, fetchSettings, fetchBalance]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    setMsg(null);
    try {
      const entries = Object.entries(draft).map(([key, value]) => ({ key, value }));
      const res = await fetch(`${apiUrl}/system-admin/gateway-settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ entries }),
      });
      if (res.ok) {
        const results = await res.json();
        const ignored = (results || []).filter((r: any) => !r.stored).length;
        setMsg({
          type: ignored ? 'error' : 'success',
          text: ignored
            ? `Saved, but ${ignored} setting(s) were ignored because the environment variable takes precedence (managed in Coolify).`
            : 'Gateway settings saved. They take effect on the next message.',
        });
        setDraft({});
        fetchSettings();
      } else {
        const err = await res.json().catch(() => ({}));
        setMsg({ type: 'error', text: err.message || 'Failed to save gateway settings.' });
      }
    } catch {
      setMsg({ type: 'error', text: 'Network error saving gateway settings.' });
    } finally {
      setSaving(false);
    }
  };

  // Called from a plain button (not a nested <form>): this panel lives inside the
  // gateway-settings form, so a nested form would submit the outer form and reload.
  const handleTestSms = async () => {
    if (!token || !testPhone.trim()) return;
    setTestingSms(true);
    setTestResult(null);
    try {
      const res = await fetch(`${apiUrl}/communication/sms-gateway/test`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient: testPhone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && data.success !== false) {
        throw new Error(data.message || 'SMS gateway test request failed.');
      }
      setTestResult(data);
      setMsg({
        type: data.success ? 'success' : 'error',
        text: data.success
          ? `Test SMS sent to ${data.recipient} (${data.status}).`
          : data.detail || 'Test SMS failed — see the response below.',
      });
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Network error testing the SMS gateway.' });
    } finally {
      setTestingSms(false);
    }
  };

  const statusStyle = waStatus
    ? waStatus.connected
      ? { label: 'Connected', className: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' }
      : { label: 'Not connected', className: 'bg-destructive/10 text-destructive border-destructive/30' }
    : null;
  const grouped = {
    SMS: settings.filter((s) => s.group === 'SMS'),
    WHATSAPP: settings.filter((s) => s.group === 'WHATSAPP'),
  };

  return (
    <div className="space-y-6 pt-3">
      {/* ---------------- WhatsApp ---------------- */}
      <div className="bg-card p-6 rounded-2xl border border-border shadow-card space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-serif text-lg font-bold text-foreground flex items-center space-x-2">
              <Smartphone className="w-5 h-5 text-primary" />
              <span>WhatsApp</span>
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Delivered through Ping Africa&rsquo;s official WhatsApp API. The number is provisioned
              and held by Ping, so there is no QR code to scan and no session to pair or reset.
            </p>
          </div>
          <div className="flex items-center space-x-2">
            {statusStyle && (
              <span className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border ${statusStyle.className}`}>
                {statusStyle.label}
              </span>
            )}
            <button
              onClick={fetchWhatsAppStatus}
              className="inline-flex items-center space-x-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-border text-foreground hover:bg-surface-subtle transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Check status</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border bg-surface-subtle p-4 space-y-2">
            <h4 className="text-xs font-semibold text-foreground">Instance</h4>
            <dl className="space-y-1.5 text-[11px]">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Name</dt>
                <dd className="font-mono text-foreground text-right">
                  {waStatus?.instanceName || 'Not configured'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Connection</dt>
                <dd className="text-foreground">
                  {waStatus?.connected ? 'Connected' : 'Not connected'}
                </dd>
              </div>
              {waStatus?.profileName ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Profile</dt>
                  <dd className="text-foreground">{waStatus.profileName}</dd>
                </div>
              ) : null}
            </dl>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {waStatus?.detail ||
                'Loading the WhatsApp instance from Ping Africa.'}
            </p>
          </div>

          <div className="rounded-xl border border-border p-4 space-y-1">
            <h4 className="text-xs font-semibold text-foreground">How it is managed</h4>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              WhatsApp runs on the same Ping Africa account and API token as SMS, so no separate
              login is needed here. Connect, replace or test the instance from{' '}
              <strong>Ping Dashboard &rsaquo; WhatsApp &rsaquo; Instances</strong>.
            </p>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              If sends fail, the instance is not open on Ping&rsquo;s side. Nothing on this server
              needs re-pairing.
            </p>
          </div>
        </div>

        {Array.isArray(waStatus?.instances) && waStatus!.instances.length > 1 && (
          <div className="rounded-xl border border-border bg-surface-subtle p-4">
            <h4 className="text-xs font-semibold text-foreground mb-2">All instances on this account</h4>
            <ul className="space-y-1 text-[11px]">
              {waStatus!.instances.map((instance) => (
                <li key={String(instance.name)} className="flex items-center justify-between gap-3">
                  <span className="font-mono text-foreground">{instance.name}</span>
                  <span className="text-muted-foreground">
                    {instance.profileName ? `${instance.profileName} · ` : ''}
                    {instance.connectionStatus || 'unknown'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>


      {/* ---------------- Gateway settings ---------------- */}
      <form onSubmit={handleSave} className="bg-card p-6 rounded-2xl border border-border shadow-card space-y-5">
        <div>
          <h3 className="font-serif text-lg font-bold text-foreground">Gateway Credentials</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Values are stored encrypted in <code className="font-mono">system_settings</code>. An
            environment variable, when set in Coolify, always wins and cannot be edited here.
          </p>
        </div>

        {msg && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center space-x-2 ${
              msg.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600'
                : 'bg-danger-soft border-danger/20 text-danger'
            }`}
          >
            {msg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{msg.text}</span>
          </div>
        )}

        {loading ? (
          <div className="py-10 text-center text-xs text-muted-foreground">
            <Loader2 className="w-6 h-6 mx-auto animate-spin text-primary mb-2" />
            <span>Loading gateway settings…</span>
          </div>
        ) : (
          <>
            {(['SMS', 'WHATSAPP'] as const).map((group) => (
              <div key={group} className="space-y-3">
                <h4 className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground">
                  {group === 'SMS' ? 'SMS Gateway' : 'WhatsApp Gateway'}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {grouped[group].map((s) => (
                    <div key={s.key} className="space-y-1.5">
                      <label className="flex items-center justify-between text-xs font-semibold text-foreground">
                        <span>{s.label}</span>
                        <span
                          className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${
                            s.source === 'env'
                              ? 'bg-primary-soft text-primary'
                              : s.source === 'database'
                                ? 'bg-emerald-500/10 text-emerald-600'
                                : 'bg-surface-subtle text-muted-foreground'
                          }`}
                          title={
                            s.source === 'env'
                              ? `Managed by ${s.envVar} in the deployment environment`
                              : s.source === 'database'
                                ? 'Stored in system_settings'
                                : 'Not configured'
                          }
                        >
                          {s.source === 'env' ? 'ENV' : s.source === 'database' ? 'DB' : 'UNSET'}
                        </span>
                      </label>

                      {s.options ? (
                        <select
                          value={draft[s.key] ?? s.value}
                          disabled={s.source === 'env'}
                          onChange={(e) => setDraft((d) => ({ ...d, [s.key]: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl border border-border bg-surface-subtle text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
                        >
                          {(draft[s.key] ?? s.value) === '' && (
                            <option value="">— not set —</option>
                          )}
                          {s.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={s.secret ? 'password' : 'text'}
                          value={draft[s.key] ?? s.value}
                          disabled={s.source === 'env'}
                          placeholder={s.secret && s.hasValue ? '••••••••  (unchanged)' : s.placeholder}
                          onChange={(e) => setDraft((d) => ({ ...d, [s.key]: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl border border-border bg-surface-subtle text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
                        />
                      )}

                      <p className="text-[10px] text-muted-foreground leading-relaxed">{s.description}</p>
                      {s.source === 'env' && (
                        <p className="text-[10px] text-destructive">
                          Locked: <code className="font-mono">{s.envVar}</code> is set in Coolify and
                          takes precedence. Change it there and redeploy.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {/* SMS gateway account balance / remaining SMS credits */}
            <div className="rounded-xl border border-border bg-surface-subtle p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-foreground flex items-center space-x-1.5">
                  <Wallet className="w-4 h-4 text-primary" />
                  <span>SMS gateway balance</span>
                </h4>
                <button
                  type="button"
                  onClick={fetchBalance}
                  disabled={loadingBalance}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg border border-border text-foreground hover:bg-card transition disabled:opacity-50"
                >
                  {loadingBalance ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Refresh</span>
                </button>
              </div>

              {balance?.success ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-lg border border-border bg-card p-3">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        Account balance
                      </p>
                      <p className="text-lg font-semibold text-foreground mt-0.5">
                        {balance.balanceKes !== null && balance.balanceKes !== undefined ? (
                          `KES ${Number(balance.balanceKes).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                        ) : (
                          <span className="text-sm font-normal">Not reported by gateway</span>
                        )}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-card p-3">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        SMS available
                      </p>
                      <p className="text-lg font-semibold text-foreground mt-0.5">
                        {balance.smsAvailable !== null && balance.smsAvailable !== undefined ? (
                          Number(balance.smsAvailable).toLocaleString()
                        ) : balance.estimatedSmsAvailable !== null &&
                          balance.estimatedSmsAvailable !== undefined ? (
                          <span title="Estimated from the KES balance">
                            ≈ {Number(balance.estimatedSmsAvailable).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-sm font-normal">Not reported by gateway</span>
                        )}
                      </p>
                    </div>
                  </div>

                  {(balance.smsAvailable === null || balance.smsAvailable === undefined) &&
                    balance.estimatedSmsAvailable !== null &&
                    balance.estimatedSmsAvailable !== undefined && (
                      <p className="text-[10px] text-muted-foreground">
                        Ping reports credits, not an SMS count. Estimated at{' '}
                        {balance.costPerSmsKes ?? 0.2} credits per local SMS
                        {balance.costSource === 'ping'
                          ? ' (live Ping price).'
                          : ' (using PING_SMS_COST_KES fallback; Ping price unavailable).'}
                      </p>
                    )}

                  {(balance.candidates?.length ?? 0) > 0 &&
                    (balance.balanceKes === null || balance.smsAvailable === null) && (
                      <p className="text-[10px] text-muted-foreground">
                        Provider fields:{' '}
                        {balance.candidates
                          .map((c: { key: string; value: string }) => `${c.key}=${c.value}`)
                          .join(' · ')}
                      </p>
                    )}

                  <p className="text-[10px] text-muted-foreground">
                    Balance and price are read live from Ping Africa with the effective credentials. Top-up is done
                    in the provider portal — buy credits there (login required):{' '}
                    <a
                      href={balance.topUpUrl || 'https://bulk.ping.africa'}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center space-x-1 font-semibold text-primary hover:underline"
                    >
                      <span>Open gateway portal</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </p>

                  <details className="text-[10px] text-muted-foreground">
                    <summary className="cursor-pointer select-none">Raw provider response</summary>
                    <pre className="mt-1 p-2 rounded-lg bg-card border border-border overflow-x-auto whitespace-pre-wrap font-mono">
                      {balance.raw}
                    </pre>
                  </details>
                </>
              ) : (
                <p className="text-[11px] text-danger">
                  {loadingBalance
                    ? 'Reading balance from the SMS gateway…'
                    : balance?.detail || 'Balance unavailable.'}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-border bg-surface-subtle p-4 space-y-2">
              <h4 className="text-xs font-semibold text-foreground flex items-center space-x-1.5">
                <Smartphone className="w-4 h-4 text-primary" />
                <span>Test SMS</span>
              </h4>
              <p className="text-[11px] text-muted-foreground">
                Sends one real SMS using the credentials saved above. This ignores the{' '}
                <code className="font-mono">SMS_PROVIDER</code> deployment override so you can verify
                the key immediately. The key is never displayed.
              </p>
              <div className="flex items-center space-x-2">
                <input
                  type="tel"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleTestSms();
                    }
                  }}
                  placeholder="0712345678"
                  className="flex-1 px-3 py-2 rounded-xl border border-border bg-card text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                <button
                  type="button"
                  onClick={handleTestSms}
                  disabled={testingSms || !testPhone.trim()}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-xl hover:bg-primary-hover disabled:opacity-50 transition"
                >
                  {testingSms ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Smartphone className="w-4 h-4" />
                  )}
                  <span>{testingSms ? 'Sending…' : 'Send test SMS'}</span>
                </button>
              </div>
              {testResult && (
                <pre className="text-[10px] leading-relaxed text-foreground overflow-x-auto whitespace-pre-wrap">
                  {JSON.stringify(testResult, null, 2)}
                </pre>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border">
              <p className="text-[10px] text-muted-foreground">
                Leave a secret blank to keep its current value.
              </p>
              <button
                type="submit"
                disabled={saving || Object.keys(draft).length === 0}
                className="inline-flex items-center space-x-1.5 px-5 py-2.5 bg-primary text-primary-foreground text-xs font-semibold rounded-xl hover:bg-primary-hover disabled:opacity-50 transition"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>{saving ? 'Saving…' : 'Save gateway settings'}</span>
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
};
