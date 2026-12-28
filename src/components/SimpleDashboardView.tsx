import React, { useState } from 'react';
import { Loader2, Mail } from 'lucide-react';
import { AppView, FeatureValues, PredictionRecord } from '../types';
import { getPredictedProbability, isValidEmail } from '../utils/webhook';
import {
  FeatureComparisonBarChart,
  OutcomeDistributionChart,
} from './FeatureCharts';

interface SimpleDashboardViewProps {
  features: FeatureValues;
  predictions: PredictionRecord[];
  isEmailing: boolean;
  onEmailRecord: (record: PredictionRecord, email: string) => Promise<boolean>;
  onNavigate: (view: AppView) => void;
}

export const SimpleDashboardView: React.FC<SimpleDashboardViewProps> = ({
  features,
  predictions,
  isEmailing,
  onEmailRecord,
  onNavigate,
}) => {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);

  const latest = predictions[0] ?? null;
  const benignCount = predictions.filter((p) => p.prediction === 'Benign').length;
  const malignantCount = predictions.filter((p) => p.prediction === 'Malignant').length;

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!latest) return;
    if (!isValidEmail(email)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailError(null);
    const ok = await onEmailRecord(latest, email.trim());
    if (ok) {
      setEmail('');
    }
  };

  return (
    <div className="space-y-6 animate-settle">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#1E40AF]">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-[#4B5563]">
            Overview of saved predictions and active sample feature comparisons.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('form')}
          className="btn-primary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          New Prediction
        </button>
      </div>

      {/* 4 Summary Stats */}
      <section className="surface-card overflow-hidden grid grid-cols-2 lg:grid-cols-4">
        <div className="p-4 sm:p-5 min-w-0 border-b border-[#E5E9F0] lg:border-b-0">
          <p className="text-xs text-[#7A8493]">Total Predictions</p>
          <p className="mt-2 text-2xl font-mono font-semibold text-[#111827] tabular-nums">
            {predictions.length}
          </p>
        </div>
        <div className="p-4 sm:p-5 min-w-0 border-b border-[#E5E9F0] lg:border-b-0 lg:border-l border-[#E5E9F0]">
          <p className="text-xs text-[#7A8493]">Benign</p>
          <p className="mt-2 text-2xl font-mono font-semibold text-[#15966B] tabular-nums">
            {benignCount}
          </p>
        </div>
        <div className="p-4 sm:p-5 min-w-0 lg:border-l border-[#E5E9F0]">
          <p className="text-xs text-[#7A8493]">Malignant</p>
          <p className="mt-2 text-2xl font-mono font-semibold text-[#C2184B] tabular-nums">
            {malignantCount}
          </p>
        </div>
        <div className="p-4 sm:p-5 min-w-0 lg:border-l border-[#E5E9F0]">
          <p className="text-xs text-[#7A8493]">Latest Result</p>
          <p
            className={`mt-2 text-2xl font-bold tracking-tight ${
              !latest
                ? 'text-[#9AA5B5]'
                : latest.prediction === 'Malignant'
                ? 'text-[#C2184B]'
                : 'text-[#15966B]'
            }`}
          >
            {latest ? latest.prediction : 'None'}
          </p>
          {latest &&
            (() => {
              const prob = getPredictedProbability(latest);
              return prob !== null ? (
                <p className="mt-0.5 text-xs font-mono text-[#7A8493] tabular-nums">
                  Probability: {prob.toFixed(2)}%
                </p>
              ) : null;
            })()}
        </div>
      </section>

      {/* Outcomes & Active Mean Features Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-4 surface-card p-5 sm:p-6 flex flex-col">
          <h2 className="text-base font-semibold text-[#1E40AF]">Outcomes</h2>
          <p className="text-xs text-[#7A8493] mt-0.5 mb-5">
            Benign vs. Malignant predictions saved in this browser.
          </p>
          {predictions.length > 0 ? (
            <div className="flex-1 flex items-center">
              <OutcomeDistributionChart predictions={predictions} height={240} />
            </div>
          ) : (
            <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center text-center border border-dashed border-[#E5E9F0] rounded-lg bg-[#F7F9FC]">
              <p className="text-sm text-[#4B5563]">No predictions yet</p>
              <button
                type="button"
                onClick={() => onNavigate('form')}
                className="mt-3 text-xs font-semibold text-[#1649E8] hover:text-[#1239B8] cursor-pointer"
              >
                Go to Form
              </button>
            </div>
          )}
        </div>

        <div className="lg:col-span-8 surface-card p-5 sm:p-6 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#1E40AF]">Active Mean Features</h2>
              <p className="text-xs text-[#7A8493] mt-0.5">
                Compared to WDBC benign and malignant reference averages.
              </p>
            </div>
            <span className="text-[11px] text-[#7A8493] shrink-0">
              Min-max normalized (0–100%) per feature
            </span>
          </div>
          <div className="flex-1">
            <FeatureComparisonBarChart features={features} group="mean" height={280} />
          </div>
        </div>
      </section>

      {/* Latest Prediction + Email */}
      {latest && (
        <section className="surface-card p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1">
            <p className="text-xs text-[#7A8493]">
              Latest result ·{' '}
              {new Date(latest.timestamp).toLocaleString('en-US', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
                hour12: true,
              })}
            </p>
            <p className="text-base font-semibold text-[#111827]">
              <span
                className={
                  latest.prediction === 'Malignant' ? 'text-[#C2184B]' : 'text-[#15966B]'
                }
              >
                {latest.prediction}
              </span>
              {(() => {
                const prob = getPredictedProbability(latest);
                if (prob === null) return null;
                return (
                  <span className="ml-2 text-sm font-mono font-normal text-[#4B5563] tabular-nums">
                    Probability: {prob.toFixed(2)}%
                  </span>
                );
              })()}
            </p>
          </div>

          <form onSubmit={handleSendEmail} className="flex flex-col sm:flex-row gap-2 w-full md:w-auto shrink-0">
              <label htmlFor="dashboard-email" className="sr-only">Recipient email address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(null);
              }}
              id="dashboard-email"
              placeholder="name@example.com"
              className="lab-input px-3.5 py-2 text-sm sm:w-64 min-w-0"
            />
            <button
              type="submit"
              disabled={isEmailing}
              className="btn-dark inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              {isEmailing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Mail className="w-4 h-4" />
              )}
              Send Email
            </button>
          </form>
        </section>
      )}
      {emailError && <p className="text-xs text-[#C2184B] -mt-3">{emailError}</p>}
    </div>
  );
};
