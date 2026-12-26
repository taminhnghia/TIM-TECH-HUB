import { GoogleGenAI } from '@google/genai';

export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'openai_compatible';
export type AdapterStatus =
  | 'NOT_CONFIGURED'
  | 'CONFIGURED'
  | 'CONNECTED'
  | 'DISCONNECTED'
  | 'ERROR'
  | 'MANUAL_HANDOFF';

export interface AiProviderStatus {
  id: AiProviderId;
  name: string;
  state: AdapterStatus;
  defaultModel: string;
  endpointConfigured: boolean;
  lastVerifiedAt: string | null;
  lastError: string | null;
  note: string;
}

export interface ExternalAdapterStatus {
  id: string;
  name: string;
  kind: 'ai_api' | 'studio_handoff' | 'git_platform' | 'deploy_platform' | 'database';
  state: AdapterStatus;
  keyPresent: boolean;
  lastVerifiedAt: string | null;
  note: string;
}

export interface AiCompletionRequest {
  provider: AiProviderId;
  model?: string;
  prompt: string;
  system?: string;
  timeoutMs?: number;
  maxRetries?: number;
  budgetCapUsd?: number;
  currentSpentUsd?: number;
}

export interface AiCompletionResult {
  provider: AiProviderId;
  model: string;
  text: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
}

const DEFAULT_MODELS: Record<AiProviderId, string> = {
  gemini: 'gemini-helium',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-sonnet-latest',
  openai_compatible: process.env.OPENAI_COMPAT_MODEL || 'default-model',
};

// Tracks live-verified probe results in memory.
// Per SMP04 §06: presence of an API key alone ONLY yields CONFIGURED, never CONNECTED.
const PROBE_VERIFICATIONS = new Map<string, { state: 'CONNECTED' | 'ERROR'; at: string; error?: string }>();

export function recordAdapterProbeResult(id: string, ok: boolean, error?: string): void {
  PROBE_VERIFICATIONS.set(id, {
    state: ok ? 'CONNECTED' : 'ERROR',
    at: new Date().toISOString(),
    error,
  });
}

function resolveKeyedState(id: string, configured: boolean): { state: AdapterStatus; at: string | null; err: string | null } {
  if (!configured) {
    return { state: 'NOT_CONFIGURED', at: null, err: null };
  }
  const probe = PROBE_VERIFICATIONS.get(id);
  if (probe) {
    return { state: probe.state, at: probe.at, err: probe.error || null };
  }
  // Key is configured in env, NOT yet live-verified -> honest CONFIGURED state.
  return { state: 'CONFIGURED', at: null, err: null };
}

export function listAiProviderStatuses(): AiProviderStatus[] {
  const compatUrl = Boolean(process.env.OPENAI_COMPAT_BASE_URL);
  const compatKey = Boolean(process.env.OPENAI_COMPAT_API_KEY);

  const entries: Array<{
    id: AiProviderId;
    name: string;
    configured: boolean;
    endpointConfigured: boolean;
    missingNote: string;
    configuredNote: string;
  }> = [
    {
      id: 'gemini',
      name: 'Google Gemini API',
      configured: Boolean(process.env.GEMINI_API_KEY),
      endpointConfigured: true,
      missingNote: 'Chưa cấu hình GEMINI_API_KEY phía máy chủ.',
      configuredNote: 'Đã phát hiện GEMINI_API_KEY phía máy chủ (chưa chạy probe xác minh trực tiếp).',
    },
    {
      id: 'openai',
      name: 'OpenAI API',
      configured: Boolean(process.env.OPENAI_API_KEY),
      endpointConfigured: true,
      missingNote: 'Chưa cấu hình OPENAI_API_KEY phía máy chủ.',
      configuredNote: 'Đã phát hiện OPENAI_API_KEY phía máy chủ (chưa chạy probe xác minh trực tiếp).',
    },
    {
      id: 'anthropic',
      name: 'Anthropic Claude API',
      configured: Boolean(process.env.ANTHROPIC_API_KEY),
      endpointConfigured: true,
      missingNote: 'Chưa cấu hình ANTHROPIC_API_KEY phía máy chủ.',
      configuredNote: 'Đã phát hiện ANTHROPIC_API_KEY phía máy chủ (chưa chạy probe xác minh trực tiếp).',
    },
    {
      id: 'openai_compatible',
      name: 'OpenAI-Compatible Provider',
      configured: compatUrl && compatKey,
      endpointConfigured: compatUrl,
      missingNote: 'Chưa cấu hình OPENAI_COMPAT_BASE_URL / OPENAI_COMPAT_API_KEY.',
      configuredNote: 'Đã cấu hình endpoint & khóa OpenAI-Compatible (chưa chạy probe xác minh trực tiếp).',
    },
  ];

  return entries.map((e) => {
    const resolved = resolveKeyedState(e.id, e.configured);
    return {
      id: e.id,
      name: e.name,
      state: resolved.state,
      defaultModel: DEFAULT_MODELS[e.id],
      endpointConfigured: e.endpointConfigured,
      lastVerifiedAt: resolved.at,
      lastError: resolved.err,
      note:
        resolved.state === 'CONNECTED'
          ? `Đã xác minh kết nối trực tiếp lúc ${resolved.at}.`
          : resolved.state === 'ERROR'
          ? `Kiểm tra thất bại: ${resolved.err || 'Lỗi kết nối.'}`
          : resolved.state === 'CONFIGURED'
          ? e.configuredNote
          : e.missingNote,
    };
  });
}

