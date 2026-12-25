import React, { useMemo, useState } from 'react';
import { Check, ArrowRight, ArrowLeft, AlertTriangle, FileCheck2 } from 'lucide-react';
import type { HubStore, Lang } from '../types.ts';
import { formatDateTime, tr } from '../i18n.ts';
import { apiRequest } from '../api.ts';

interface SetupWizardProps {
  store: HubStore;
  lang: Lang;
  initialProjectId?: string;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const SetupWizardView: React.FC<SetupWizardProps> = ({
  store,
  lang,
  initialProjectId,
  onRefresh,
  onNotify,
}) => {
  const activeProjects = useMemo(
    () => store.projects.filter((p) => !p.isDeleted),
    [store.projects]
  );

  const [step, setStep] = useState(1);
  const [projectId, setProjectId] = useState(initialProjectId || activeProjects[0]?.id || '');
  const [serviceIds, setServiceIds] = useState<string[]>(['github', 'vercel', 'supabase']);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [approvedDryRun, setApprovedDryRun] = useState(false);
  const [saving, setSaving] = useState(false);

  const project = activeProjects.find((p) => p.id === projectId) || activeProjects[0];

  const missingEnvs = useMemo(
    () =>
      store.envVars.filter(
        (e) => e.projectId === project?.id && e.status === 'missing'
      ),
    [store.envVars, project]
  );

  const checklist = useMemo(() => {
    const items = [
      { id: 'chk-scope', label: tr(lang, 'Xác nhận phạm vi môi trường (Preview trước Production)', 'Confirm environment scope (Preview before Production)') },
      { id: 'chk-perms', label: tr(lang, 'Cấp quyền OAuth/API tối thiểu (least privilege)', 'Grant least-privilege OAuth/API scopes') },
      { id: 'chk-secret', label: tr(lang, 'Đưa secret vào Secret Store nhà cung cấp (không lưu plaintext)', 'Store secrets in provider vault (no plaintext)') },
    ];
    serviceIds.forEach((sid) => {
      const svc = store.services.find((s) => s.id === sid);
      if (svc) {
        items.push({
          id: `chk-${sid}`,
          label: tr(
            lang,
            `Xác minh điều kiện tích hợp cho ${svc.name}`,
            `Verify integration prerequisites for ${svc.name}`
          ),
        });
      }
    });
    return items;
  }, [serviceIds, store.services, lang]);

  const completedCount = checklist.filter((i) => checkedItems[i.id]).length;

  const toggleService = (id: string) => {
    setServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAccept = async () => {
    if (!project) return;
    setSaving(true);
    try {
      await apiRequest('/api/wizard/accept', {
        method: 'POST',
        body: JSON.stringify({
          projectId: project.id,
          serviceIds,
          checklistCompleted: completedCount,
          checklistTotal: checklist.length,
          missingEnvCount: missingEnvs.length,
          summary: `Báo cáo nghiệm thu MÔ PHỎNG cho ${project.name}: ${completedCount}/${checklist.length} bước hoàn tất, ${missingEnvs.length} biến môi trường còn thiếu. Chưa thay đổi tài khoản dịch vụ thật.`,
        }),
      });
      await onRefresh();
      onNotify(
        tr(
          lang,
          'Đã lưu báo cáo nghiệm thu (mô phỏng) vào hệ thống.',
          'Saved simulated acceptance report.'
        )
      );
      setStep(5);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const steps = [
    tr(lang, '1. Dự án & Dịch vụ', '1. Project & Services'),
    tr(lang, '2. Checklist & Env', '2. Checklist & Env'),
    tr(lang, '3. Kế hoạch thay đổi', '3. Change Plan'),
    tr(lang, '4. Chạy mô phỏng', '4. Simulated Apply'),
    tr(lang, '5. Nghiệm thu', '5. Acceptance'),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          {tr(lang, 'Production Setup Wizard', 'Production Setup Wizard')}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tr(
            lang,
            'Quy trình chuẩn hóa: chọn dự án, kiểm tra điều kiện tiên quyết, phát hiện biến môi trường thiếu và lưu báo cáo nghiệm thu (chạy mô phỏng an toàn).',
            'Guided workflow: select project, verify prerequisites, detect missing env vars, and record an acceptance report safely in simulation.'
          )}
        </p>
      </div>

      {/* Stepper */}
      <div className="flex flex-wrap gap-2">
        {steps.map((label, idx) => {
          const n = idx + 1;
          const active = step === n;
          const done = step > n;
          return (
            <button
              key={label}
              onClick={() => setStep(n)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'border-blue-700 bg-blue-700 text-white'
                  : done
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        {step === 1 && (
          <div className="space-y-5">
            <label className="block space-y-1.5 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {tr(lang, 'Chọn dự án cần thiết lập', 'Select target project')}
              </span>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                {activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code}) — {p.status}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {tr(lang, 'Chọn dịch vụ cần tích hợp', 'Select services to integrate')}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {store.services.map((svc) => {
                  const selected = serviceIds.includes(svc.id);
                  return (
                    <button
                      type="button"
                      key={svc.id}
                      onClick={() => toggleService(svc.id)}
                      className={`px-3 py-2 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="font-medium block">{svc.name}</span>
                      <span className="text-[11px] text-slate-500">{svc.category}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {tr(lang, 'Checklist cấu hình tự động', 'Auto-generated Checklist')} ({completedCount}/{checklist.length})
              </h2>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {checklist.map((item) => (
                  <label
                    key={item.id}
                    className="px-4 py-3 flex items-center gap-3 text-xs text-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(checkedItems[item.id])}
                      onChange={() =>
                        setCheckedItems((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                      }
                      className="accent-blue-700"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 text-xs space-y-1.5">
              <p className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                {tr(
                  lang,
                  `Phát hiện ${missingEnvs.length} biến môi trường còn thiếu cho ${project?.name}`,
                  `Detected ${missingEnvs.length} missing env vars for ${project?.name}`
                )}
              </p>
              {missingEnvs.map((env) => (
                <p key={env.id} className="font-mono text-amber-800 dark:text-amber-300">
                  {env.key} ({env.environment}) · {env.secretRef}
                </p>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Kế hoạch thay đổi dự kiến (Dry-run Plan)', 'Proposed Change Plan')}
            </h2>
            <ul className="space-y-2 list-disc list-inside text-slate-700 dark:text-slate-300">
              <li>{tr(lang, `Dự án mục tiêu: ${project?.name} (${project?.code})`, `Target project: ${project?.name}`)}</li>
              <li>{tr(lang, `Các adapter tham gia: ${serviceIds.join(', ')}`, `Selected adapters: ${serviceIds.join(', ')}`)}</li>
              <li>{tr(lang, 'Không tự tạo chi phí, không kích hoạt thanh toán production.', 'Zero cost impact; Production billing remains locked.')}</li>
              <li>{tr(lang, 'Các dịch vụ chưa kết nối OAuth/API sẽ được ghi chú hướng dẫn thủ công.', 'Unconnected services are flagged with manual guides.')}</li>
            </ul>
            <label className="flex items-center gap-2 pt-2 font-medium text-slate-900 dark:text-white cursor-pointer">
              <input
                type="checkbox"
                checked={approvedDryRun}
                onChange={(e) => setApprovedDryRun(e.target.checked)}
                className="accent-blue-700"
              />
              {tr(
                lang,
                'Tôi xác nhận chạy bước kiểm thử & lưu báo cáo ở chế độ MÔ PHỎNG.',
                'I confirm executing this workflow strictly in SIMULATED mode.'
              )}
            </label>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Thực thi mô phỏng & kiểm tra điều kiện', 'Execute Simulated Verification')}
            </h2>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 font-mono space-y-1.5 text-slate-700 dark:text-slate-300">
              <p>[SIMULATED] Target: {project?.code} ({project?.name})</p>
              <p>[SIMULATED] Services checked: {serviceIds.length}</p>
              <p>[SIMULATED] Checklist completed: {completedCount}/{checklist.length}</p>
              <p>[SIMULATED] Missing env refs: {missingEnvs.length}</p>
              <p>[HONEST] External live changes applied: 0</p>
            </div>
            <button
              onClick={handleAccept}
              disabled={!approvedDryRun || saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              <FileCheck2 className="w-4 h-4" />
              {saving ? tr(lang, 'Đang lưu...', 'Saving...') : tr(lang, 'Lưu báo cáo nghiệm thu (Mô phỏng)', 'Save Acceptance Report')}
            </button>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold text-sm">
              <Check className="w-4 h-4" />
              {tr(lang, 'Báo cáo nghiệm thu mô phỏng đã được lưu trữ', 'Simulated Acceptance Reports')}
            </div>
            {store.acceptanceReports.length === 0 ? (
              <p className="text-slate-500">{tr(lang, 'Chưa có báo cáo nào.', 'No reports saved yet.')}</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {store.acceptanceReports.map((r) => (
                  <div key={r.id} className="p-3.5 space-y-1">
                    <p className="font-medium text-slate-900 dark:text-white">{r.summary}</p>
                    <p className="text-slate-500 font-mono tabular-nums">
                      {formatDateTime(r.createdAt, lang)} · {r.createdBy} · {tr(lang, 'Mô phỏng', 'Simulated')}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Navigation Footer */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <button
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={step === 1}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {tr(lang, 'Quay lại', 'Back')}
          </button>
          {step < 4 && (
            <button
              onClick={() => setStep((s) => Math.min(5, s + 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
            >
              {tr(lang, 'Tiếp tục', 'Next')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
