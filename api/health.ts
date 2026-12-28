interface ResLike {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (chunk?: string) => void;
}

const DEFAULT_N8N_WEBHOOK_URL =
  'https://ghkd.app.n8n.cloud/webhook/6c7a1ba2-5ad5-4e92-8a70-651e00f804b1';
const DEFAULT_PREDICT_API_URL =
  'https://indices-deposit-induction-solution.trycloudflare.com/predict';

export default function handler(_req: unknown, res: ResLike): void {
  const webhookUrl = (process.env.N8N_WEBHOOK_URL ?? '').trim() || DEFAULT_N8N_WEBHOOK_URL;
  const predictUrl = (process.env.PREDICT_API_URL ?? '').trim() || DEFAULT_PREDICT_API_URL;
  let webhookHost = 'invalid';
  let predictHost = 'invalid';
  try {
    webhookHost = new URL(webhookUrl).hostname;
  } catch {
    webhookHost = 'invalid';
  }
  try {
    predictHost = new URL(predictUrl).hostname;
  } catch {
    predictHost = 'invalid';
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(
    JSON.stringify({
      ok: true,
      webhookConfigured: Boolean(webhookUrl),
      webhookHost,
      predictConfigured: Boolean(predictUrl),
      predictHost,
    })
  );
}
