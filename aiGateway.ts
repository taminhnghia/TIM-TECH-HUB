import { GoogleGenAI } from '@google/genai';

export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'openai_compatible';
export type AiProviderState = 'CONNECTED' | 'NOT_CONFIGURED' | 'ERROR';

export interface AiProviderStatus {
  id: AiProviderId;
  name: string;
  state: AiProviderState;
  defaultModel: string;
  endpointConfigured: boolean;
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

export function listAiProviderStatuses(): AiProviderStatus[] {
  const compatUrl = Boolean(process.env.OPENAI_COMPAT_BASE_URL);
  const compatKey = Boolean(process.env.OPENAI_COMPAT_API_KEY);
  return [
    {
      id: 'gemini',
      name: 'Google Gemini API',
      state: process.env.GEMINI_API_KEY ? 'CONNECTED' : 'NOT_CONFIGURED',
      defaultModel: DEFAULT_MODELS.gemini,
      endpointConfigured: true,
      note: process.env.GEMINI_API_KEY
        ? 'GEMINI_API_KEY sẵn sàng phía máy chủ (không lộ ra trình duyệt).'
        : 'Chưa cấu hình GEMINI_API_KEY.',
    },
    {
      id: 'openai',
      name: 'OpenAI API',
      state: process.env.OPENAI_API_KEY ? 'CONNECTED' : 'NOT_CONFIGURED',
      defaultModel: DEFAULT_MODELS.openai,
      endpointConfigured: true,
      note: process.env.OPENAI_API_KEY
        ? 'OPENAI_API_KEY sẵn sàng phía máy chủ.'
        : 'Chưa cấu hình OPENAI_API_KEY.',
    },
    {
      id: 'anthropic',
      name: 'Anthropic Claude API',
      state: process.env.ANTHROPIC_API_KEY ? 'CONNECTED' : 'NOT_CONFIGURED',
      defaultModel: DEFAULT_MODELS.anthropic,
      endpointConfigured: true,
      note: process.env.ANTHROPIC_API_KEY
        ? 'ANTHROPIC_API_KEY sẵn sàng phía máy chủ.'
        : 'Chưa cấu hình ANTHROPIC_API_KEY.',
    },
    {
      id: 'openai_compatible',
      name: 'OpenAI-Compatible Provider',
      state: compatUrl && compatKey ? 'CONNECTED' : 'NOT_CONFIGURED',
      defaultModel: DEFAULT_MODELS.openai_compatible,
      endpointConfigured: compatUrl,
      note:
        compatUrl && compatKey
          ? 'Đã cấu hình OPENAI_COMPAT_BASE_URL và khóa phía máy chủ.'
          : 'Chưa cấu hình OPENAI_COMPAT_BASE_URL / OPENAI_COMPAT_API_KEY.',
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
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('AI Gateway request failed.');
}
