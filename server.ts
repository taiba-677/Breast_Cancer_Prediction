import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_N8N_WEBHOOK_URL =
  'https://ghkd.app.n8n.cloud/webhook/6c7a1ba2-5ad5-4e92-8a70-651e00f804b1';
const DEFAULT_PREDICT_API_URL =
  'https://indices-deposit-induction-solution.trycloudflare.com/predict';

const REQUIRED_FEATURES: readonly string[] = [
  'radius_mean',
  'texture_mean',
  'perimeter_mean',
  'area_mean',
  'smoothness_mean',
  'compactness_mean',
  'concavity_mean',
  'concave points_mean',
  'symmetry_mean',
  'fractal_dimension_mean',
  'radius_se',
  'texture_se',
  'perimeter_se',
  'area_se',
  'smoothness_se',
  'compactness_se',
  'concavity_se',
  'concave points_se',
  'symmetry_se',
  'fractal_dimension_se',
  'radius_worst',
  'texture_worst',
  'perimeter_worst',
  'area_worst',
  'smoothness_worst',
  'compactness_worst',
  'concavity_worst',
  'concave points_worst',
  'symmetry_worst',
  'fractal_dimension_worst',
];

function validateHttpsEndpoint(raw: string | undefined, fallback: string): string {
  const candidate = (raw ?? '').trim() || fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return fallback;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return fallback;
    }
    return parsed.toString();
  } catch {
    return fallback;
  }
}

const N8N_WEBHOOK_URL = DEFAULT_N8N_WEBHOOK_URL;
const PREDICT_API_URL = DEFAULT_PREDICT_API_URL;

const PORT = Number(process.env.PORT) || 3000;
const REQUEST_TIMEOUT_MS = 45000;

function extractAgentText(payload: unknown): string {
  if (typeof payload === 'string') {
    return payload.trim();
  }
  if (Array.isArray(payload)) {
    const parts = payload.map((item) => extractAgentText(item)).filter(Boolean);
    return parts.join('\n\n');
  }
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    for (const key of ['output', 'text', 'message', 'response', 'reply', 'answer', 'result']) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) {
        return value.trim();
      }
      if (value && typeof value === 'object') {
        const nested = extractAgentText(value);
        if (nested) {
          return nested;
        }
      }
    }
    if (record.data) {
      const nested = extractAgentText(record.data);
      if (nested) {
        return nested;
      }
    }
    return JSON.stringify(record, null, 2);
  }
  return '';
}

function buildWorkflowDiagnosticHint(status: number, bodyText: string): string | undefined {
  const lower = bodyText.toLowerCase();
  if (lower.includes('no respond to webhook')) {
    return 'In your Breast Cancer MCP Client workflow, connect the "Webhook" trigger node output to the "AI Agent" input (it is unconnected in the exported JSON), and update "Chat Memory" from $("Chat Webhook") to $("Webhook"). Then save and re-activate the workflow.';
  }
  if (lower.includes('chat webhook') || lower.includes('referenced node')) {
    return 'In your attached Breast Cancer MCP Client JSON, Chat Memory references $("Chat Webhook") while the trigger node is named "Webhook". Rename the node or update that expression to $("Webhook").';
  }
  if (status === 404 || lower.includes('not registered')) {
    return 'Verify that the "Breast Cancer MCP Client" workflow is Active in n8n and that the production webhook URL matches path 6c7a1ba2-5ad5-4e92-8a70-651e00f804b1.';
  }
  if (status === 500 || !bodyText.trim()) {
    return 'Check n8n execution logs: in your attached Breast Cancer MCP Client JSON, the "Webhook" node is missing a connection to "AI Agent", and "Chat Memory" references $("Chat Webhook") instead of $("Webhook").';
  }
  if (lower.includes('trycloudflare') || status === 502 || status === 503 || status === 504) {
    return 'The MCP Server calls a trycloudflare.com quick tunnel URL that may be offline or expired. Confirm the classifier server and tunnel are running.';
  }
  return undefined;
}