export function listAllAdapterStatuses(): ExternalAdapterStatus[] {
  const aiStatuses = listAiProviderStatuses().map<ExternalAdapterStatus>((p) => ({
    id: p.id,
    name: p.name,
    kind: 'ai_api',
    state: p.state,
    keyPresent: p.state !== 'NOT_CONFIGURED',
    lastVerifiedAt: p.lastVerifiedAt,
    note: p.note,
  }));

  const ghConfigured = Boolean(process.env.GITHUB_TOKEN);
  const gh = resolveKeyedState('github', ghConfigured);
  const vercelConfigured = Boolean(process.env.VERCEL_TOKEN);
  const vc = resolveKeyedState('vercel', vercelConfigured);
  const supaConfigured = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
  const sb = resolveKeyedState('supabase', supaConfigured);

  return [
    ...aiStatuses,
    {
      id: 'google_ai_studio',
      name: 'Google AI Studio',
      kind: 'studio_handoff',
      state: 'MANUAL_HANDOFF',
      keyPresent: false,
      lastVerifiedAt: null,
      note: 'Chuyển giao thủ công minh bạch: sao chép SMP đã đánh phiên bản để dán vào Google AI Studio.',
    },
    {
      id: 'github',
      name: 'GitHub API',
      kind: 'git_platform',
      state: gh.state,
      keyPresent: ghConfigured,
      lastVerifiedAt: gh.at,
      note: ghConfigured
        ? gh.state === 'CONNECTED'
          ? 'Đã xác minh truy cập GitHub API.'
          : 'Đã có GITHUB_TOKEN phía máy chủ (chưa probe xác minh).'
        : 'Chưa cấu hình GITHUB_TOKEN (chỉ đọc repository công khai khi chạy Discovery).',
    },
    {
      id: 'vercel',
      name: 'Vercel API',
      kind: 'deploy_platform',
      state: vc.state,
      keyPresent: vercelConfigured,
      lastVerifiedAt: vc.at,
      note: vercelConfigured
        ? vc.state === 'CONNECTED'
          ? 'Đã xác minh truy cập Vercel API.'
          : 'Đã có VERCEL_TOKEN phía máy chủ (chưa probe xác minh).'
        : 'Chưa cấu hình VERCEL_TOKEN.',
    },
    {
      id: 'supabase',
      name: 'Supabase PostgreSQL',
      kind: 'database',
      state: sb.state,
      keyPresent: supaConfigured,
      lastVerifiedAt: sb.at,
      note: supaConfigured
        ? sb.state === 'CONNECTED'
          ? 'Đã xác minh kết nối Supabase PostgreSQL.'
          : 'Đã cấu hình biến Supabase phía máy chủ (chưa xác minh migration).'
        : 'Chưa cấu hình SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.',
    },
  ];
}

function estimateCostUsd(provider: AiProviderId, inTok: number, outTok: number): number {
  const rates: Record<AiProviderId, [number, number]> = {
    gemini: [0.00015, 0.0006],
    openai: [0.00015, 0.0006],
    anthropic: [0.003, 0.015],
    openai_compatible: [0, 0],
  };
  const [inRate, outRate] = rates[provider];
  return Number((((inTok / 1000) * inRate) + ((outTok / 1000) * outRate)).toFixed(6));
}

