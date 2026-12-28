import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Loader2,
  Mail,
  Search,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import { FEATURE_GROUPS, FEATURE_SPECS } from '../data/wdbc';
import { AppView, FeatureGroup, PredictionRecord } from '../types';
import { exportPredictionsCsv, getPredictedProbability, isValidEmail } from '../utils/webhook';
import { FeatureComparisonBarChart } from './FeatureCharts';

interface SimpleHistoryViewProps {
  predictions: PredictionRecord[];
  isEmailing: boolean;
  onEmailRecord: (record: PredictionRecord, email: string) => Promise<boolean>;
  onDeleteRecord: (id: string) => void;
  onClearHistory: () => void;
  onNavigate: (view: AppView) => void;
}

const PAGE_SIZE = 10;

export const SimpleHistoryView: React.FC<SimpleHistoryViewProps> = ({
  predictions,
  isEmailing,
  onEmailRecord,
  onDeleteRecord,
  onClearHistory,
  onNavigate,
}) => {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [emailRowId, setEmailRowId] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [detailsRecord, setDetailsRecord] = useState<PredictionRecord | null>(null);
  const [chartGroup, setChartGroup] = useState<FeatureGroup>('mean');
  const [tableGroup, setTableGroup] = useState<FeatureGroup>('mean');

  // Report dialog: close on Escape and keep the page behind it from scrolling
  useEffect(() => {
    if (!detailsRecord) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailsRecord(null);
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [detailsRecord]);

  const detailsSummary = useMemo(() => {
    if (!detailsRecord) return null;
    let total = 0;
    let closerToBenign = 0;
    let closerToMalignant = 0;
    for (const spec of FEATURE_SPECS) {
      const val = detailsRecord.features[spec.key];
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;
      total += 1;
      const distBenign = Math.abs(val - spec.benignRef);
      const distMalignant = Math.abs(val - spec.malignantRef);
      if (distBenign <= distMalignant) {
        closerToBenign += 1;
      } else {
        closerToMalignant += 1;
      }
    }
    return { total, closerToBenign, closerToMalignant };
  }, [detailsRecord]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return predictions.filter((r) => {
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.prediction.toLowerCase().includes(q) ||
        (r.emailedTo?.toLowerCase().includes(q) ?? false) ||
        new Date(r.timestamp)
          .toLocaleString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
          })
          .toLowerCase()
          .includes(q)
      );
    });
  }, [predictions, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const handleRowEmailSubmit = async (e: React.FormEvent, record: PredictionRecord) => {
    e.preventDefault();
    if (!isValidEmail(emailInput)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailError(null);
    const ok = await onEmailRecord(record, emailInput.trim());
    if (ok) {
      setEmailInput('');
      setEmailRowId(null);
    }
  };

  return (
    <div className="space-y-6 animate-settle">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#1E40AF]">
            History
          </h1>
          <p className="mt-1 text-sm text-[#087F75]">
            {predictions.length} saved prediction{predictions.length === 1 ? '' : 's'} in this browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={predictions.length === 0}
            onClick={() => exportPredictionsCsv(predictions)}
            className="btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={predictions.length === 0}
            onClick={() => {
              onClearHistory();
              setDetailsRecord(null);
              setPage(1);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#C2184B] bg-white border border-[#C2184B]/25 rounded-lg hover:bg-[#C2184B]/[0.05] hover:border-[#C2184B]/40 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear All
          </button>
        </div>
      </div>

      {/* Search */}
      {predictions.length > 0 && (
        <div className="relative w-full sm:max-w-xs" role="search">
          <Search className="w-3.5 h-3.5 text-[#7A8493] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search ID, result, date, or email..."
            className="lab-input pl-8 pr-3 py-2 text-xs"
          />
        </div>
      )}

      {/* History Table Card */}
      <section className="surface-card overflow-hidden">
        {predictions.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <p className="text-sm font-semibold text-[#111827]">No history yet</p>
            <p className="mt-1 text-xs text-[#7A8493]">
              Your completed predictions will appear here.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('form')}
              className="btn-primary mt-4 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Open Form
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 px-4 text-center">
            <p className="text-sm font-semibold text-[#111827]">No matching records</p>
            <p className="mt-1 text-xs text-[#7A8493]">
              Try clearing your search term.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setPage(1);
              }}
              className="btn-secondary mt-4 px-3.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              Clear Search
            </button>
          </div>
        ) : (
          <>
            {/* Phones: stacked cards so every action stays reachable without sideways scrolling */}
            <div className="md:hidden divide-y divide-[#E5E9F0]">
              {paginated.map((rec) => {
                const prob = getPredictedProbability(rec);
                const isMalignant = rec.prediction === 'Malignant';
                return (
                  <article key={rec.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-mono font-semibold tabular-nums text-[#111827]">{rec.id}</p>
                        <p className="mt-0.5 text-xs font-mono tabular-nums text-[#4B5563]">
                          {new Date(rec.timestamp).toLocaleString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                            hour12: true,
                          })}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                          isMalignant
                            ? 'bg-[#C2184B]/[0.08] text-[#C2184B]'
                            : 'bg-[#15966B]/[0.1] text-[#15966B]'
                        }`}
                      >
                        {rec.prediction}
                      </span>
                    </div>
                    <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
                      <div className="flex gap-1.5">
                        <dt className="text-[#7A8493]">Probability</dt>
                        <dd className="font-mono font-semibold text-[#111827] tabular-nums">
                          {prob !== null ? `${prob.toFixed(2)}%` : '—'}
                        </dd>
                      </div>
                      <div className="flex gap-1.5 min-w-0">
                        <dt className="text-[#7A8493] shrink-0">Email</dt>
                        <dd className="text-[#4B5563] truncate">{rec.emailedTo || '—'}</dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailsRecord(rec);
                          setChartGroup('mean');
                          setTableGroup('mean');
                        }}
                        className="btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Report
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEmailRowId(emailRowId === rec.id ? null : rec.id);
                          setEmailInput(rec.emailedTo || '');
                          setEmailError(null);
                        }}
                        className="btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium cursor-pointer"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Email
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteRecord(rec.id);
                          if (detailsRecord?.id === rec.id) setDetailsRecord(null);
                        }}
                        aria-label={`Delete ${rec.id}`}
                        className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#C2184B] rounded-lg hover:bg-[#C2184B]/[0.06] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                    {emailRowId === rec.id && (
                      <form
                        onSubmit={(e) => handleRowEmailSubmit(e, rec)}
                        className="space-y-2 rounded-lg border border-[#E5E9F0] bg-[#F7F9FC] p-3"
                      >
                        <input
                          type="email"
                          value={emailInput}
                          onChange={(e) => {
                            setEmailInput(e.target.value);
                            if (emailError) setEmailError(null);
                          }}
                          placeholder="name@example.com"
                          aria-label="Recipient email address"
                          className="lab-input px-3 py-2 text-sm"
                        />
                        {emailError && <p className="text-xs text-[#C2184B]">{emailError}</p>}
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={isEmailing}
                            className="btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold cursor-pointer"
                          >
                            {isEmailing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              'Send'
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEmailRowId(null)}
                            className="text-xs text-[#7A8493] hover:text-[#111827] cursor-pointer px-2 py-2"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </article>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F9FC] border-b border-[#E5E9F0] text-xs font-semibold uppercase tracking-[0.04em] text-[#7A8493]">
                    <th className="py-3 px-4">Prediction ID</th>
                    <th className="py-3.5 px-4">Date &amp; Time</th>
                    <th className="py-3.5 px-4">Prediction</th>
                    <th className="py-3.5 px-4 text-right">Probability</th>
                    <th className="py-3.5 px-4">Email Sent</th>
                    <th className="py-3.5 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E9F0]/70 text-sm">
                  {paginated.map((rec) => (
                    <React.Fragment key={rec.id}>
                      <tr className="hover:bg-[#F7F9FC] transition-colors">
                        <td className="py-3 px-4 text-xs font-mono font-medium tabular-nums text-[#111827] whitespace-nowrap">
                          {rec.id}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#4B5563] whitespace-nowrap">
                          {new Date(rec.timestamp).toLocaleString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                            hour12: true,
                          })}
                        </td>
                        <td className="py-3 px-4 font-semibold whitespace-nowrap">
                          <span
                            className={
                              rec.prediction === 'Malignant'
                                ? 'text-[#C2184B]'
                                : rec.prediction === 'Benign'
                                ? 'text-[#15966B]'
                                : 'text-[#7A8493]'
                            }
                          >
                            {rec.prediction}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                          {(() => {
                            const prob = getPredictedProbability(rec);
                            return prob !== null ? `${prob.toFixed(2)}%` : '—';
                          })()}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#4B5563]">
                          {rec.emailedTo || '—'}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setDetailsRecord(rec);
                                setChartGroup('mean');
                                setTableGroup('mean');
                              }}
                              className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Report
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEmailRowId(emailRowId === rec.id ? null : rec.id);
                                setEmailInput(rec.emailedTo || '');
                                setEmailError(null);
                              }}
                              className="inline-flex items-center gap-1 text-[#1649E8] hover:text-[#1239B8] font-medium cursor-pointer"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              Email
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteRecord(rec.id);
                                if (detailsRecord?.id === rec.id) setDetailsRecord(null);
                              }}
                              aria-label="Delete record"
                              className="p-1.5 text-[#9AA5B5] hover:text-[#C2184B] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {emailRowId === rec.id && (
                        <tr className="bg-[#F7F9FC]">
                          <td colSpan={6} className="px-4 py-3">
                            <form
                              onSubmit={(e) => handleRowEmailSubmit(e, rec)}
                              className="flex flex-col sm:flex-row sm:items-center gap-2"
                            >
                              <input
                                type="email"
                                value={emailInput}
                                onChange={(e) => {
                                  setEmailInput(e.target.value);
                                  if (emailError) setEmailError(null);
                                }}
                                placeholder="name@example.com"
                                className="lab-input px-3 py-1.5 text-xs sm:w-72"
                              />
                              <button
                                type="submit"
                                disabled={isEmailing}
                                className="btn-dark inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                              >
                                {isEmailing ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  'Send'
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEmailRowId(null)}
                                className="text-xs text-[#7A8493] hover:text-[#111827] cursor-pointer sm:ml-1"
                              >
                                Cancel
                              </button>
                              {emailError && (
                                <span className="text-xs text-[#C2184B]">{emailError}</span>
                              )}
                            </form>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="px-4 py-3 bg-[#F7F9FC] border-t border-[#E5E9F0] flex flex-wrap items-center justify-between gap-3 text-xs">
                <p className="text-[#7A8493] font-mono tabular-nums">
                  Showing {(safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 font-medium cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <span className="px-2 font-mono tabular-nums text-[#111827]">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 font-medium cursor-pointer"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Record Details Modal */}
      {detailsRecord && (() => {
        const isMalignant = detailsRecord.prediction === 'Malignant';
        const isBenign = detailsRecord.prediction === 'Benign';
        const accentColor = isMalignant
          ? '#C2184B'
          : isBenign
          ? '#15966B'
          : '#1649E8';
        const prob = getPredictedProbability(detailsRecord);
        const probLabel = 'Probability';
        const activeGroupMeta = FEATURE_GROUPS.find((g) => g.id === chartGroup) ?? FEATURE_GROUPS[0];

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-[#111827]/45 backdrop-blur-[3px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="details-modal-title"
            onClick={() => setDetailsRecord(null)}
          >
            <div
              className="animate-settle w-full max-w-4xl max-h-[92vh] sm:max-h-[90vh] flex flex-col bg-white rounded-t-2xl sm:rounded-2xl border border-[#E5E9F0] shadow-[0_28px_64px_-16px_rgba(17,24,39,0.28)] overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Top Outcome Accent Stripe */}
              <div className="h-1 w-full shrink-0" style={{ backgroundColor: accentColor }} />

              {/* Clean Report Header */}
              <div className="px-4 sm:px-8 py-4 sm:py-5 border-b border-[#E5E9F0] flex items-center justify-between gap-4 shrink-0">
                <div className="min-w-0">
                  <h2
                    id="details-modal-title"
                    className="text-lg font-bold font-mono tracking-[-0.02em] text-[#111827]"
                  >
                    {detailsRecord.id}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#7A8493]">
                    {new Date(detailsRecord.timestamp).toLocaleString('en-US', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                      hour12: true,
                    })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailsRecord(null)}
                  aria-label="Close details"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#7A8493] hover:text-[#111827] hover:bg-[#F1F5F9] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Report Body */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-8 py-5 sm:py-6 space-y-6 sm:space-y-7">
                {/* Executive Summary Strip (unboxed, clean dividers) */}
                <section
                  className={`rounded-xl px-4 py-4 sm:px-6 sm:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6 ${
                    isMalignant
                      ? 'bg-[#C2184B]/[0.045]'
                      : isBenign
                      ? 'bg-[#15966B]/[0.05]'
                      : 'bg-[#F7F9FC]'
                  }`}
                >
                  <div className="flex-1 min-w-0 space-y-3">
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#7A8493]">
                        Result
                      </p>
                      <p
                        className={`mt-0.5 text-3xl font-bold tracking-[-0.03em] leading-none ${
                          isMalignant
                            ? 'text-[#C2184B]'
                            : isBenign
                            ? 'text-[#15966B]'
                            : 'text-[#111827]'
                        }`}
                      >
                        {detailsRecord.prediction}
                      </p>
                    </div>

                    {prob !== null && (
                      <div className="max-w-xs space-y-1.5">
                        <div className="flex items-baseline justify-between text-xs">
                          <span className="text-[#4B5563] font-medium">{probLabel}</span>
                          <span className="font-mono font-bold text-[#111827] tabular-nums">
                            {prob.toFixed(2)}%
                          </span>
                        </div>
                        <div className="w-full h-2 bg-white rounded-full overflow-hidden shadow-[inset_0_0_0_1px_rgba(17,24,39,0.06)]">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              isMalignant ? 'bg-[#C2184B]' : 'bg-[#15966B]'
                            }`}
                            style={{ width: `${Math.max(2, Math.min(100, prob))}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {detailsSummary && detailsSummary.total > 0 && (
                    <div className="grid grid-cols-3 gap-3 sm:gap-7 md:pl-7 md:border-l md:border-black/[0.08] shrink-0">
                      <div>
                        <p className="text-[11px] text-[#7A8493]">Features</p>
                        <p className="mt-1 text-xl font-mono font-semibold text-[#111827] tabular-nums">
                          {detailsSummary.total}
                          <span className="text-xs font-normal text-[#9AA5B5]">/30</span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#087F75]">Near Benign</p>
                        <p className="mt-1 text-xl font-mono font-semibold text-[#087F75] tabular-nums">
                          {detailsSummary.closerToBenign}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#C2184B]">Near Malignant</p>
                        <p className="mt-1 text-xl font-mono font-semibold text-[#C2184B] tabular-nums">
                          {detailsSummary.closerToMalignant}
                        </p>
                      </div>
                    </div>
                  )}
                </section>

                {/* Unified Feature Analysis (Chart + Synced Table) */}
                <section className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#111827]">
                        {activeGroupMeta.label} Feature Comparison
                      </h3>
                      <p className="text-xs text-[#7A8493] mt-0.5">
                        Normalized against WDBC benign and malignant reference averages.
                      </p>
                    </div>
                    <div
                      className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg self-start shrink-0"
                      role="group"
                      aria-label="Feature group selector"
                    >
                      {FEATURE_GROUPS.map((group) => {
                        const active = chartGroup === group.id;
                        return (
                          <button
                            key={group.id}
                            type="button"
                            onClick={() => setChartGroup(group.id)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap cursor-pointer ${
                              active
                                ? 'bg-white text-[#111827] shadow-[0_1px_2px_rgba(17,24,39,0.08)] font-semibold'
                                : 'text-[#64748B] hover:text-[#111827]'
                            }`}
                          >
                            {group.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Spacious Bar Chart */}
                  <div>
                    <FeatureComparisonBarChart
                      features={detailsRecord.features}
                      group={chartGroup}
                      height={270}
                    />
                  </div>

                  {/* Feature Measurements Table */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[#334155]">
                        {FEATURE_GROUPS.find((g) => g.id === tableGroup)?.label ?? ''} Measurements
                      </h4>
                      <div
                        className="inline-flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg"
                        role="group"
                        aria-label="Filter measurements table"
                      >
                        {FEATURE_GROUPS.map((g) => {
                          const active = tableGroup === g.id;
                          return (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => setTableGroup(g.id)}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap cursor-pointer ${
                                active
                                  ? 'bg-white text-[#334155] shadow-[0_1px_2px_rgba(17,24,39,0.08)] font-semibold'
                                  : 'text-[#64748B] hover:text-[#334155]'
                              }`}
                            >
                              {g.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="border-t border-[#E5E9F0] overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-[#E5E9F0] text-xs font-semibold text-[#7A8493]">
                            <th className="py-2.5 pr-4 pl-3 whitespace-nowrap">Feature</th>
                            <th className="py-2.5 px-3 text-center whitespace-nowrap">Sample</th>
                            <th className="py-2.5 px-3 text-center whitespace-nowrap">
                              Benign Avg
                            </th>
                            <th className="py-2.5 px-3 text-center whitespace-nowrap">
                              Malignant Avg
                            </th>
                            <th className="py-2.5 pl-3 pr-3 text-center whitespace-nowrap">
                              Closest
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9] font-mono tabular-nums">
                          {FEATURE_SPECS.filter((s) => s.group === tableGroup).map((spec) => {
                                  const val = detailsRecord.features[spec.key];
                                  const hasVal = typeof val === 'number' && Number.isFinite(val);
                                  const closer = hasVal
                                    ? Math.abs(val - spec.benignRef) <= Math.abs(val - spec.malignantRef)
                                      ? 'Benign'
                                      : 'Malignant'
                                    : null;
                                  return (
                                    <tr
                                      key={spec.key}
                                      className="hover:bg-[#F7F9FC] transition-colors"
                                    >
                                      <td className="py-2 pr-4 pl-3 font-sans font-medium text-[#111827] whitespace-nowrap">
                                        {spec.shortLabel}{' '}
                                        <span className="text-[10px] font-mono font-normal text-[#9AA5B5]">
                                          ({spec.unit})
                                        </span>
                                      </td>
                                      <td className="py-2 px-3 text-center font-semibold text-[#1649E8] whitespace-nowrap">
                                        {hasVal ? val.toFixed(spec.decimals) : '—'}
                                      </td>
                                      <td className="py-2 px-3 text-center text-[#087F75] whitespace-nowrap">
                                        {spec.benignRef.toFixed(spec.decimals)}
                                      </td>
                                      <td className="py-2 px-3 text-center text-[#C2184B] whitespace-nowrap">
                                        {spec.malignantRef.toFixed(spec.decimals)}
                                      </td>
                                      <td className="py-2 pl-3 pr-3 text-center font-sans text-[11px] font-semibold whitespace-nowrap">
                                        {closer === 'Benign' ? (
                                          <span className="text-[#059669]">Benign</span>
                                        ) : closer === 'Malignant' ? (
                                          <span className="text-[#DC2626]">Malignant</span>
                                        ) : (
                                          <span className="text-[#9AA5B5]">—</span>
                                        )}
                                      </td>
                                    </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </section>

                {/* Recommended Next Steps / Consult a Doctor */}
                <section
                  className={`rounded-r-xl border-l-4 bg-[#F7F9FC] px-5 py-4 flex gap-3.5 ${
                    isMalignant ? 'border-l-[#C2184B]' : 'border-l-[#15966B]'
                  }`}
                >
                  <Stethoscope
                    className={`w-5 h-5 mt-0.5 shrink-0 ${
                      isMalignant ? 'text-[#C2184B]' : 'text-[#087F75]'
                    }`}
                  />
                  <div className="space-y-2 text-xs leading-relaxed text-[#4B5563]">
                    <h3 className="text-sm font-semibold text-[#111827]">
                      Recommended Next Steps
                    </h3>
                    <p>
                      {isMalignant
                        ? 'Please consult a qualified doctor or oncologist promptly for a thorough clinical evaluation, diagnostic imaging, and confirmatory testing.'
                        : isBenign
                        ? 'Please share this report with a qualified doctor or healthcare provider and continue your recommended routine screenings and follow-up appointments.'
                        : 'Please consult a qualified healthcare professional to review these measurements and determine the right next steps.'}
                    </p>
                    <ul className="space-y-1 pt-0.5 list-disc pl-4">
                      <li>Schedule an appointment with a licensed physician to review these results.</li>
                      <li>Bring a saved or emailed copy of this report to your consultation.</li>
                      <li>For informational support only — not a medical diagnosis or treatment plan.</li>
                    </ul>
                  </div>
                </section>
              </div>

              {/* Minimal Footer */}
              <div className="px-4 sm:px-8 py-3.5 sm:py-4 border-t border-[#E5E9F0] flex items-center justify-between gap-3 shrink-0 bg-white">
                {detailsRecord.emailedTo ? (
                  <span className="text-xs text-[#7A8493] truncate">
                    Emailed to {detailsRecord.emailedTo}
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => setDetailsRecord(null)}
                  className="btn-primary px-5 py-2 text-xs font-semibold cursor-pointer ml-auto"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
