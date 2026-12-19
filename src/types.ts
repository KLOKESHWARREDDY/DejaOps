export interface MemoryStatus {
  mode: 'hindsight-cloud' | 'hindsight-local' | 'local-mirror';
  hindsightBaseUrl: string;
  hasApiKey: boolean;
  bankId: string;
  bankVerified: boolean;
  remoteHealthy: boolean | null;
  remoteError: string | null;
  memoryCount: number;
  experienceCount: number;
  worldCount: number;
  observationCount: number;
  sampleCount: number;
  userCount: number;
  cloudCount: number;
  failedSyncCount: number;
  hasSyntheticData: boolean;
  avgMttrMinutes: number;
  deadEndsBlocked: number;
  operationsCount: number;
  mttrSavedMinutes: number;
}

export interface LLMStatus {
  configured: boolean;
  provider: 'xai-grok' | 'local-fallback';
  endpoint: string;
  model: string;
  healthy: boolean | null;
  lastError: string | null;
  rateLimited: boolean;
  usage: {
    requests: number;
    inputTokens: number;
    outputTokens: number;
  };
}

export interface TemprScores {
  semantic: number;
  keyword: number;
  entity: number;
  temporal: number;
  isLocalApproximation?: boolean;
}

export interface MentalModelStructured {
  recurringRootCauses: string[];
  riskWindows: string[];
  commonFailurePatterns: string[];
  recommendedPlaybooks: string[];
}

export interface MemoryRecord {
  id: string;
  type: 'world' | 'experience' | 'observation';
  origin?: 'sample' | 'user' | 'hindsight-cloud';
  isSynthetic?: boolean;
  syncStatus?: 'local-only' | 'synced' | 'failed';
  lastSyncError?: string | null;
  incidentId?: string;
  dayOffset: number;
  timestamp: string;
  service: string;
  severity: string;
  environment?: string;
  title: string;
  symptoms?: string;
  content: string;
  rootCause?: string;
  verification?: string;
  notes?: string;
  verifiedFix?: string[];
  deadEnds?: string[];
  entities: string[];
  tags: string[];
  mttrMinutes?: number;
  engineer?: string;
  author?: string;
  temporalWindow?: string;
  score?: number;
  matchReason?: string;
  tempr?: TemprScores;
  structured?: MentalModelStructured;
  evidenceIds?: string[];
}

export interface RemoteRecallHit {
  id: string;
  text: string;
  type: string;
  entities: string[];
  context: string;
  occurredStart: string | null;
  tags: string[];
  origin: 'hindsight-cloud';
}

export interface OperationLog {
  id: string;
  op: 'retain' | 'recall' | 'reflect';
  bankId?: string;
  target: string;
  summary: string;
  latencyMs: number;
  source: 'live' | 'local-mirror' | 'mirror';
  status?: 'ok' | 'error' | 'fallback' | 'skipped' | 'partial';
  resultCount?: number | null;
  timestamp: string;
  payload: Record<string, unknown>;
}

export interface LearningPoint {
  incident: string;
  service?: string;
  day: number;
  label: string;
  mttr: number;
  recurrenceCount?: number;
  accuracy: number | null;
  memoriesUsed: number;
  origin?: 'sample' | 'user' | 'hindsight-cloud';
  note: string;
  index?: number;
}

export interface GraphNode {
  id: string;
  label: string;
  kind: 'service' | 'incident' | 'root-cause' | 'fix' | 'dead-end' | 'engineer' | 'entity' | 'model';
  meta: Record<string, unknown>;
}

export interface GraphEdge {
  source: string;
  target: string;
  relation: string;
}

export interface IncidentPreset {
  id: string;
  label: string;
  service: string;
  severity: string;
  timestamp: string;
  alertText: string;
}

export interface PRPreset {
  id: string;
  title: string;
  service: string;
  author: string;
  diff: string;
}

export interface RunbookStep {
  step: string;
  preconditions: string;
  risks: string;
  rollback: string;
  verification: string;
}

export interface TriageResponse {
  service: string;
  severity: string;
  environment?: string;
  title?: string;
  replayDay: number | null;
  recall: {
    results: MemoryRecord[];
    remoteHits?: RemoteRecallHit[];
    nativeTrace?: Record<string, unknown> | null;
    telemetrySource?: 'hindsight-native+local' | 'local-approximation';
    poolSize: number;
    totalBankSize: number;
    source: 'live' | 'local-mirror' | 'mirror';
    latencyMs: number;
    opLog: OperationLog;
  };
  analysis: {
    stateless: {
      headline: string;
      hypothesis: string;
      steps: string[];
      estimatedMttrMin: number;
      warnings: string[];
    };
    memory: {
      headline: string;
      confidence: number;
      uncertaintyNote: string;
      confirmedFacts: string[];
      hypotheses: string[];
      rootCause: string;
      temporalCorrelation: string;
      verifiedRunbook: RunbookStep[];
      deadEndsToAvoid: string[];
      citations: string[];
      estimatedMttrMin: number;
      deltaSummary: string;
    };
    llmSource: string;
    llmWarning?: string | null;
    usage?: { inputTokens: number; outputTokens: number } | null;
  };
  status: MemoryStatus;
  llm?: LLMStatus;
}

export interface ScoreBreakdownItem {
  criterion: string;
  points: number;
  maxPoints: number;
  evidence: string;
}

export interface ChecklistItem {
  category: 'Tests' | 'Monitoring' | 'Rollback' | 'Config' | 'Regression';
  item: string;
  priority: 'required' | 'recommended';
}

export interface MatchedRegression {
  id: string;
  title: string;
  historicalFailure?: string;
  similarPattern?: string;
  reason: string;
}

export interface ScanPRResponse {
  scan: {
    riskScore: number;
    verdict: 'BLOCK DEPLOY' | 'CAUTION' | 'GO';
    summary: string;
    finalRecommendation: string;
    statelessMiss: string;
    deadEndWarnings: string[];
    checklist: ChecklistItem[];
    matchedRegressions: MatchedRegression[];
    scoreBreakdown: ScoreBreakdownItem[];
    pipelineDisclaimer: string;
    llmSource: string;
    llmWarning?: string | null;
    usage?: { inputTokens: number; outputTokens: number } | null;
  };
  recall: {
    results: MemoryRecord[];
    remoteHits?: RemoteRecallHit[];
    telemetrySource?: 'hindsight-native+local' | 'local-approximation';
    poolSize: number;
    latencyMs: number;
    source: 'live' | 'local-mirror' | 'mirror';
    opLog: OperationLog;
  };
  status: MemoryStatus;
  llm?: LLMStatus;
}

export interface BootstrapData {
  status: MemoryStatus;
  llm: LLMStatus;
  memories: MemoryRecord[];
  learningCurve: LearningPoint[];
  operations: OperationLog[];
  metrics: { mttrSavedMinutes: number; totalIncidentsResolved: number };
  services: string[];
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  incidentPresets: IncidentPreset[];
  prPresets: PRPreset[];
  rubric?: { key: string; label: string; maxPoints: number }[];
}