function parsePredictionPayload(raw: unknown): {
  predictedClass: 'Benign' | 'Malignant' | null;
  malignantProbability: number | null;
  probability: number | null;
  probabilities: Record<string, number> | null;
} {
  const unwrapped = Array.isArray(raw) && raw.length > 0 ? raw[0] : raw;
  if (!unwrapped || typeof unwrapped !== 'object') {
    return { predictedClass: null, malignantProbability: null, probability: null, probabilities: null };
  }
  const obj = unwrapped as Record<string, unknown>;

  let predictedClass: 'Benign' | 'Malignant' | null = null;
  const classCandidates = [
    obj.prediction,
    obj.predicted_class,
    obj.class,
    obj.label,
    obj.diagnosis,
    obj.result,
  ];
  for (const val of classCandidates) {
    if (typeof val === 'string') {
      const lower = val.toLowerCase();
      if (lower.includes('benign')) {
        predictedClass = 'Benign';
        break;
      }
      if (lower.includes('malignant')) {
        predictedClass = 'Malignant';
        break;
      }
    } else if (typeof val === 'number') {
      if (val === 1) {
        predictedClass = 'Benign';
        break;
      }
      if (val === 0) {
        predictedClass = 'Malignant';
        break;
      }
    }
  }

  let probability: number | null = null;
  for (const key of ['probability', 'confidence', 'score', 'prob']) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      probability = val > 1 && val <= 100 ? val / 100 : val;
      break;
    }
  }

  let malignantProbability: number | null = null;
  let probabilities: Record<string, number> | null = null;
  if (typeof obj.malignant_probability === 'number' && Number.isFinite(obj.malignant_probability)) {
    const malProb =
      obj.malignant_probability > 1 && obj.malignant_probability <= 100
        ? obj.malignant_probability / 100
        : obj.malignant_probability;
    malignantProbability = Math.max(0, Math.min(1, malProb));
    probabilities = {
      malignant: malignantProbability,
      benign: Math.max(0, Math.min(1, 1 - malignantProbability)),
    };
    if (probability === null && predictedClass) {
      probability = predictedClass === 'Malignant' ? malignantProbability : probabilities.benign;
    }
  }
  if (obj.probabilities && typeof obj.probabilities === 'object' && !Array.isArray(obj.probabilities)) {
    const entries: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj.probabilities as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        entries[k] = v > 1 && v <= 100 ? v / 100 : v;
      }
    }
    if (Object.keys(entries).length > 0) {
      probabilities = entries;
      if (malignantProbability === null && typeof entries.malignant === 'number') {
        malignantProbability = entries.malignant;
      }
    }
  }

  return { predictedClass, malignantProbability, probability, probabilities };
}

