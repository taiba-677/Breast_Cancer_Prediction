/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Activity, AlertCircle, CheckCircle2, X } from 'lucide-react';
import { countFilledFeatures } from './data/wdbc';
import {
  AppView,
  FeatureKey,
  FeatureValues,
  PredictionRecord,
} from './types';
import {
  createSessionId,
  formatFeaturesPrompt,
  sendChatWebhook,
  sendDirectPredict,
} from './utils/webhook';
import { SimpleFormView } from './components/SimpleFormView';
import { SimpleDashboardView } from './components/SimpleDashboardView';
import { SimpleHistoryView } from './components/SimpleHistoryView';

const STORAGE_KEYS = {
  sessionId: 'cellscope_session_id_v1',
  predictions: 'cellscope_predictions_v1',
};

function formatPredictionId(num: number): string {
  return `ID${String(num).padStart(3, '0')}`;
}

function getNextPredictionId(records: PredictionRecord[]): string {
  let maxNum = 0;
  for (const rec of records) {
    const match = /^ID(\d+)$/i.exec(rec.id);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return formatPredictionId(Math.max(maxNum, records.length) + 1);
}

function normalizePredictionIds(records: PredictionRecord[]): PredictionRecord[] {
  const needsMigration = records.some((r) => !/^ID\d+$/i.test(r.id));
  if (!needsMigration) return records;

  // Assign ID001 to the oldest record and increment forward chronologically
  const withIndex = records.map((rec, idx) => ({ rec, idx }));
  const sortedAsc = [...withIndex].sort(
    (a, b) => new Date(a.rec.timestamp).getTime() - new Date(b.rec.timestamp).getTime()
  );

  const idByIndex = new Map<number, string>();
  sortedAsc.forEach((entry, order) => {
    idByIndex.set(entry.idx, formatPredictionId(order + 1));
  });

  return records.map((rec, idx) => ({
    ...rec,
    id: idByIndex.get(idx) ?? formatPredictionId(idx + 1),
  }));
}

function loadPredictions(): PredictionRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.predictions);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizePredictionIds(parsed as PredictionRecord[]) : [];
  } catch {
    return [];
  }
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'form', label: 'Form' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'history', label: 'History' },
];

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('form');
  const [features, setFeatures] = useState<FeatureValues>({});
  const [sessionId] = useState<string>(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEYS.sessionId);
      if (stored && stored.trim()) return stored;
    } catch {
      // Ignore storage errors
    }
    return createSessionId();
  });
  const [predictions, setPredictions] = useState<PredictionRecord[]>(loadPredictions);
  const [isPredicting, setIsPredicting] = useState(false);
  const [isEmailing, setIsEmailing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    try {
      for (let i = window.localStorage.length - 1; i >= 0; i--) {
        const key = window.localStorage.key(i);
        if (key && key.toLowerCase().includes('webhook')) {
          window.localStorage.removeItem(key);
        }
      }
      window.localStorage.setItem(STORAGE_KEYS.sessionId, sessionId);
    } catch {
      // Ignore storage errors
    }
  }, [sessionId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.predictions, JSON.stringify(predictions.slice(0, 100)));
    } catch {
      // Ignore storage quota errors
    }
  }, [predictions]);

  const handleUpdateFeature = (key: FeatureKey, value: number | undefined) => {
    setFeatures((prev) => {
      const next = { ...prev };
      if (value === undefined) {
        delete next[key];
      } else {
        next[key] = value;
      }
      return next;
    });
  };

  const handleApplyFeatures = (values: FeatureValues) => {
    setFeatures((prev) => ({ ...prev, ...values }));
  };

  const handleClearFeatures = () => {
    setFeatures({});
  };

  const handlePredict = async (overrideFeatures?: FeatureValues) => {
    const target = overrideFeatures ?? features;
    const count = countFilledFeatures(target);
    if (count !== 30) {
      setNotice({
        type: 'error',
        text: `Please enter all 30 feature values (${count} / 30 filled).`,
      });
      setActiveView('form');
      return;
    }

    setIsPredicting(true);
    setNotice(null);

    try {
      let res;
      let source: PredictionRecord['source'] = 'classifier';
      try {
        res = await sendDirectPredict(target);
      } catch {
        res = await sendChatWebhook(formatFeaturesPrompt(target), sessionId);
        source = 'chat';
      }
      const record: PredictionRecord = {
        id: getNextPredictionId(predictions),
        timestamp: new Date().toISOString(),
        sessionId,
        prediction: res.prediction,
        probability: res.probability,
        malignantProbability: res.malignantProbability,
        rawResponse: res.text,
        features: { ...target },
        source,
      };
      setPredictions((prev) => [record, ...prev]);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Prediction failed.',
      });
    } finally {
      setIsPredicting(false);
    }
  };

  const handleEmailRecord = async (
    record: PredictionRecord,
    email: string
  ): Promise<boolean> => {
    setIsEmailing(true);
    setNotice(null);

    const probLine =
      record.malignantProbability !== null
        ? `Malignant probability: ${record.malignantProbability.toFixed(2)}%`
        : '';

    const prompt = [
      `Please use the send_result_email tool to email this prediction result to ${email}.`,
      `Prediction: ${record.prediction}`,
      probLine,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await sendChatWebhook(prompt, sessionId);
      setPredictions((prev) =>
        prev.map((item) => (item.id === record.id ? { ...item, emailedTo: email } : item))
      );
      setNotice({
        type: 'ok',
        text: `Email sent successfully to ${email}.`,
      });
      return true;
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to send email.',
      });
      return false;
    } finally {
      setIsEmailing(false);
    }
  };

  const handleDeleteRecord = (id: string) => {
    setPredictions((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearHistory = () => {
    setPredictions([]);
    setNotice({ type: 'ok', text: 'History cleared.' });
  };

  return (
    <div className="min-h-screen flex flex-col text-[#111827]">
      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-[#E5E9F0] shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-8">
          <a
            href="#form"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('form');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group cursor-pointer"
          >
            <span className="w-8 h-8 rounded-lg bg-[#1649E8] flex items-center justify-center text-white shadow-xs group-hover:bg-[#1239B8] transition-colors">
              <Activity className="w-4 h-4 stroke-[2.25]" />
            </span>
            <span className="hidden min-[480px]:block text-base sm:text-lg font-bold tracking-[-0.03em] text-[#111827] group-hover:text-[#1649E8] transition-colors">
              CellScope
            </span>
          </a>

          <nav
            className="flex items-center gap-0.5 sm:gap-1 p-1 bg-[#F1F5F9] border border-[#E5E9F0] rounded-lg"
            aria-label="Main navigation"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`px-2.5 sm:px-4 py-1.5 text-[13px] sm:text-sm rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1649E8]/30 ${
                    active
                      ? 'bg-white text-[#1649E8] font-semibold shadow-[0_1px_2px_rgba(17,24,39,0.06)]'
                      : 'text-[#334155] font-medium hover:text-[#111827]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            disabled={isPredicting}
            onClick={() => {
              if (activeView === 'form' && countFilledFeatures(features) === 30) {
                void handlePredict();
              } else {
                setActiveView('form');
              }
            }}
            className="btn-primary px-3 sm:px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPredicting ? 'Predicting...' : 'Predict'}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full min-w-0 mx-auto px-3 sm:px-6 py-5 sm:py-10 space-y-5 sm:space-y-6">
        {notice && (
          <div
            role="status"
            className={`animate-settle flex items-start justify-between gap-3 px-4 py-3.5 rounded-xl border text-sm min-w-0 shadow-[0_1px_2px_rgba(17,24,39,0.03)] ${
              notice.type === 'error'
                ? 'bg-[#C2184B]/[0.05] border-[#C2184B]/25 text-[#881337]'
                : 'bg-[#15966B]/[0.06] border-[#15966B]/25 text-[#065F46]'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {notice.type === 'error' ? (
                <AlertCircle className="w-4 h-4 mt-0.5 text-[#C2184B] shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 mt-0.5 text-[#15966B] shrink-0" />
              )}
              <p className="text-xs sm:text-sm font-medium leading-relaxed">{notice.text}</p>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss message"
              className="p-1 rounded-md opacity-70 hover:opacity-100 hover:bg-black/5 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeView === 'form' && (
          <SimpleFormView
            features={features}
            latestPrediction={predictions[0] ?? null}
            isPredicting={isPredicting}
            isEmailing={isEmailing}
            onUpdateFeature={handleUpdateFeature}
            onApplyFeatures={handleApplyFeatures}
            onClearFeatures={handleClearFeatures}
            onPredict={handlePredict}
            onEmailRecord={handleEmailRecord}
          />
        )}

        {activeView === 'dashboard' && (
          <SimpleDashboardView
            features={features}
            predictions={predictions}
            isEmailing={isEmailing}
            onEmailRecord={handleEmailRecord}
            onNavigate={setActiveView}
          />
        )}

        {activeView === 'history' && (
          <SimpleHistoryView
            predictions={predictions}
            isEmailing={isEmailing}
            onEmailRecord={handleEmailRecord}
            onDeleteRecord={handleDeleteRecord}
            onClearHistory={handleClearHistory}
            onNavigate={setActiveView}
          />
        )}
      </main>
    </div>
  );
}
