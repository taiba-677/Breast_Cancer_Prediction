import { FEATURE_KEYS, FEATURE_SPECS } from '../data/wdbc';
import { FeatureKey, FeatureValues, PredictionLabel, PredictionRecord } from '../types';

export interface WebhookResponse {
  text: string;
  prediction: PredictionLabel;
  probability: number | null;
  malignantProbability: number | null;
  rawPayload: unknown;
  elapsedMs?: number;
}

export interface ApiRequestError extends Error {
  diagnosticHint?: string;
  upstreamStatus?: number;
}

export interface ProbeResult {
  checkedAt: string;
  webhook: {
    label: string;
    host: string;
    reachable: boolean;
    httpStatus: number | null;
    elapsedMs: number;
    detail?: string;
  };
  classifier: {
    label: string;
    host: string;
    reachable: boolean;
    httpStatus: number | null;
    elapsedMs: number;
    detail?: string;
  };
}

export function createSessionId(): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `cellscope-${Date.now().toString(36)}-${randomPart}`;
}

/**
 * Formats all 30 named features into a clear prompt for the n8n AI Agent MCP client.
 */
export function formatFeaturesPrompt(features: FeatureValues): string {
  const lines = FEATURE_KEYS.map((key) => `${key}: ${features[key]}`);
  return [
    'Please run the predict tool with these exact 30 breast tumor feature values and report the predicted class and probability:',
    ...lines,
  ].join('\n');
}

/**
 * Parses a pasted string containing either:
 * - JSON object of feature names -> numbers (optionally nested inside { features: {...} })
 * - key: value lines
 * - 30 raw numbers (comma, tab, whitespace, or newline separated) in WDBC order (10 mean, 10 se, 10 worst)
 */
export function parseFeatureInput(raw: string): {
  values: FeatureValues;
  count: number;
  mode: 'json' | 'keyvalue' | 'ordered' | 'empty';
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { values: {}, count: 0, mode: 'empty' };
  }

  // 1. Try JSON object
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const source =
        parsed && typeof parsed === 'object' && 'features' in parsed && parsed.features && typeof parsed.features === 'object'
          ? parsed.features
          : parsed;
      const values: FeatureValues = {};
      for (const key of FEATURE_KEYS) {
        const candidate = source[key] ?? source[key.replace(' ', '_')];
        if (typeof candidate === 'number' && Number.isFinite(candidate)) {
          values[key] = candidate;
        } else if (typeof candidate === 'string' && candidate.trim() !== '' && !Number.isNaN(Number(candidate))) {
          values[key] = Number(candidate);
        }
      }
      const count = Object.keys(values).length;
      if (count > 0) {
        return { values, count, mode: 'json' };
      }
    } catch {
      return { values: {}, count: 0, mode: 'json', error: 'Invalid JSON syntax. Check commas and quotes.' };
    }
  }

  // 2. Try key: value / key=value pairs (newline, semicolon, or comma separated)
  if (/[a-zA-Z_]+\s*["']?\s*[:=]/.test(trimmed)) {
    const values: FeatureValues = {};
    const segments = trimmed.split(/[\n;,]+/);
    for (const segment of segments) {
      const cleaned = segment.trim().replace(/^(?:[-*•]\s*|\d+[.)]\s*)/, '');
      const match = cleaned.match(
        /^["']?([a-zA-Z_\s]+)["']?\s*[:=]\s*["']?(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)["']?\s*$/i
      );
      if (!match) continue;
      const rawKey = match[1].trim().toLowerCase().replace(/\s+/g, ' ');
      const num = Number(match[2]);
      if (!Number.isFinite(num)) continue;
      const matchedKey = FEATURE_KEYS.find(
        (k) => k.toLowerCase() === rawKey || k.toLowerCase().replace(' ', '_') === rawKey
      );
      if (matchedKey) {
        values[matchedKey] = num;
      }
    }
    const count = Object.keys(values).length;
    if (count > 0) {
      return { values, count, mode: 'keyvalue' };
    }
  }

  // 3. Try raw ordered list of numbers (comma / space / tab / newline separated)
  const tokens = trimmed
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const numbers = tokens.map((t) => Number(t)).filter((n) => Number.isFinite(n));

  if (numbers.length === 0) {
    return {
      values: {},
      count: 0,
      mode: 'ordered',
      error: 'No valid numeric values detected.',
    };
  }

  const values: FeatureValues = {};
  const limit = Math.min(numbers.length, FEATURE_KEYS.length);
  for (let i = 0; i < limit; i++) {
    values[FEATURE_KEYS[i]] = numbers[i];
  }
  return {
    values,
    count: limit,
    mode: 'ordered',
    error:
      numbers.length !== 30
        ? `Parsed ${numbers.length} of 30 expected numbers. Order must be 10 mean, 10 SE, then 10 worst.`
        : undefined,
  };
}

