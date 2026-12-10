// Provider interfaces. Core code talks to speech and AI services only through
// these. Concrete implementations live in src/adapters/ and are picked by the
// STT_PROVIDER / LLM_PROVIDER config values.

export type Unsubscribe = () => void;

/** One piece of recognized speech. Interim segments may be replaced later. */
export interface TranscriptSegment {
  text: string;
  isFinal: boolean;
  /** Milliseconds since epoch (or since replay start) when the segment ended. */
  at: number;
}

export type SttState = 'idle' | 'starting' | 'listening' | 'error';

export interface SttProvider {
  readonly name: string;
  /** False when the current platform cannot run this provider. */
  isSupported(): boolean;
  start(): Promise<void>;
  stop(): void;
  onSegment(listener: (segment: TranscriptSegment) => void): Unsubscribe;
  onStateChange(listener: (state: SttState, detail?: string) => void): Unsubscribe;
}

export interface LlmRequest {
  system: string;
  user: string;
  /**
   * JSON Schema for the reply. Providers use their structured-output mode
   * when they have one, or plain JSON mode otherwise. null = free text.
   */
  jsonSchema: Record<string, unknown> | null;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
}

export interface LlmProvider {
  readonly name: string;
  /** Returns the raw model text. Throws on transport errors. */
  complete(request: LlmRequest): Promise<string>;
  /** Optional: load the model ahead of the first real call (local models take seconds to load). */
  warmUp?(): Promise<void>;
}

/** One search result from a stock-image service. All fields are untrusted. */
export interface ImageCandidate {
  /** Picture to show (a service thumbnail is fine: slides show it at about 500 px). */
  url: string;
  title: string;
  tags: readonly string[];
  creator: string;
  /** e.g. "CC BY 2.0" or "CC0". */
  license: string;
  /** Page of the original. */
  sourceUrl: string;
  width: number | null;
  height: number | null;
}

export interface ImageSearchProvider {
  readonly name: string;
  /** Results in the service's relevance order. Throws on transport errors. */
  search(query: string): Promise<ImageCandidate[]>;
}
