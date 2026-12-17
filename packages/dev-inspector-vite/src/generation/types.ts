import type { InlineConfig } from 'vite';
import type ts from 'typescript';

export type GenerationCheck = { name: string; status: 'passed' | 'failed' | 'not_run'; detail: string; required: boolean };
export type SourceBinding = { id: string; label: string; selector: string; component: string };
export type DesignSystemAdapter = {
  id: string; label: string; revision: string; sources: string[]; instructions: string[];
  requiredComponents?: string[];
  componentImports?: Record<string, string>;
  frame?: string[];
  allowedClassNames?: string[];
};
/** One visual slot of a component spec. A single allowed token means the value is fixed by the spec. */
export type ComponentSpecSlot = { id: string; label: string; property: string; tokens: string[]; reason?: string };
/** A prop the page may switch, with the values the component actually accepts. */
export type ComponentSpecProp = { name: string; label?: string; values: string[] };
/** The design-library spec of one component: the only source of what a page selection may change. */
export type ComponentSpec = {
  id: string; component: string; label: string; selector: string;
  /** Project-owned specs can be edited in the design library; external libraries stay read-only. */
  source?: 'project' | 'external';
  props?: ComponentSpecProp[];
  slots?: ComponentSpecSlot[];
};
export type SpecSkipped = { slot: string; reason: string };
/** A project-owned file rendered by many pages (layout, menu config). Writable only when declared here. */
export type SharedTarget = { id: string; label: string; file: string; selector: string; mode: 'config' | 'component' };
/** Source the generator must not write; only described in the handoff text. Never inferred. */
export type ExternalSource = { selector: string; label?: string; kind: 'package' | 'repository' | 'api'; where: string };
export type SharedTaskInfo = { id: string; label: string; file: string; mode: SharedTarget['mode']; affectedPages: string[] };
export type GenerationOptions = {
  target: { id: string; label: string; file: string; exportName: string; url: string; rootSelector: string; styleFile?: string };
  bindings: SourceBinding[];
  sharedTargets?: SharedTarget[];
  externalSources?: ExternalSource[];
  /** Directories (relative to projectRoot) whose files count as pages for the shared-target impact. */
  pageDirectories?: string[];
  systems?: DesignSystemAdapter[];
  /** Design-library component specs (JSON), read by the server and handed to the front end; one source only. */
  componentSpecs?: string;
  allowedImports: string[];
  themeVariables?: string[];
  behaviorInstructions?: string[];
  compilerOptions?: ts.CompilerOptions;
  /** Trusted host factory: fresh plugins; omit the Inspector and generation plugin. */
  previewConfig: () => InlineConfig | Promise<InlineConfig>;
  /** Trusted host tests, executed by the server against both preview and applied source. */
  browserChecks: (context: { url: string; evidenceDirectory: string; signal: AbortSignal }) => Promise<GenerationCheck[]>;
  commands?: { name: string; command: string; args: string[] }[];
  provider?: { baseUrl?: string; model?: string; apiKey?: string; timeoutMs?: number };
};

export type GenerationSelection = { nodeId: string; revision: string; selector: string; label: string };
export type GenerationChange = { prop: string; from: string; val: string; label?: string; fromKey?: string; valueKey?: string };
export type GenerationTarget = { key: string; label: string; scope: 'page' | 'selection'; selection?: GenerationSelection; changes: GenerationChange[] };
export type GenerationTargetResult = { key: string; label: string; selector: string; selection?: GenerationSelection; status: 'passed' | 'failed' | 'manual'; checks: { prop: string; label: string; expected: string; actual?: string; status: 'passed' | 'failed' | 'manual'; detail?: string }[] };
export type GenerationRequest = {
  prompt: string; action: 'generate' | 'modify' | 'append' | 'regenerate'; scope: 'page' | 'selection';
  systemId: string; baseRevision: string; keepColors: boolean;
  selection?: { nodeId: string; revision: string; selector: string; label: string };
  /** Id of the component spec that covers this selection; the server resolves the rules itself. */
  componentSpec?: string;
  parentTaskId?: string;
  targets?: GenerationTarget[];
  reviewedOverlaps?: boolean;
};
export type GenerationCandidate = { summary: string; skipped?: SpecSkipped[]; shared?: string; code?: string; css?: string; replacement?: string; declarations?: Record<string, string>; patches?: { key: string; replacement: string; declarations?: Record<string, string> }[] };
export type GenerationTask = {
  schemaVersion: 2; id: string; createdAt: string; updatedAt: string;
  status: 'generating' | 'checking' | 'review' | 'applying' | 'applied' | 'reverted' | 'cancelled' | 'skipped' | 'failed';
  request: GenerationRequest; model: string; adapter: DesignSystemAdapter | null; sourceStamp: string;
  before: Record<string, string | null>; after?: Record<string, string | null>;
  baseline?: unknown; attempts: { summary?: string; files?: Record<string, string | null>; checks: GenerationCheck[] }[];
  checks: GenerationCheck[]; error?: string; previewUrl?: string; appliedRevision?: string;
  screenshots?: Record<string, string>; appliedChecks?: GenerationCheck[];
  candidateIndex?: ReturnType<typeof import('./source').publicIndex>;
  targets?: GenerationTarget[];
  candidateTargets?: GenerationTarget[];
  targetResults?: GenerationTargetResult[];
  shared?: SharedTaskInfo;
  componentSpec?: ComponentSpec;
  skipped?: SpecSkipped[];
};