/**
 * Extracts text reply from typical n8n webhook response shapes.
 */
function extractReplyText(payload: unknown): string {
  if (typeof payload === 'string') return payload;
  if (Array.isArray(payload) && payload.length > 0) {
    return extractReplyText(payload[0]);
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const candidateKeys = ['output', 'text', 'response', 'message', 'reply', 'answer', 'result'];
    for (const key of candidateKeys) {
      const value = obj[key];
      if (typeof value === 'string' && value.trim()) return value;
    }
    return JSON.stringify(payload, null, 2);
  }
  return String(payload ?? '');
}

/**
 * Conservatively extracts predicted class (Benign / Malignant) and reported probability
 * from the agent's text response without guessing or fabricating values.
 */
export function parsePredictionFromText(text: string): {
  prediction: PredictionLabel;
  probability: number | null;
  malignantProbability: number | null;
} {
  let prediction: PredictionLabel = 'Unknown';

  const explicitPatterns = [
    /(?:prediction|predicted(?:\s+class)?|classification|classified\s+as|result(?:\s+is)?|label)\s*[:\-–]?\s*(?:is|as)?\s*\*?\*?(malignant|benign)\*?\*?/i,
    /predicts?\s+(?:the\s+)?(?:tumor|sample|mass|case)?\s*(?:to\s+be|as|is)?\s*\*?\*?(malignant|benign)\*?\*?/i,
    /\*\*?(malignant|benign)\*\*?\s*(?:\(|—|-|with\s+(?:a\s+)?(?:malignant|benign|\d))/i,
    /(?:tumor|sample|mass|case)\s+(?:is|to\s+be|appears\s+to\s+be|is\s+likely)\s+\*?\*?(malignant|benign)\*?\*?/i,
  ];

  for (const regex of explicitPatterns) {
    const m = text.match(regex);
    if (m && m[1]) {
      prediction = m[1].toLowerCase() === 'malignant' ? 'Malignant' : 'Benign';
      break;
    }
  }

  if (prediction === 'Unknown') {
    const strippedProbLabel = text.replace(/\b(?:malignant|benign)\s+(?:probability|confidence|score|likelihood)\b/gi, '');
    const hasMalignant = /\bmalignant\b/i.test(strippedProbLabel);
    const hasBenign = /\bbenign\b/i.test(strippedProbLabel);
    if (hasMalignant && !hasBenign) prediction = 'Malignant';
    else if (hasBenign && !hasMalignant) prediction = 'Benign';
  }

  let probability: number | null = null;
  let malignantProbability: number | null = null;

  const normalizePct = (val: number) => (val >= 0 && val <= 100 ? Number(val.toFixed(2)) : null);
  const normalizeDecimal = (val: number) =>
    val >= 0 && val <= 1 ? Number((val * 100).toFixed(2)) : null;

  // Check explicit malignant probability first (percentage or 0..1 decimal)
  const malPctMatch = text.match(/malignant\s+(?:probability|confidence|score|likelihood)?[^.\n]{0,25}?(\d{1,3}(?:\.\d+)?)\s*%/i);
  const malDecMatch = text.match(/malignant\s+(?:probability|confidence|score|likelihood)[^.\n]{0,20}?(?<![.\d])(0?\.\d+|1(?:\.0+)?|0)(?![\d%])/i);

  // Check explicit benign probability (percentage or 0..1 decimal)
  const benPctMatch = text.match(/benign\s+(?:probability|confidence|score|likelihood)?[^.\n]{0,25}?(\d{1,3}(?:\.\d+)?)\s*%/i);
  const benDecMatch = text.match(/benign\s+(?:probability|confidence|score|likelihood)[^.\n]{0,20}?(?<![.\d])(0?\.\d+|1(?:\.0+)?|0)(?![\d%])/i);

  // Generic probability fallbacks
  const probPctMatch = text.match(/(?:probability|confidence|score|likelihood)[^.\n]{0,30}?(\d{1,3}(?:\.\d+)?)\s*%/i);
  const probDecimalMatch = text.match(/(?:probability|confidence|p\s*=)[^.\n]{0,20}?(?<![.\d])(0?\.\d+|1(?:\.0+)?)(?![\d%])/i);

  if (malPctMatch) {
    malignantProbability = normalizePct(Number(malPctMatch[1]));
  } else if (malDecMatch) {
    malignantProbability = normalizeDecimal(Number(malDecMatch[1]));
  } else if (benPctMatch) {
    const benPct = normalizePct(Number(benPctMatch[1]));
    if (benPct !== null) {
      malignantProbability = Number((100 - benPct).toFixed(2));
    }
  } else if (benDecMatch) {
    const benPct = normalizeDecimal(Number(benDecMatch[1]));
    if (benPct !== null) {
      malignantProbability = Number((100 - benPct).toFixed(2));
    }
  }

  if (malignantProbability !== null) {
    probability =
      prediction === 'Malignant'
        ? malignantProbability
        : prediction === 'Benign'
        ? Number((100 - malignantProbability).toFixed(2))
        : null;
  } else if (probPctMatch) {
    probability = normalizePct(Number(probPctMatch[1]));
  } else if (probDecimalMatch) {
    probability = normalizeDecimal(Number(probDecimalMatch[1]));
  }

  if (malignantProbability === null && probability !== null) {
    malignantProbability =
      prediction === 'Malignant'
        ? probability
        : prediction === 'Benign'
        ? Number((100 - probability).toFixed(2))
        : null;
  }

  return { prediction, probability, malignantProbability };
}

function makeApiError(message: string, diagnosticHint?: string, upstreamStatus?: number): ApiRequestError {
  const err = new Error(message) as ApiRequestError;
  if (diagnosticHint) err.diagnosticHint = diagnosticHint;
  if (typeof upstreamStatus === 'number') err.upstreamStatus = upstreamStatus;
  return err;
}

export async function sendChatWebhook(
  chatInput: string,
  sessionId: string,
  timeoutMs = 50000
): Promise<WebhookResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        chatInput,
        sessionId,
      }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok || data.ok === false) {
      throw makeApiError(
        typeof data.error === 'string' ? data.error : `Server returned HTTP ${res.status}.`,
        typeof data.diagnosticHint === 'string' ? data.diagnosticHint : undefined,
        typeof data.upstreamStatus === 'number' ? data.upstreamStatus : res.status
      );
    }

    const text =
      typeof data.output === 'string' && data.output.trim()
        ? data.output.trim()
        : typeof data.reply === 'string' && data.reply.trim()
        ? data.reply.trim()
        : extractReplyText(data.raw).trim() || 'Empty response received from webhook.';
    const parsed = parsePredictionFromText(text);

    return {
      text,
      prediction: parsed.prediction,
      probability: parsed.probability,
      malignantProbability: parsed.malignantProbability,
      rawPayload: data.raw ?? data,
      elapsedMs: typeof data.elapsedMs === 'number' ? data.elapsedMs : undefined,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw makeApiError(
        'Request timed out after 50 seconds. Check that the n8n workflow and classifier tunnel are running.'
      );
    }
    throw err instanceof Error ? err : makeApiError('Failed to reach the server proxy.');
  } finally {
    window.clearTimeout(timer);
  }
}

