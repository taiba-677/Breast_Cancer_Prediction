export type FeatureGroup = 'mean' | 'se' | 'worst';

export type FeatureKey =
  | 'radius_mean'
  | 'texture_mean'
  | 'perimeter_mean'
  | 'area_mean'
  | 'smoothness_mean'
  | 'compactness_mean'
  | 'concavity_mean'
  | 'concave points_mean'
  | 'symmetry_mean'
  | 'fractal_dimension_mean'
  | 'radius_se'
  | 'texture_se'
  | 'perimeter_se'
  | 'area_se'
  | 'smoothness_se'
  | 'compactness_se'
  | 'concavity_se'
  | 'concave points_se'
  | 'symmetry_se'
  | 'fractal_dimension_se'
  | 'radius_worst'
  | 'texture_worst'
  | 'perimeter_worst'
  | 'area_worst'
  | 'smoothness_worst'
  | 'compactness_worst'
  | 'concavity_worst'
  | 'concave points_worst'
  | 'symmetry_worst'
  | 'fractal_dimension_worst';

export type FeatureValues = Partial<Record<FeatureKey, number>>;

export type PredictionLabel = 'Benign' | 'Malignant' | 'Unknown';

export interface FeatureSpec {
  key: FeatureKey;
  baseName: string;
  label: string;
  shortLabel: string;
  group: FeatureGroup;
  description: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  decimals: number;
  /** UCI Wisconsin Breast Cancer (Diagnostic) educational dataset reference means */
  benignRef: number;
  malignantRef: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: string;
  prediction?: PredictionLabel;
  probability?: number | null;
  featuresAttached?: FeatureValues;
}

export interface PredictionRecord {
  id: string;
  timestamp: string;
  sessionId: string;
  prediction: PredictionLabel;
  /** Probability of the predicted class as a percentage (0-100), if reported by the model */
  probability: number | null;
  /** Probability of malignant class (0-100), if derivable */
  malignantProbability: number | null;
  rawResponse: string;
  features: FeatureValues;
  source: 'classifier' | 'chat';
  emailedTo?: string;
}

export type AppView = 'form' | 'dashboard' | 'history';
