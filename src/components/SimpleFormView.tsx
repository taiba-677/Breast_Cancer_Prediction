import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardPaste,
  Loader2,
  Mail,
} from 'lucide-react';
import {
  FEATURE_GROUPS,
  FEATURE_SPECS,
  countFilledFeatures,
} from '../data/wdbc';
import {
  FeatureGroup,
  FeatureKey,
  FeatureValues,
  PredictionRecord,
} from '../types';
import { getPredictedProbability, isValidEmail, parseFeatureInput } from '../utils/webhook';

interface SimpleFormViewProps {
  features: FeatureValues;
  latestPrediction: PredictionRecord | null;
  isPredicting: boolean;
  isEmailing: boolean;
  onUpdateFeature: (key: FeatureKey, value: number | undefined) => void;
  onApplyFeatures: (values: FeatureValues) => void;
  onClearFeatures: () => void;
  onPredict: (overrideFeatures?: FeatureValues) => Promise<void>;
  onEmailRecord: (record: PredictionRecord, email: string) => Promise<boolean>;
}

const STEP_COPY: Record<FeatureGroup, { title: string; subtitle: string }> = {
  mean: {
    title: 'Step 1 of 3 — Enter Mean measurements',
    subtitle: 'Average cell nucleus measurements across the sample.',
  },
  se: {
    title: 'Step 2 of 3 — Enter Standard Error values',
    subtitle: 'Variation (standard error) observed across measured nuclei.',
  },
  worst: {
    title: 'Step 3 of 3 — Enter Worst (largest) values',
    subtitle: 'Average of the three largest values observed in the sample.',
  },
};

