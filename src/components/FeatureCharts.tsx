import React from 'react';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LineChart,
  Line,
  ReferenceLine,
  Legend,
  Cell,
} from 'recharts';
import {
  FEATURE_SPECS,
  deltaFromBenignPct,
  normalizeForChart,
} from '../data/wdbc';
import { FeatureGroup, FeatureValues, PredictionRecord } from '../types';

interface ChartTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  payload?: Record<string, string | number | null>;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: ChartTooltipPayloadItem[];
  label?: string;
}

const RadarTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-[#E5E9F0] rounded-lg px-3.5 py-2.5 text-xs shadow-[0_8px_24px_-6px_rgba(17,24,39,0.12)]">
      <p className="font-semibold text-[#111827] mb-1.5">
        {row.fullLabel}{' '}
        <span className="font-mono font-normal text-[#7A8493]">({row.unit})</span>
      </p>
      <div className="space-y-1 font-mono tabular-nums">
        {row.rawInput !== null && row.rawInput !== undefined && (
          <div className="flex items-center justify-between gap-4 text-[#1649E8]">
            <span>Input</span>
            <span className="font-semibold">{row.rawInput}</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 text-[#087F75]">
          <span>Benign ref</span>
          <span>{row.rawBenign}</span>
        </div>
        <div className="flex items-center justify-between gap-4 text-[#C2184B]">
          <span>Malignant ref</span>
          <span>{row.rawMalignant}</span>
        </div>
      </div>
    </div>
  );
};

interface FeatureRadarChartProps {
  features: FeatureValues;
  group: FeatureGroup;
  height?: number;
  showBenignRef?: boolean;
  showMalignantRef?: boolean;
}

export const FeatureRadarChart: React.FC<FeatureRadarChartProps> = ({
  features,
  group,
  height = 340,
  showBenignRef = true,
  showMalignantRef = true,
}) => {
  const specs = FEATURE_SPECS.filter((s) => s.group === group);
  const data = specs.map((spec) => {
    const val = features[spec.key];
    const hasVal = typeof val === 'number' && Number.isFinite(val);
    return {
      axis: spec.shortLabel,
      fullLabel: spec.label,
      unit: spec.unit,
      input: hasVal ? normalizeForChart(spec, val) : 0,
      hasInput: hasVal ? 1 : 0,
      benign: normalizeForChart(spec, spec.benignRef),
      malignant: normalizeForChart(spec, spec.malignantRef),
      rawInput: hasVal ? val.toFixed(spec.decimals) : null,
      rawBenign: spec.benignRef.toFixed(spec.decimals),
      rawMalignant: spec.malignantRef.toFixed(spec.decimals),
    };
  });

  const anyInput = data.some((d) => d.hasInput === 1);

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} cx="50%" cy="50%" outerRadius="72%">
          <PolarGrid stroke="#E5E9F0" />
          <PolarAngleAxis
            dataKey="axis"
            tick={{ fill: '#4B5563', fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
          />
          <PolarRadiusAxis
            angle={90}
            domain={[0, 100]}
            tick={{ fill: '#7A8493', fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' }}
            tickCount={5}
            axisLine={false}
          />
          {showBenignRef && (
            <Radar
              name="Benign Reference"
              dataKey="benign"
              stroke="#087F75"
              strokeWidth={1.75}
              strokeDasharray="4 3"
              fill="#087F75"
              fillOpacity={0.08}
            />
          )}
          {showMalignantRef && (
            <Radar
              name="Malignant Reference"
              dataKey="malignant"
              stroke="#C2184B"
              strokeWidth={1.75}
              strokeDasharray="4 3"
              fill="#C2184B"
              fillOpacity={0.08}
            />
          )}
          {anyInput && (
            <Radar
              name="Active Sample"
              dataKey="input"
              stroke="#1649E8"
              strokeWidth={2.25}
              fill="#1649E8"
              fillOpacity={0.2}
            />
          )}
          <Tooltip content={<RadarTooltip />} />
          <Legend
            wrapperStyle={{
              fontSize: 11,
              fontFamily: 'Plus Jakarta Sans, sans-serif',
              paddingTop: 6,
            }}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
};

interface FeatureBarChartProps {
  features: FeatureValues;
  group: FeatureGroup;
  height?: number;
}

const BarTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-[#E5E9F0] rounded-lg px-3.5 py-3 text-xs shadow-[0_10px_28px_-8px_rgba(17,24,39,0.14)] min-w-[215px]">
      <p className="font-semibold text-[#111827] mb-2">
        {row.fullLabel}{' '}
        <span className="font-mono font-normal text-[#7A8493]">({row.unit})</span>
      </p>
      <div className="space-y-1.5 font-mono tabular-nums">
        {row.rawInput !== null && row.rawInput !== undefined && (
          <div className="flex items-center justify-between gap-4 text-[#1649E8]">
            <span className="inline-flex items-center gap-1.5 font-sans font-medium">
              <span className="w-2 h-2 rounded-[2px] bg-[#1649E8]" />
              Active Sample
            </span>
            <span className="font-semibold">
              {row.rawInput}{' '}
              <span className="text-[10px] opacity-75">({row.input}%)</span>
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 text-[#087F75]">
          <span className="inline-flex items-center gap-1.5 font-sans">
            <span className="w-2 h-2 rounded-[2px] bg-[#087F75]" />
            Benign Ref
          </span>
          <span>
            {row.rawBenign}{' '}
            <span className="text-[10px] opacity-75">({row.benign}%)</span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 text-[#C2184B]">
          <span className="inline-flex items-center gap-1.5 font-sans">
            <span className="w-2 h-2 rounded-[2px] bg-[#C2184B]" />
            Malignant Ref
          </span>
          <span>
            {row.rawMalignant}{' '}
            <span className="text-[10px] opacity-75">({row.malignant}%)</span>
          </span>
        </div>
        {row.deltaLabel && (
          <div className="pt-1.5 mt-1.5 border-t border-[#E5E9F0] flex items-center justify-between gap-4 text-[#111827]">
            <span className="font-sans text-[#7A8493]">Sample vs Benign</span>
            <span className="font-semibold">{row.deltaLabel}</span>
          </div>
        )}
      </div>
    </div>
  );
};

const BAR_AXIS_LABELS: Record<string, string> = {
  radius: 'Radius',
  texture: 'Texture',
  perimeter: 'Perimeter',
  area: 'Area',
  smoothness: 'Smoothness',
  compactness: 'Compactness',
  concavity: 'Concavity',
  'concave points': 'Concave Pts',
  symmetry: 'Symmetry',
  fractal_dimension: 'Fractal Dim.',
};

export const FeatureComparisonBarChart: React.FC<FeatureBarChartProps> = ({
  features,
  group,
  height = 300,
}) => {
  const specs = FEATURE_SPECS.filter((s) => s.group === group);
  const data = specs.map((spec) => {
    const val = features[spec.key];
    const hasVal = typeof val === 'number' && Number.isFinite(val);
    const delta = hasVal ? deltaFromBenignPct(spec, val) : null;
    return {
      axis: BAR_AXIS_LABELS[spec.baseName] ?? spec.shortLabel,
      fullLabel: spec.label,
      unit: spec.unit,
      benign: normalizeForChart(spec, spec.benignRef),
      malignant: normalizeForChart(spec, spec.malignantRef),
      input: hasVal ? normalizeForChart(spec, val) : null,
      rawInput: hasVal ? val.toFixed(spec.decimals) : null,
      rawBenign: spec.benignRef.toFixed(spec.decimals),
      rawMalignant: spec.malignantRef.toFixed(spec.decimals),
      deltaLabel: delta !== null ? `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}%` : '',
    };
  });

  const anyInput = data.some((d) => d.input !== null);

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 12, left: -14, bottom: 34 }}
          barGap={2}
          barCategoryGap="22%"
        >
          <CartesianGrid stroke="#E5E9F0" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="axis"
            angle={-28}
            textAnchor="end"
            interval={0}
            height={54}
            tick={{ fill: '#4B5563', fontSize: 10.5, fontFamily: 'Plus Jakarta Sans, sans-serif' }}
            axisLine={{ stroke: '#E5E9F0' }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            tick={{ fill: '#7A8493', fontSize: 10.5, fontFamily: 'IBM Plex Mono, monospace' }}
            axisLine={false}
            tickLine={false}
            unit="%"
          />
          <Tooltip content={<BarTooltip />} cursor={{ fill: '#F7F9FC' }} />
          <Legend
            iconType="square"
            iconSize={9}
            wrapperStyle={{
              fontSize: 11.5,
              fontFamily: 'Plus Jakarta Sans, sans-serif',
              color: '#4B5563',
              paddingTop: 4,
            }}
          />
          {anyInput && (
            <Bar
              name="Active Sample"
              dataKey="input"
              fill="#1649E8"
              radius={[3, 3, 0, 0]}
              maxBarSize={14}
              animationDuration={450}
            />
          )}
          <Bar
            name="Benign Reference"
            dataKey="benign"
            fill="#087F75"
            radius={[3, 3, 0, 0]}
            maxBarSize={14}
            animationDuration={450}
          />
          <Bar
            name="Malignant Reference"
            dataKey="malignant"
            fill="#C2184B"
            radius={[3, 3, 0, 0]}
            maxBarSize={14}
            animationDuration={450}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

interface OutcomeDistributionChartProps {
  predictions: PredictionRecord[];
  height?: number;
}

export const OutcomeDistributionChart: React.FC<OutcomeDistributionChartProps> = ({
  predictions,
  height = 220,
}) => {
  const benign = predictions.filter((p) => p.prediction === 'Benign').length;
  const malignant = predictions.filter((p) => p.prediction === 'Malignant').length;
  const unknown = predictions.filter((p) => p.prediction === 'Unknown').length;

  const data = [
    { name: 'Benign', count: benign, color: '#15966B' },
    { name: 'Malignant', count: malignant, color: '#C2184B' },
    ...(unknown > 0 ? [{ name: 'Unparsed', count: unknown, color: '#7A8493' }] : []),
  ];

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 10, right: 24, left: 10, bottom: 10 }}>
          <CartesianGrid stroke="#E5E9F0" strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fill: '#7A8493', fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
            axisLine={{ stroke: '#E5E9F0' }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={76}
            tick={{ fill: '#111827', fontSize: 12.5, fontWeight: 500, fontFamily: 'Plus Jakarta Sans, sans-serif' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: '#F7F9FC' }}
            formatter={(value: unknown) => [String(value ?? 0), 'Predictions']}
            contentStyle={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E5E9F0',
              borderRadius: '8px',
              fontSize: '12px',
              fontFamily: 'IBM Plex Mono, monospace',
              boxShadow: '0 8px 24px -6px rgba(17,24,39,0.12)',
            }}
          />
          <Bar dataKey="count" radius={[0, 5, 5, 0]} maxBarSize={32} animationDuration={450}>
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

interface TimelineChartProps {
  predictions: PredictionRecord[];
  features: FeatureValues;
  height?: number;
}

/**
 * Shows real session prediction probability history when runs with probabilities exist.
 * Otherwise shows the WDBC Benign vs Malignant deviation curve across mean features
 * (clearly distinguished in the parent card heading).
 */
export const PredictionTimelineChart: React.FC<TimelineChartProps> = ({
  predictions,
  features,
  height = 240,
}) => {
  const historyWithProb = [...predictions]
    .reverse()
    .filter((p) => p.malignantProbability !== null)
    .map((p, idx) => ({
      run: `#${idx + 1}`,
      time: new Date(p.timestamp).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }),
      malignantProb: p.malignantProbability,
      label: p.prediction,
    }));

  if (historyWithProb.length > 0) {
    return (
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={historyWithProb} margin={{ top: 12, right: 20, left: -12, bottom: 8 }}>
            <CartesianGrid stroke="#E5E9F0" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="run"
              tick={{ fill: '#4B5563', fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
              axisLine={{ stroke: '#E5E9F0' }}
              tickLine={false}
            />
            <YAxis
              domain={[0, 100]}
              unit="%"
              tick={{ fill: '#7A8493', fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine y={50} stroke="#7A8493" strokeDasharray="4 4" />
            <Tooltip
              formatter={(value: unknown) => [`${value}%`, 'Malignant probability']}
              contentStyle={{
                border: '1px solid #E5E9F0',
                borderRadius: '8px',
                fontSize: '12px',
                fontFamily: 'IBM Plex Mono, monospace',
                boxShadow: '0 8px 24px -6px rgba(17,24,39,0.12)',
              }}
            />
            <Line
              type="monotone"
              dataKey="malignantProb"
              name="Malignant Probability"
              stroke="#C2184B"
              strokeWidth={2}
              dot={{ r: 4, fill: '#C2184B', strokeWidth: 2, stroke: '#fff' }}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  const meanSpecs = FEATURE_SPECS.filter((s) => s.group === 'mean');
  const baselineData = meanSpecs.map((spec) => {
    const val = features[spec.key];
    const hasVal = typeof val === 'number' && Number.isFinite(val);
    return {
      axis: BAR_AXIS_LABELS[spec.baseName] ?? spec.shortLabel,
      malignantDelta: Number(deltaFromBenignPct(spec, spec.malignantRef).toFixed(1)),
      inputDelta: hasVal ? Number(deltaFromBenignPct(spec, val).toFixed(1)) : null,
    };
  });

  const anyInput = baselineData.some((d) => d.inputDelta !== null);

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={baselineData} margin={{ top: 12, right: 16, left: -10, bottom: 28 }}>
          <CartesianGrid stroke="#E5E9F0" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="axis"
            angle={-25}
            textAnchor="end"
            interval={0}
            height={50}
            tick={{ fill: '#4B5563', fontSize: 10.5, fontFamily: 'Plus Jakarta Sans, sans-serif' }}
            axisLine={{ stroke: '#E5E9F0' }}
            tickLine={false}
          />
          <YAxis
            unit="%"
            tick={{ fill: '#7A8493', fontSize: 10.5, fontFamily: 'IBM Plex Mono, monospace' }}
            axisLine={false}
            tickLine={false}
          />
          <ReferenceLine y={0} stroke="#087F75" strokeDasharray="3 3" />
          <Tooltip
            formatter={(value: unknown, name: unknown) => [
              `${Number(value) >= 0 ? '+' : ''}${value}%`,
              String(name),
            ]}
            contentStyle={{
              border: '1px solid #E5E9F0',
              borderRadius: '8px',
              fontSize: '12px',
              fontFamily: 'IBM Plex Mono, monospace',
              boxShadow: '0 8px 24px -6px rgba(17,24,39,0.12)',
            }}
          />
          <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'Plus Jakarta Sans, sans-serif' }} />
          <Line
            type="monotone"
            dataKey="malignantDelta"
            name="Malignant Ref vs Benign Mean"
            stroke="#C2184B"
            strokeWidth={1.75}
            strokeDasharray="4 3"
            dot={{ r: 3, fill: '#C2184B' }}
          />
          {anyInput && (
            <Line
              type="monotone"
              dataKey="inputDelta"
              name="Active Sample vs Benign Mean"
              stroke="#1649E8"
              strokeWidth={2.25}
              dot={{ r: 3.5, fill: '#1649E8' }}
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};