export async function sendDirectPredict(
  features: FeatureValues,
  timeoutMs = 50000
): Promise<WebhookResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch('/api/predict', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ features }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok || data.ok === false) {
      throw makeApiError(
        typeof data.error === 'string' ? data.error : `Classifier proxy returned HTTP ${res.status}.`,
        typeof data.diagnosticHint === 'string' ? data.diagnosticHint : undefined,
        typeof data.upstreamStatus === 'number' ? data.upstreamStatus : res.status
      );
    }

    const rawPrediction = data.raw ?? data.prediction;
    const rawText = JSON.stringify(rawPrediction, null, 2);
    const serverClass =
      data.predictedClass === 'Benign' || data.predictedClass === 'Malignant'
        ? data.predictedClass
        : data.prediction === 'Benign' || data.prediction === 'Malignant'
        ? data.prediction
        : 'Unknown';
    const parsed = serverClass !== 'Unknown' ? null : parsePredictionFromText(rawText);

    const prediction: PredictionLabel =
      serverClass !== 'Unknown' ? serverClass : (parsed?.prediction ?? 'Unknown');

    let malignantProbability: number | null = null;
    if (typeof data.malignant_probability === 'number' && Number.isFinite(data.malignant_probability)) {
      const pct =
        data.malignant_probability <= 1
          ? data.malignant_probability * 100
          : data.malignant_probability;
      malignantProbability = Number(pct.toFixed(2));
    } else if (data.probabilities && typeof data.probabilities === 'object') {
      const probs = data.probabilities as Record<string, unknown>;
      for (const [key, val] of Object.entries(probs)) {
        if (key.toLowerCase().includes('malignant') && typeof val === 'number' && Number.isFinite(val)) {
          malignantProbability = Number((val <= 1 ? val * 100 : val).toFixed(2));
          break;
        }
      }
    }

    let probability: number | null = null;
    if (typeof data.probability === 'number' && Number.isFinite(data.probability)) {
      probability = Number((data.probability <= 1 ? data.probability * 100 : data.probability).toFixed(2));
    } else if (malignantProbability !== null) {
      probability =
        prediction === 'Malignant'
          ? malignantProbability
          : prediction === 'Benign'
          ? Number((100 - malignantProbability).toFixed(2))
          : null;
    } else if (parsed?.probability !== null && parsed?.probability !== undefined) {
      probability = parsed.probability;
    }

    if (malignantProbability === null && probability !== null) {
      malignantProbability =
        prediction === 'Malignant'
          ? probability
          : prediction === 'Benign'
          ? Number((100 - probability).toFixed(2))
          : null;
    }

    const summaryLines = [
      `Prediction: ${prediction === 'Unknown' ? 'Unparsed label' : prediction}`,
      malignantProbability !== null
        ? `Malignant probability: ${malignantProbability.toFixed(2)}%`
        : null,
    ].filter((line): line is string => line !== null);

    return {
      text: summaryLines.join('\n'),
      prediction,
      probability,
      malignantProbability,
      rawPayload: rawPrediction,
      elapsedMs: typeof data.elapsedMs === 'number' ? data.elapsedMs : undefined,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw makeApiError('Direct classifier timed out after 50 seconds.');
    }
    throw err instanceof Error ? err : makeApiError('Failed to reach the direct classifier proxy.');
  } finally {
    window.clearTimeout(timer);
  }
}