export const SimpleFormView: React.FC<SimpleFormViewProps> = ({
  features,
  latestPrediction,
  isPredicting,
  isEmailing,
  onUpdateFeature,
  onApplyFeatures,
  onClearFeatures,
  onPredict,
  onEmailRecord,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [missingHint, setMissingHint] = useState<string | null>(null);

  const activeGroup = FEATURE_GROUPS[stepIndex];
  const filledCount = countFilledFeatures(features);
  const progressPct = Math.round((filledCount / 30) * 100);

  const groupSpecs = (group: FeatureGroup) => FEATURE_SPECS.filter((s) => s.group === group);
  const groupFilled = (group: FeatureGroup) =>
    groupSpecs(group).filter((s) => {
      const v = features[s.key];
      return typeof v === 'number' && Number.isFinite(v);
    }).length;

  const activeSpecs = groupSpecs(activeGroup.id);
  const activeGroupCount = groupFilled(activeGroup.id);

  const handleApplyPaste = (runImmediately: boolean) => {
    const parsed = parseFeatureInput(pasteText);
    if (parsed.mode === 'empty') {
      setPasteError('Paste your 30 values first (name: value lines, comma-separated numbers, or JSON).');
      return;
    }
    if (parsed.count > 0) {
      onApplyFeatures(parsed.values);
    }
    if (parsed.count !== 30 || parsed.error) {
      setPasteError(
        parsed.error || `Found ${parsed.count} of 30 values. Please include all 30 measurements.`
      );
      return;
    }
    setPasteError(null);
    setMissingHint(null);
    setShowPaste(false);
    if (runImmediately) {
      void onPredict(parsed.values);
    }
  };

  const handleSubmit = async () => {
    if (filledCount !== 30) {
      const firstIncomplete = FEATURE_GROUPS.findIndex((g) => groupFilled(g.id) < 10);
      if (firstIncomplete !== -1) {
        setStepIndex(firstIncomplete);
      }
      setMissingHint(`Please enter all 30 values (${30 - filledCount} remaining).`);
      return;
    }
    setMissingHint(null);
    await onPredict();
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!latestPrediction) return;
    if (!isValidEmail(email)) {
      setEmailError('Please enter a valid email address.');
      return;
    }
    setEmailError(null);
    const ok = await onEmailRecord(latestPrediction, email.trim());
    if (ok) {
      setEmail('');
    }
  };

  return (
    <div className="space-y-6 animate-settle">
      {/* Clean Hero Prompt */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#1E40AF] [text-wrap:balance]">
            Enter tumor measurements
          </h1>
          <p className="mt-1 text-sm text-[#4B5563]">
            Complete all 30 Wisconsin Diagnostic Breast Cancer (WDBC) features or paste them at once.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowPaste((prev) => !prev);
              setPasteError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-all whitespace-nowrap cursor-pointer ${
              showPaste
                ? 'bg-[#1649E8]/[0.08] text-[#1649E8] border-[#1649E8]/30 shadow-xs'
                : 'btn-secondary'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            {showPaste ? 'Close Paste Box' : 'Paste All 30'}
          </button>
          {filledCount > 0 && (
            <button
              type="button"
              onClick={() => {
                onClearFeatures();
                setStepIndex(0);
                setMissingHint(null);
              }}
              className="btn-secondary px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      {/* Expandable Paste Drawer */}
      {showPaste && (
        <section className="surface-card p-5 sm:p-6 space-y-3 animate-settle">
          <h2 className="text-sm font-semibold text-[#111827]">
            Paste your 30 values at once
          </h2>

          <textarea
            value={pasteText}
            onChange={(e) => {
              setPasteText(e.target.value);
              if (pasteError) setPasteError(null);
            }}
            rows={5}
            placeholder={'radius_mean: 13.54\ntexture_mean: 14.36\nperimeter_mean: 87.46\n...'}
            className="lab-input px-3.5 py-2.5 text-xs font-mono leading-relaxed"
          />

          {pasteError && (
            <p className="text-xs text-[#C2184B] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {pasteError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleApplyPaste(false)}
              className="btn-secondary px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Fill Form Only
            </button>
            <button
              type="button"
              disabled={isPredicting}
              onClick={() => handleApplyPaste(true)}
              className="btn-primary px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              {isPredicting ? 'Predicting...' : 'Fill & Get Prediction'}
            </button>
          </div>
        </section>
      )}

      {/* Main Split: Guided 3-Step Form + Live Result & Email */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Step-by-step Form */}
        <section className="lg:col-span-8 surface-card overflow-hidden">
          {/* Step Switcher Bar */}
          <div className="grid grid-cols-3 border-b border-[#E5E9F0] bg-[#F7F9FC] divide-x divide-[#E5E9F0]" role="tablist" aria-label="Input steps">
            {FEATURE_GROUPS.map((group, idx) => {
              const count = groupFilled(group.id);
              const done = count === 10;
              const isActive = idx === stepIndex;
              return (
                <button
                  key={group.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setStepIndex(idx);
                    setMissingHint(null);
                  }}
                  className={`relative px-2.5 sm:px-5 py-3.5 text-left transition-colors cursor-pointer ${
                    isActive ? 'bg-white' : 'hover:bg-[#EEF2F7]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs sm:text-sm font-semibold truncate ${
                        isActive ? 'text-[#1649E8]' : 'text-[#087F75]'
                      }`}
                    >
                      {group.id === 'se' ? 'Std Error' : group.label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums shrink-0 ${
                        done ? 'text-[#15966B] font-semibold' : 'text-[#7A8493]'
                      }`}
                    >
                      {done && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      {count}/10
                    </span>
                  </div>
                  {isActive && (
                    <span className="absolute left-0 right-0 bottom-0 h-[2.5px] bg-[#1649E8]" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Step Inputs */}
          <div className="p-5 sm:p-6">
            <div className="mb-5 pb-4 border-b border-[#E5E9F0] flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5">
              <div>
                <h2 className="text-base font-semibold text-[#087F75]">
                  {STEP_COPY[activeGroup.id].title}
                </h2>
                <p className="text-xs font-medium text-[#4B5563] mt-0.5">
                  {STEP_COPY[activeGroup.id].subtitle}
                </p>
              </div>
              <span className="text-xs font-mono text-[#7A8493] tabular-nums shrink-0">
                {activeGroupCount}/10 entered
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4.5">
              {activeSpecs.map((spec) => {
                const val = features[spec.key];
                const hasVal = typeof val === 'number' && Number.isFinite(val);
                return (
                  <div key={spec.key}>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <label
                        htmlFor={`field-${spec.key}`}
                        className="text-sm font-semibold text-[#1E40AF] hover:text-[#1649E8] transition-colors cursor-pointer"
                      >
                        {spec.shortLabel}
                      </label>
                      <span className="text-[11px] font-mono text-[#7A8493] shrink-0">
                        {spec.unit}
                      </span>
                    </div>
                    <input
                      id={`field-${spec.key}`}
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      value={hasVal ? String(val) : ''}
                      placeholder="Enter value"
                      onChange={(e) => {
                        const text = e.target.value;
                        if (text === '') {
                          onUpdateFeature(spec.key, undefined);
                          return;
                        }
                        const num = Number(text);
                        if (Number.isFinite(num) && num >= 0) {
                          onUpdateFeature(spec.key, num);
                          if (missingHint) setMissingHint(null);
                        }
                      }}
                      className={`lab-input px-3.5 py-2.5 text-sm font-mono tabular-nums ${
                        hasVal
                          ? 'bg-white border-[#CBD5E1]'
                          : 'bg-white border-[#E5E9F0]'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            {missingHint && (
              <p className="mt-4 text-xs text-[#C2184B] flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {missingHint}
              </p>
            )}
          </div>

          {/* Step Footer Navigation */}
          <div className="px-4 sm:px-6 py-4 bg-[#F7F9FC] border-t border-[#E5E9F0] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              className="btn-secondary inline-flex items-center justify-center gap-1.5 w-full sm:w-auto px-3.5 py-2.5 sm:py-2 text-xs font-medium cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:ml-auto w-full sm:w-auto">
              {stepIndex < 2 && (
                <button
                  type="button"
                  onClick={() => setStepIndex((prev) => Math.min(2, prev + 1))}
                  className="btn-primary inline-flex items-center justify-center gap-1.5 w-full sm:w-auto px-4 py-2.5 sm:py-2 text-sm font-semibold cursor-pointer"
                >
                  Next: {stepIndex === 0 ? 'Std Error' : 'Worst'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {(stepIndex === 2 || filledCount === 30) && (
                <button
                  type="button"
                  disabled={isPredicting || filledCount !== 30}
                  onClick={() => void handleSubmit()}
                  className="btn-primary inline-flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2.5 sm:py-2 text-sm font-semibold cursor-pointer"
                >
                  {isPredicting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Predicting...
                    </>
                  ) : (
                    'Get Prediction'
                  )}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right: Completion Progress, Result & Email */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
          {/* Progress & Result Card */}
          <section className="surface-card p-5 sm:p-6">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#087F75]">
                {latestPrediction ? 'Prediction Result' : 'Your Progress'}
              </h2>
              <span className="text-xs font-mono font-semibold text-[#1649E8] tabular-nums">
                {filledCount}/30
              </span>
            </div>

            <div className="mt-3 w-full h-1.5 bg-[#E5E9F0] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  filledCount === 30 ? 'bg-[#15966B]' : 'bg-[#1649E8]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {isPredicting ? (
              <div className="py-10 flex flex-col items-center justify-center text-center">
                <Loader2 className="w-6 h-6 text-[#1649E8] animate-spin" />
                <p className="mt-3 text-sm font-medium text-[#111827]">
                  Analyzing your 30 values...
                </p>
              </div>
            ) : latestPrediction ? (
              <div className="mt-5 space-y-4">
                <div
                  className={`p-4 rounded-xl border ${
                    latestPrediction.prediction === 'Malignant'
                      ? 'bg-[#C2184B]/[0.05] border-[#C2184B]/20'
                      : latestPrediction.prediction === 'Benign'
                      ? 'bg-[#15966B]/[0.06] border-[#15966B]/20'
                      : 'bg-[#F7F9FC] border-[#E5E9F0]'
                  }`}
                >
                  <p className="text-xs font-medium text-[#7A8493]">Prediction</p>
                  <p
                    className={`mt-1 text-3xl sm:text-[34px] font-bold tracking-[-0.025em] leading-tight ${
                      latestPrediction.prediction === 'Malignant'
                        ? 'text-[#C2184B]'
                        : latestPrediction.prediction === 'Benign'
                        ? 'text-[#15966B]'
                        : 'text-[#111827]'
                    }`}
                  >
                    {latestPrediction.prediction}
                  </p>

                  {(() => {
                    const prob = getPredictedProbability(latestPrediction);
                    if (prob === null) return null;
                    return (
                      <div className="mt-4 pt-3.5 border-t border-black/5">
                        <div className="flex items-baseline justify-between text-xs mb-2">
                          <span className="text-[#4B5563]">Probability</span>
                          <span className="font-mono font-semibold text-[#111827] tabular-nums">
                            {prob.toFixed(2)}%
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-white/90 rounded-full overflow-hidden border border-black/5">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              latestPrediction.prediction === 'Malignant'
                                ? 'bg-[#C2184B]'
                                : 'bg-[#15966B]'
                            }`}
                            style={{
                              width: `${Math.max(2, Math.min(100, prob))}%`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <p className="text-[11px] font-mono text-[#7A8493] tabular-nums">
                  {new Date(latestPrediction.timestamp).toLocaleString('en-US', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                    hour12: true,
                  })}
                </p>
              </div>
            ) : null}
          </section>

          {/* Email Card */}
          <section className="surface-card p-5 sm:p-6">
            <h2 className="text-sm font-semibold text-[#111827] flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#1649E8]" />
              Email Result
            </h2>
            <p className="mt-1 text-xs text-[#7A8493]">
              {latestPrediction
                ? 'Send this prediction to an email address.'
                : 'Run a prediction first to email the result.'}
            </p>

            <form onSubmit={handleSendEmail} className="mt-4 space-y-3">
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError(null);
                }}
                disabled={!latestPrediction || isEmailing}
                placeholder="name@example.com"
                aria-label="Recipient email address"
                className="lab-input px-3.5 py-2.5 text-sm"
              />
              {emailError && <p className="text-xs text-[#C2184B]">{emailError}</p>}
              <button
                type="submit"
                disabled={!latestPrediction || isEmailing}
                className="btn-dark w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium cursor-pointer"
              >
                {isEmailing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Sending...
                  </>
                ) : (
                  'Send Email'
                )}
              </button>
              {latestPrediction?.emailedTo && (
                <p className="text-xs text-[#15966B] font-medium">
                  Email sent successfully to {latestPrediction.emailedTo}.
                </p>
              )}
            </form>
          </section>
        </aside>
      </div>
    </div>
  );
};
