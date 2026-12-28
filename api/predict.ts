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

function sendJson(res: ResLike, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.end(JSON.stringify(payload));
}

function resolvePredictUrl(): string {
  const raw = (process.env.PREDICT_API_URL ?? '').trim() || DEFAULT_PREDICT_API_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_PREDICT_API_URL;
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
      return DEFAULT_PREDICT_API_URL;
    }
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/predict';
    }
    return parsed.toString();
  } catch {
    return DEFAULT_PREDICT_API_URL;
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
  const candidates = [
    obj.prediction,
    obj.predicted_class,
    obj.class,
    obj.label,
    obj.diagnosis,
    obj.result,
  ];
  for (const val of candidates) {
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

export default async function handler(req: ReqLike, res: ResLike): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  const body = await readJsonBody(req);
  const validation = validateFeaturesObject(body?.features);
  if (!validation.ok) {
    sendJson(res, 400, { ok: false, error: validation.error });
    return;
  }

  const predictUrl = resolvePredictUrl();
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);

  try {
    const upstream = await fetch(predictUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain;q=0.9',
      },
      body: JSON.stringify({ features: validation.features }),
      signal: controller.signal,
    });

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
      sendJson(res, 502, {
        ok: false,
        upstreamStatus: upstream.status,
        elapsedMs,
        error: `Classifier endpoint responded with HTTP ${upstream.status}${rawText.trim() ? `: ${rawText.trim().slice(0, 300)}` : ''}.`,
        diagnosticHint:
          'Verify that your PREDICT_API_URL tunnel is running and up to date in Vercel Environment Variables.',
      });
      return;
    }

    const summary = parsePredictionPayload(parsed);
    sendJson(res, 200, {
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
    sendJson(res, isAbort ? 504 : 502, {
      ok: false,
      elapsedMs,
      error: isAbort
        ? 'Prediction endpoint timed out after 45 seconds.'
        : 'Could not reach the prediction endpoint.',
      diagnosticHint:
        'Verify that the prediction tunnel is running and PREDICT_API_URL is set correctly in Vercel.',
    });
  } finally {
    clearTimeout(timer);
  }
}