export async function runAiCompletion(req: AiCompletionRequest): Promise<AiCompletionResult> {
  if (
    typeof req.budgetCapUsd === 'number' &&
    typeof req.currentSpentUsd === 'number' &&
    req.currentSpentUsd >= req.budgetCapUsd
  ) {
    throw new Error('Đã chạm trần ngân sách AI (budget cap). Dừng thực thi để kiểm soát chi phí.');
  }

  const model = req.model || DEFAULT_MODELS[req.provider];
  const timeoutMs = Math.min(45_000, Math.max(3_000, req.timeoutMs || 25_000));
  const maxRetries = Math.min(2, Math.max(0, req.maxRetries ?? 1));
  const startedAt = Date.now();

  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      if (req.provider === 'gemini') {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) throw new Error('NOT_CONFIGURED: GEMINI_API_KEY chưa được cấu hình.');
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const interaction = await ai.interactions.create({
          model,
          input: req.system ? `${req.system}\n\n${req.prompt}` : req.prompt,
        });
        const text = interaction.output_text || '';
        const inputTokens = Math.ceil((req.prompt.length + (req.system?.length || 0)) / 4);
        const outputTokens = Math.ceil(text.length / 4);
        recordAdapterProbeResult('gemini', true);
        return {
          provider: 'gemini',
          model,
          text,
          inputTokens,
          outputTokens,
          estimatedCostUsd: estimateCostUsd('gemini', inputTokens, outputTokens),
          latencyMs: Date.now() - startedAt,
        };
      }

      if (req.provider === 'openai' || req.provider === 'openai_compatible') {
        const isCompat = req.provider === 'openai_compatible';
        const apiKey = isCompat ? process.env.OPENAI_COMPAT_API_KEY : process.env.OPENAI_API_KEY;
        const baseUrl = isCompat
          ? (process.env.OPENAI_COMPAT_BASE_URL || '').replace(/\/+$/, '')
          : 'https://api.openai.com/v1';
        if (!apiKey || !baseUrl) {
          throw new Error(`NOT_CONFIGURED: Chưa cấu hình khóa/endpoint cho ${req.provider}.`);
        }
        const res = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [
              ...(req.system ? [{ role: 'system', content: req.system }] : []),
              { role: 'user', content: req.prompt },
            ],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) throw new Error(`${req.provider} HTTP ${res.status}`);
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const text = json.choices?.[0]?.message?.content || '';
        const inputTokens = json.usage?.prompt_tokens || Math.ceil(req.prompt.length / 4);
        const outputTokens = json.usage?.completion_tokens || Math.ceil(text.length / 4);
        recordAdapterProbeResult(req.provider, true);
        return {
          provider: req.provider,
          model,
          text,
          inputTokens,
          outputTokens,
          estimatedCostUsd: estimateCostUsd(req.provider, inputTokens, outputTokens),
          latencyMs: Date.now() - startedAt,
        };
      }

      if (req.provider === 'anthropic') {
        const apiKey = process.env.ANTHROPIC_API_KEY;
        if (!apiKey) throw new Error('NOT_CONFIGURED: ANTHROPIC_API_KEY chưa được cấu hình.');
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens: 2048,
            ...(req.system ? { system: req.system } : {}),
            messages: [{ role: 'user', content: req.prompt }],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) throw new Error(`anthropic HTTP ${res.status}`);
        const json = (await res.json()) as {
          content?: Array<{ text?: string }>;
          usage?: { input_tokens?: number; output_tokens?: number };
        };
        const text = json.content?.map((c) => c.text || '').join('') || '';
        const inputTokens = json.usage?.input_tokens || Math.ceil(req.prompt.length / 4);
        const outputTokens = json.usage?.output_tokens || Math.ceil(text.length / 4);
        recordAdapterProbeResult('anthropic', true);
        return {
          provider: 'anthropic',
          model,
          text,
          inputTokens,
          outputTokens,
          estimatedCostUsd: estimateCostUsd('anthropic', inputTokens, outputTokens),
          latencyMs: Date.now() - startedAt,
        };
      }
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('NOT_CONFIGURED:')) throw err;
      recordAdapterProbeResult(req.provider, false, msg || 'Probe error');
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('AI Gateway request failed.');
}
