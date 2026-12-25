import React, { useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Smartphone,
  Mail,
  Laptop,
  AlertTriangle,
  Plus,
  RefreshCw,
  Trash2,
  Unplug,
  Check,
  Lock,
} from 'lucide-react';
import type { AdapterMethod, EnvironmentTier, HubStore, Lang, RoleId } from '../types.ts';
import { AUTOMATION_STATE_LABELS, formatDateTime, tr } from '../i18n.ts';
import { apiRequest } from '../api.ts';

interface IdentityViewProps {
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const IdentitySecurityView: React.FC<IdentityViewProps> = ({
  store,
  lang,
  role,
  onRefresh,
  onNotify,
}) => {
  const idState = store.ownerIdentity;

  // Owner Bootstrap claim state
  const [ownerName, setOwnerName] = useState(idState.ownerName || 'TIM');
  const [claimEmail, setClaimEmail] = useState('taminhnghia.com@gmail.com');
  const [claimPasscode, setClaimPasscode] = useState('');
  const [claiming, setClaiming] = useState(false);

  // Change Email state
  const [newEmail, setNewEmail] = useState('');
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [changingEmail, setChangingEmail] = useState(false);

  const isOwner = role === 'owner';

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaiming(true);
    try {
      await apiRequest('/api/identity/claim', {
        method: 'POST',
        body: JSON.stringify({
          ownerName: ownerName.trim(),
          email: claimEmail.trim(),
          passcode: claimPasscode,
        }),
      });
      setClaimPasscode('');
      await onRefresh();
      onNotify(
        tr(
          lang,
          'Đã khởi tạo Chủ sở hữu (Super Administrator) bằng quy trình an toàn một lần.',
          'Master Admin owner initialized via secure one-time bootstrap.'
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Claim failed', 'error');
    } finally {
      setClaiming(false);
    }
  };

  const handleChangeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingEmail(true);
    try {
      await apiRequest('/api/identity/change-email', {
        method: 'POST',
        body: JSON.stringify({ newEmail: newEmail.trim(), currentPasscode }),
      });
      setNewEmail('');
      setCurrentPasscode('');
      await onRefresh();
      onNotify(
        tr(
          lang,
          'Đã cập nhật email quản trị (yêu cầu xác minh lại trước khi mở Production).',
          'Admin email updated (verification reset required before Production).'
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setChangingEmail(false);
    }
  };

  const updateMfaStatus = async (field: 'totp_prepare' | 'sms_provider' | 'recovery_checklist') => {
    try {
      await apiRequest('/api/identity/mfa-status', {
        method: 'POST',
        body: JSON.stringify({ field }),
      });
      await onRefresh();
      onNotify(
        tr(
          lang,
          'Đã cập nhật trạng thái sẵn sàng xác thực (không lưu TOTP seed/OTP trong DB).',
          'Updated MFA readiness flag (no TOTP seed or OTP stored).'
        )
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const sessionAction = async (path: string, msg: string) => {
    try {
      await apiRequest(path, { method: 'POST' });
      await onRefresh();
      onNotify(msg);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const unackedAlerts = store.securityAlerts.filter((a) => !a.acknowledged);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-blue-700 dark:text-blue-400" />
          {tr(lang, 'Định danh, Xác thực & Bảo mật (TH37–TH45)', 'Centralized Identity & MFA (TH37–TH45)')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tr(
            lang,
            'Quyền Super Administrator được xác lập qua quy trình khởi tạo an toàn một lần — không tự động gán theo email hardcode. Tuyệt đối không lưu mật khẩu dịch vụ, OTP hay TOTP seed.',
            'Super Administrator is established via secure one-time bootstrap — never auto-granted by hardcoded email. External passwords, OTPs, and TOTP seeds are never stored.'
          )}
        </p>
      </div>

      {/* TH37: Master Admin Owner Bootstrap or Settings */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        {!idState.initialized ? (
          <form onSubmit={handleClaim} className="space-y-4">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {tr(lang, 'TH37. Khởi tạo Chủ sở hữu (Master Admin Bootstrap)', 'TH37. First-Run Owner Bootstrap')}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  {tr(
                    lang,
                    'Tài khoản quản trị tối cao chưa được kích hoạt. Hãy nhập email chủ sở hữu và mật khẩu bảo vệ (tối thiểu 10 ký tự, băm bằng scrypt phía máy chủ). Route khởi tạo sẽ tự khóa sau khi hoàn tất.',
                    'Master Admin has not been claimed yet. Choose the owner email and a passcode (min 10 chars, scrypt-hashed on the server). This one-time claim locks automatically once completed.'
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Chủ sở hữu (Owner)', 'Owner')}
                </span>
                <input
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Email quản trị chính', 'Primary Admin Email')}
                </span>
                <input
                  type="email"
                  required
                  value={claimEmail}
                  onChange={(e) => setClaimEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Mật khẩu xác thực (≥10 ký tự)', 'Owner Passcode (≥10 chars)')}
                </span>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={claimPasscode}
                  onChange={(e) => setClaimPasscode(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-slate-500">
                {tr(lang, 'Vai trò sau khởi tạo: Super Administrator', 'Assigned Role: Super Administrator')}
              </span>
              <button
                type="submit"
                disabled={claiming}
                className="rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
              >
                {claiming
                  ? tr(lang, 'Đang khởi tạo...', 'Initializing...')
                  : tr(lang, 'Xác lập Chủ sở hữu', 'Claim Master Admin')}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {tr(lang, 'Đã xác lập Chủ sở hữu an toàn', 'Owner Initialized')} · {idState.roleTitle}
                </p>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white mt-0.5">
                  {idState.ownerName} · {idState.adminEmail}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {idState.initializedAt ? formatDateTime(idState.initializedAt, lang) : ''} ·{' '}
                  {idState.emailVerified
                    ? tr(lang, 'Email đã xác minh', 'Email verified')
                    : tr(lang, 'Email chờ xác minh qua nhà cung cấp thật', 'Email pending provider verification')}
                </p>
              </div>
            </div>

            <form
              onSubmit={handleChangeEmail}
              className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-3 items-end"
            >
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Đổi Email quản trị mới', 'Change Admin Email')}
                </span>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="new-admin@domain.com"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {tr(lang, 'Xác nhận mật khẩu hiện tại', 'Confirm Current Passcode')}
                </span>
                <input
                  type="password"
                  required
                  value={currentPasscode}
                  onChange={(e) => setCurrentPasscode(e.target.value)}
                  placeholder="••••••••••"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </label>
              <button
                type="submit"
                disabled={!isOwner || changingEmail}
                className="rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2 text-xs font-medium disabled:opacity-40 cursor-pointer"
              >
                {changingEmail ? tr(lang, 'Đang xác thực...', 'Verifying...') : tr(lang, 'Cập nhật Email an toàn', 'Update Admin Email')}
              </button>
            </form>
          </div>
        )}
      </section>

      {/* TH39: Auth Methods Matrix */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <Mail className="w-4 h-4 text-slate-500" />
            Email Auth & OTP
          </div>
          <p className="text-xs text-slate-500">
            {idState.emailVerified ? tr(lang, 'Đã xác minh', 'Verified') : tr(lang, 'Chờ kết nối nhà cung cấp Email', 'Awaiting Email provider')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <Smartphone className="w-4 h-4 text-slate-500" />
            SMS OTP
          </div>
          <p className="text-xs text-amber-700 dark:text-amber-400">
            {tr(lang, 'Chờ tích hợp nhà cung cấp SMS', 'SMS provider required')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <KeyRound className="w-4 h-4 text-slate-500" />
            Google Authenticator (TOTP)
          </div>
          <p className="text-xs text-slate-500">
            {idState.totpMfaStatus === 'awaiting_enrollment'
              ? tr(lang, 'Sẵn sàng đăng ký trên IdP chính thức', 'Ready to enroll on official IdP')
              : tr(lang, 'Chưa đăng ký (không lưu seed trong DB)', 'Not enrolled (no seed stored)')}
          </p>
          {isOwner && idState.totpMfaStatus === 'not_enrolled' && (
            <button
              onClick={() => updateMfaStatus('totp_prepare')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {tr(lang, 'Đánh dấu chuẩn bị kích hoạt', 'Mark enrollment ready')}
            </button>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-slate-500" />
            Account Recovery
          </div>
          <p className="text-xs text-slate-500">
            {idState.recoveryReady
              ? tr(lang, 'Đã xác nhận quy trình khôi phục offline', 'Offline recovery verified')
              : tr(lang, 'Chưa hoàn tất checklist khôi phục', 'Recovery checklist pending')}
          </p>
          {isOwner && !idState.recoveryReady && (
            <button
              onClick={() => updateMfaStatus('recovery_checklist')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {tr(lang, 'Xác nhận checklist', 'Confirm checklist')}
            </button>
          )}
        </div>
      </section>

      {/* TH40: Sessions & Trusted Devices */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Laptop className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'TH40. Phiên đăng nhập & Thiết bị tin cậy', 'TH40. Active Sessions & Trusted Devices')}
            </h2>
          </div>
          {(role === 'owner' || role === 'administrator') && (
            <button
              onClick={() =>
                sessionAction(
                  '/api/sessions/revoke-others',
                  tr(lang, 'Đã thu hồi các phiên khác.', 'Revoked other sessions.')
                )
              }
              className="text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
            >
              {tr(lang, 'Thu hồi tất cả phiên khác', 'Revoke other sessions')}
            </button>
          )}
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {store.sessions.map((s) => (
            <div key={s.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium text-slate-900 dark:text-white">
                  {s.deviceLabel}{' '}
                  {s.current && <span className="text-blue-700 dark:text-blue-400">· {tr(lang, 'Hiện tại', 'Current')}</span>}
                  {s.revoked && <span className="text-rose-600">· {tr(lang, 'Đã thu hồi', 'Revoked')}</span>}
                </p>
                <p className="text-slate-500 font-mono mt-0.5">
                  {s.browser} · {s.locationApprox} · {s.ipMasked} · {formatDateTime(s.lastActiveAt, lang)}
                </p>
              </div>
              {!s.revoked && (role === 'owner' || role === 'administrator') && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      sessionAction(
                        `/api/sessions/${s.id}/toggle-trust`,
                        tr(lang, 'Đã cập nhật trạng thái thiết bị.', 'Device trust updated.')
                      )
                    }
                    className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {s.trusted ? tr(lang, 'Bỏ tin cậy', 'Untrust') : tr(lang, 'Tin cậy', 'Trust')}
                  </button>
                  {!s.current && (
                    <button
                      onClick={() =>
                        sessionAction(
                          `/api/sessions/${s.id}/revoke`,
                          tr(lang, 'Đã thu hồi phiên.', 'Session revoked.')
                        )
                      }
                      className="px-2.5 py-1 rounded bg-rose-600 text-white cursor-pointer"
                    >
                      {tr(lang, 'Thu hồi', 'Revoke')}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* TH41: Security Alerts & Login History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              {tr(lang, `Cảnh báo bảo mật (${unackedAlerts.length})`, `Security Alerts (${unackedAlerts.length})`)}
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {store.securityAlerts.map((a) => (
              <div key={a.id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <p className={`font-medium ${a.severity === 'critical' ? 'text-rose-700 dark:text-rose-400' : a.severity === 'warning' ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
                    {a.title}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{a.detail}</p>
                </div>
                {!a.acknowledged ? (
                  <button
                    onClick={() =>
                      sessionAction(
                        `/api/security-alerts/${a.id}/ack`,
                        tr(lang, 'Đã xác nhận cảnh báo.', 'Alert acknowledged.')
                      )
                    }
                    className="text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0 hover:underline cursor-pointer"
                  >
                    {tr(lang, 'Đã xem', 'Ack')}
                  </button>
                ) : (
                  <Check className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Lịch sử đăng nhập & xác thực', 'Login History')}
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {store.loginHistory.map((l) => (
              <div key={l.id} className="px-5 py-3.5 space-y-0.5">
                <p className="font-medium text-slate-900 dark:text-white">
                  {l.email} · <span className="font-mono text-slate-500">{l.method}</span> ·{' '}
                  <span className={l.status === 'success' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                    {l.status}
                  </span>
                </p>
                <p className="text-slate-500">{l.note}</p>
                <p className="text-[11px] font-mono text-slate-400">{formatDateTime(l.at, lang)}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

// --- TH38 & TH42: CENTRALIZED SERVICE ACCOUNTS ---
export const ServiceAccountsView: React.FC<{
  store: HubStore;
  lang: Lang;
  role: RoleId;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}> = ({ store, lang, role, onRefresh, onNotify }) => {
  const [showAdd, setShowAdd] = useState(false);
  const [serviceId, setServiceId] = useState('github');
  const [accountLabel, setAccountLabel] = useState('');
  const [accountEmail, setAccountEmail] = useState('');
  const [environmentScope, setEnvironmentScope] = useState<EnvironmentTier>('development');
  const [authMethod, setAuthMethod] = useState<AdapterMethod>('OAuth');
  const [secretVaultRef, setSecretVaultRef] = useState('');

  const canManage = role === 'owner' || role === 'administrator';

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/service-accounts', {
        method: 'POST',
        body: JSON.stringify({
          serviceId,
          accountLabel,
          accountEmail,
          environmentScope,
          authMethod,
          secretVaultRef,
        }),
      });
      setAccountLabel('');
      setAccountEmail('');
      setSecretVaultRef('');
      setShowAdd(false);
      await onRefresh();
      onNotify(tr(lang, 'Đã thêm hồ sơ tài khoản dịch vụ.', 'Service account profile added.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const runAction = async (id: string, action: 'connect' | 'disconnect' | 'check' | 'rotate_token') => {
    try {
      const res = await apiRequest<{ message: string }>(`/api/service-accounts/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await onRefresh();
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/service-accounts/${id}`, { method: 'DELETE' });
      await onRefresh();
      onNotify(tr(lang, 'Đã xóa hồ sơ nội bộ (không xóa tài khoản bên ngoài).', 'Removed internal profile.'));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            {tr(lang, 'Quản lý tài khoản dịch vụ tập trung (TH38 · TH42)', 'Centralized Service Accounts')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              lang,
              'Quản lý hồ sơ OAuth/API, hạn token và chu kỳ xoay vòng khóa. Không lưu mật khẩu hay token plaintext.',
              'Manage OAuth/API account profiles and 90-day token rotation metadata. Zero plaintext credentials stored.'
            )}
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 px-3.5 py-2 text-xs font-medium text-white shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {tr(lang, 'Thêm tài khoản dịch vụ', 'Add Account Profile')}
          </button>
        )}
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Nhà cung cấp', 'Provider')}</span>
            <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs">
              {store.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Tên hồ sơ *', 'Profile Label *')}</span>
            <input required value={accountLabel} onChange={(e) => setAccountLabel(e.target.value)} placeholder="TIM GitHub Production Org" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs" />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">Email / Org</span>
            <input value={accountEmail} onChange={(e) => setAccountEmail(e.target.value)} placeholder="optional" className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs" />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Môi trường', 'Environment')}</span>
            <select value={environmentScope} onChange={(e) => setEnvironmentScope(e.target.value as EnvironmentTier)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs">
              <option value="development">Development</option>
              <option value="experience">Experience</option>
              <option value="staging">Staging</option>
              <option value="production">Production</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">{tr(lang, 'Phương thức', 'Auth Method')}</span>
            <select value={authMethod} onChange={(e) => setAuthMethod(e.target.value as AdapterMethod)} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs">
              <option value="OAuth">OAuth</option>
              <option value="API">API</option>
              <option value="MCP">MCP</option>
              <option value="CLI">CLI</option>
              <option value="Webhook">Webhook</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-400">Secret Vault Reference</span>
            <input value={secretVaultRef} onChange={(e) => setSecretVaultRef(e.target.value)} placeholder="vault://accounts/..." className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono" />
          </label>
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-xs text-slate-600 cursor-pointer">{tr(lang, 'Hủy', 'Cancel')}</button>
            <button type="submit" className="rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-medium text-white cursor-pointer">{tr(lang, 'Lưu hồ sơ', 'Save Profile')}</button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[820px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-4">{tr(lang, 'Hồ sơ tài khoản', 'Account Profile')}</th>
              <th className="py-3 px-3">{tr(lang, 'Môi trường', 'Env')}</th>
              <th className="py-3 px-3">{tr(lang, 'Trạng thái', 'Status')}</th>
              <th className="py-3 px-3">{tr(lang, 'Tham chiếu Vault', 'Vault Ref')}</th>
              <th className="py-3 px-3">{tr(lang, 'Xoay vòng gần nhất', 'Last Rotated')}</th>
              <th className="py-3 px-4 text-right">{tr(lang, 'Thao tác', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {store.serviceAccounts.map((acc) => {
              const st = AUTOMATION_STATE_LABELS[acc.status];
              return (
                <tr key={acc.id}>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900 dark:text-white">{acc.accountLabel}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      {acc.serviceId} · {acc.authMethod} · {acc.projectIds.length} proj
                    </p>
                  </td>
                  <td className="py-3 px-3 capitalize text-slate-600 dark:text-slate-300">{acc.environmentScope}</td>
                  <td className={`py-3 px-3 font-medium ${st.tone}`}>{st[lang]}</td>
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-500">{acc.secretVaultRef}</td>
                  <td className="py-3 px-3 font-mono tabular-nums text-[11px] text-slate-500">
                    {acc.lastRotatedAt ? formatDateTime(acc.lastRotatedAt, lang) : '—'}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    <button onClick={() => runAction(acc.id, 'connect')} className="text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">
                      {tr(lang, 'Kết nối', 'Connect')}
                    </button>
                    <button onClick={() => runAction(acc.id, 'check')} className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer">
                      {tr(lang, 'Kiểm tra', 'Check')}
                    </button>
                    {canManage && (
                      <>
                        <button onClick={() => runAction(acc.id, 'rotate_token')} title="Record Token Rotation" className="text-amber-700 dark:text-amber-400 hover:underline cursor-pointer inline-flex items-center gap-0.5">
                          <RefreshCw className="w-3 h-3" />
                          Rotate
                        </button>
                        <button onClick={() => runAction(acc.id, 'disconnect')} title="Disconnect" className="text-slate-400 hover:text-slate-700 cursor-pointer">
                          <Unplug className="w-3.5 h-3.5 inline" />
                        </button>
                        <button onClick={() => handleDelete(acc.id)} title="Delete internal profile" className="text-slate-400 hover:text-rose-600 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