function validateFeaturesObject(
  input: unknown
): { ok: true; features: Record<string, number> } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'features must be a JSON object containing all 30 numeric measurements.' };
  }
  const source = input as Record<string, unknown>;
  const cleaned: Record<string, number> = {};
  const missing: string[] = [];
  const invalid: string[] = [];

  for (const key of REQUIRED_FEATURES) {
    const value = source[key];
    if (value === undefined || value === null || value === '') {
      missing.push(key);
      continue;
    }
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(num) || num < 0) {
      invalid.push(key);
      continue;
    }
    cleaned[key] = num;
  }

  if (missing.length > 0) {
    return {
      ok: false,
      error: `Missing ${missing.length} feature(s): ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '...' : ''}.`,
    };
  }
  if (invalid.length > 0) {
    return {
      ok: false,
      error: `Invalid numeric value(s) for: ${invalid.slice(0, 5).join(', ')}${invalid.length > 5 ? '...' : ''}.`,
    };
  }
  return { ok: true, features: cleaned };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    let webhookHost = '';
    let predictHost = '';
    try {
      webhookHost = new URL(N8N_WEBHOOK_URL).hostname;
    } catch {
      webhookHost = 'invalid';
    }
    try {
      predictHost = new URL(PREDICT_API_URL).hostname;
    } catch {
      predictHost = 'invalid';
    }
    res.json({
      ok: true,
      webhookConfigured: Boolean(N8N_WEBHOOK_URL),
      webhookHost,
      predictConfigured: Boolean(PREDICT_API_URL),
      predictHost,
    });
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const rawChatInput = body?.chatInput;
    const rawSessionId = body?.sessionId;

    if (typeof rawChatInput !== 'string' || !rawChatInput.trim()) {
      res.status(400).json({ ok: false, error: 'chatInput must be a non-empty string.' });
      return;
    }
    if (rawChatInput.length > 16000) {
      res.status(400).json({ ok: false, error: 'chatInput exceeds maximum length of 16,000 characters.' });
      return;
    }

    const sessionId =
      typeof rawSessionId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(rawSessionId.trim())
        ? rawSessionId.trim()
        : 'cytolab-default';

    const startedAt = Date.now();

    try {
      const upstream = await fetchWithTimeout(
        N8N_WEBHOOK_URL,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/plain;q=0.9',
          },
          body: JSON.stringify({
            chatInput: rawChatInput.trim(),
            sessionId,
          }),
        },
        REQUEST_TIMEOUT_MS
      );

      const elapsedMs = Date.now() - startedAt;
      const contentType = upstream.headers.get('content-type') || '';
      const rawText = await upstream.text();

      let parsed: unknown = null;
      if (rawText.trim()) {
        if (contentType.includes('application/json')) {
          try {
            parsed = JSON.parse(rawText);
          } catch {
            parsed = rawText;
          }
        } else {
          try {
            parsed = JSON.parse(rawText);
          } catch {
            parsed = rawText;
          }
        }
      }

      if (!upstream.ok) {
        const hint = buildWorkflowDiagnosticHint(upstream.status, rawText);
        res.status(502).json({
          ok: false,
          upstreamStatus: upstream.status,
          elapsedMs,
          error: `n8n webhook responded with HTTP ${upstream.status}${rawText.trim() ? `: ${rawText.trim().slice(0, 320)}` : ' (empty body)'}.`,
          diagnosticHint: hint,
        });
        return;
      }

      const reply = extractAgentText(parsed);
      if (!reply) {
        res.status(502).json({
          ok: false,
          upstreamStatus: upstream.status,
          elapsedMs,
          error: 'n8n webhook returned HTTP 200 with an empty response body.',
          diagnosticHint: buildWorkflowDiagnosticHint(upstream.status, ''),
        });
        return;
      }

      res.json({
        ok: true,
        output: reply,
        reply,
        raw: parsed,
        upstreamStatus: upstream.status,
        elapsedMs,
      });
    } catch (error) {
      const elapsedMs = Date.now() - startedAt;
      const isAbort = error instanceof Error && error.name === 'AbortError';
      res.status(isAbort ? 504 : 502).json({
        ok: false,
        elapsedMs,
        error: isAbort
          ? 'The n8n webhook timed out after 45 seconds.'
          : 'Could not reach the n8n webhook endpoint. Check network connectivity and workflow status.',
        diagnosticHint: isAbort
          ? 'If the MCP Server classifier tunnel is slow or offline, the AI Agent may wait until it times out.'
          : 'Confirm the n8n workflow URL is reachable and active.',
      });
    }
  });

  app.post('/api/predict', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const validation = validateFeaturesObject(body?.features);
    if (!validation.ok) {
      res.status(400).json({ ok: false, error: validation.error });
      return;
    }

    const startedAt = Date.now();
    try {
      const upstream = await fetchWithTimeout(
        PREDICT_API_URL,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/plain;q=0.9',
          },
          body: JSON.stringify({ features: validation.features }),
        },
        REQUEST_TIMEOUT_MS
      );

      const elapsedMs = Date.now() - startedAt;
      const rawText = await upstream.text();
      let parsed: unknown = null;
      if (rawText.trim()) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = { raw: rawText.trim() };
        }
      }

      if (!upstream.ok) {
        res.status(502).json({
          ok: false,
          upstreamStatus: upstream.status,
          elapsedMs,
          error: `Classifier endpoint responded with HTTP ${upstream.status}${rawText.trim() ? `: ${rawText.trim().slice(0, 300)}` : ''}.`,
          diagnosticHint:
            'The direct trycloudflare.com tunnel may be offline or restarted. Use the MCP Agent mode or verify the tunnel URL.',
        });
        return;
      }

      const summary = parsePredictionPayload(parsed);
      res.json({
        ok: true,
        prediction: summary.predictedClass,
        malignant_probability: summary.malignantProbability,
        raw: parsed,
        predictedClass: summary.predictedClass,
        probability: summary.probability,
        probabilities: summary.probabilities,
        upstreamStatus: upstream.status,
        elapsedMs,
      });
    } catch (error) {
      const elapsedMs = Date.now() - startedAt;
      const isAbort = error instanceof Error && error.name === 'AbortError';
      res.status(isAbort ? 504 : 502).json({
        ok: false,
        elapsedMs,
        error: isAbort
          ? 'Direct classifier endpoint timed out after 45 seconds.'
          : 'Could not reach the direct classifier endpoint.',
        diagnosticHint:
          'Cloudflare quick-tunnel URLs (*.trycloudflare.com) are temporary and stop resolving when the host machine closes the tunnel.',
      });
    }
  });

  app.post('/api/probe', async (_req: Request, res: Response) => {
    const checkEndpoint = async (url: string, label: string) => {
      const started = Date.now();
      try {
        const response = await fetchWithTimeout(url, { method: 'GET' }, 8000);
        return {
          label,
          host: new URL(url).hostname,
          reachable: true,
          httpStatus: response.status,
          elapsedMs: Date.now() - started,
        };
      } catch (err) {
        return {
          label,
          host: new URL(url).hostname,
          reachable: false,
          httpStatus: null,
          elapsedMs: Date.now() - started,
          detail: err instanceof Error && err.name === 'AbortError' ? 'Timed out' : 'Connection failed',
        };
      }
    };

    const [webhook, classifier] = await Promise.all([
      checkEndpoint(N8N_WEBHOOK_URL, 'n8n Webhook'),
      checkEndpoint(PREDICT_API_URL, 'Direct Classifier'),
    ]);

    res.json({ ok: true, checkedAt: new Date().toISOString(), webhook, classifier });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
      return;
    }
    res.status(500).json({ ok: false, error: 'Internal server error.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CytoLab server running on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start CytoLab server:', err);
  process.exit(1);
});
