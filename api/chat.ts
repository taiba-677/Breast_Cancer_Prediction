interface ReqLike {
  method?: string;
  body?: unknown;
  on?: (event: string, listener: (chunk?: unknown) => void) => void;
}

interface ResLike {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (chunk?: string) => void;
}

const DEFAULT_N8N_WEBHOOK_URL =
  'https://ghkd.app.n8n.cloud/webhook/6c7a1ba2-5ad5-4e92-8a70-651e00f804b1';

function sendJson(res: ResLike, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.end(JSON.stringify(payload));
}

function resolveWebhookUrl(): string {
  const raw = (process.env.N8N_WEBHOOK_URL ?? '').trim() || DEFAULT_N8N_WEBHOOK_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_N8N_WEBHOOK_URL;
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
      return DEFAULT_N8N_WEBHOOK_URL;
    }
    return parsed.toString();
  } catch {
    return DEFAULT_N8N_WEBHOOK_URL;
  }
}

async function readJsonBody(req: ReqLike): Promise<Record<string, unknown> | null> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  if (typeof req.on !== 'function') return null;
  return new Promise((resolve) => {
    const chunks: string[] = [];
    req.on?.('data', (chunk) => {
      chunks.push(String(chunk ?? ''));
    });
    req.on?.('end', () => {
      const text = chunks.join('').trim();
      if (!text) {
        resolve(null);
        return;
      }
      try {
        const parsed = JSON.parse(text);
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null);
      } catch {
        resolve(null);
      }
    });
    req.on?.('error', () => resolve(null));
  });
}

function extractAgentText(payload: unknown): string {
  if (typeof payload === 'string') return payload.trim();
  if (Array.isArray(payload)) {
    return payload.map((item) => extractAgentText(item)).filter(Boolean).join('\n\n');
  }
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    for (const key of ['output', 'text', 'message', 'response', 'reply', 'answer', 'result']) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
      if (value && typeof value === 'object') {
        const nested = extractAgentText(value);
        if (nested) return nested;
      }
    }
    if (record.data) {
      const nested = extractAgentText(record.data);
      if (nested) return nested;
    }
    return JSON.stringify(record, null, 2);
  }
  return '';
}

export default async function handler(req: ReqLike, res: ResLike): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  const body = await readJsonBody(req);
  const rawChatInput = body?.chatInput;
  const rawSessionId = body?.sessionId;

  if (typeof rawChatInput !== 'string' || !rawChatInput.trim()) {
    sendJson(res, 400, { ok: false, error: 'chatInput must be a non-empty string.' });
    return;
  }
  if (rawChatInput.length > 16000) {
    sendJson(res, 400, { ok: false, error: 'chatInput exceeds maximum length of 16,000 characters.' });
    return;
  }

  const sessionId =
    typeof rawSessionId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(rawSessionId.trim())
      ? rawSessionId.trim()
      : 'cellscope-default';

  const webhookUrl = resolveWebhookUrl();
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);

  try {
    const upstream = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain;q=0.9',
      },
      body: JSON.stringify({
        chatInput: rawChatInput.trim(),
        sessionId,
      }),
      signal: controller.signal,
    });

    const elapsedMs = Date.now() - startedAt;
    const rawText = await upstream.text();

    let parsed: unknown = null;
    if (rawText.trim()) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
    }

    if (!upstream.ok) {
      sendJson(res, 502, {
        ok: false,
        upstreamStatus: upstream.status,
        elapsedMs,
        error: `n8n webhook responded with HTTP ${upstream.status}${rawText.trim() ? `: ${rawText.trim().slice(0, 320)}` : ' (empty body)'}.`,
      });
      return;
    }

    const reply = extractAgentText(parsed);
    if (!reply) {
      sendJson(res, 502, {
        ok: false,
        upstreamStatus: upstream.status,
        elapsedMs,
        error: 'n8n webhook returned HTTP 200 with an empty response body.',
      });
      return;
    }

    sendJson(res, 200, {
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
    sendJson(res, isAbort ? 504 : 502, {
      ok: false,
      elapsedMs,
      error: isAbort
        ? 'The n8n webhook timed out after 45 seconds.'
        : 'Could not reach the n8n webhook endpoint.',
    });
  } finally {
    clearTimeout(timer);
  }
}