export async function probeEndpoints(): Promise<ProbeResult> {
  const res = await fetch('/api/probe', { method: 'POST' });
  const data = (await res.json()) as ProbeResult & { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Probe failed with HTTP ${res.status}`);
  }
  return data;
}

export function exportPredictionsCsv(records: PredictionRecord[]): void {
  const headers = [
    'id',
    'timestamp',
    'sessionId',
    'source',
    'prediction',
    'probability_pct',
    'malignant_probability_pct',
    'emailed_to',
    ...FEATURE_KEYS,
  ];

  const escapeCsv = (val: string | number | null | undefined) => {
    const raw = val === null || val === undefined ? '' : String(val);
    const neutralized =
      typeof val !== 'number' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[",\n\r]/.test(neutralized) ? `"${neutralized.replace(/"/g, '""')}"` : neutralized;
  };

  const rows = records.map((r) => [
    r.id,
    r.timestamp,
    r.sessionId,
    r.source,
    r.prediction,
    r.probability ?? '',
    r.malignantProbability ?? '',
    r.emailedTo ?? '',
    ...FEATURE_KEYS.map((k: FeatureKey) => r.features[k] ?? ''),
  ]);

  const csv = [headers.map(escapeCsv).join(','), ...rows.map((row) => row.map(escapeCsv).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cellscope-predictions-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Returns the probability (0–100) for the record's predicted class
 * (e.g. Benign probability when Benign, Malignant probability when Malignant).
 */
export function getPredictedProbability(record: PredictionRecord): number | null {
  if (typeof record.probability === 'number' && Number.isFinite(record.probability)) {
    return record.probability;
  }
  if (
    typeof record.malignantProbability === 'number' &&
    Number.isFinite(record.malignantProbability)
  ) {
    if (record.prediction === 'Benign') {
      return Number((100 - record.malignantProbability).toFixed(2));
    }
    return record.malignantProbability;
  }
  return null;
}

export function getSpecsByGroup(group: 'mean' | 'se' | 'worst') {
  return FEATURE_SPECS.filter((s) => s.group === group);
}
