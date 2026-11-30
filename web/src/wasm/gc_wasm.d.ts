/* tslint:disable */
/* eslint-disable */

/**
 * Answer to a request: status, content type and body (JSON text or PDF bytes).
 */
export class Reply {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Body as bytes (a `Uint8Array` in JS): for PDFs.
     */
    readonly body: Uint8Array;
    readonly contentType: string;
    readonly status: number;
    /**
     * Body as text: for JSON.
     */
    readonly text: string;
}

export class WasmEngine {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * The worker failed or was cancelled: allow a new start.
     */
    exp_abort(): void;
    /**
     * Stores the experiment result produced by the worker (JSON text from [`run_experiment`]).
     */
    exp_finish(result_json: string): void;
    /**
     * Progress (0..1) reported by the experiment worker.
     */
    exp_progress(p: number): void;
    /**
     * Builds a fresh simulation (pre-simulates 00:00 → 13:40; tens of milliseconds).
     */
    constructor();
    /**
     * `method`: GET or POST. `url`: `/api/...` with an optional query. `body`: JSON text (may be empty).
     */
    request(method: string, url: string, body: string): Reply;
    /**
     * The current snapshot without advancing.
     */
    snapshot(): string;
    /**
     * Advances by `wall_ms` of real time (scaled by the session speed, nothing when paused) and returns the
     * new snapshot as JSON text.
     */
    tick(wall_ms: number): string;
}

/**
 * The CPU-heavy consensus experiment. Meant to run inside a Web Worker (it blocks for seconds).
 * `params_json` is the `params` object the engine returned when the experiment was started;
 * `progress` is called with a number between 0 and 1. Returns the result as JSON text.
 */
export function runExperiment(params_json: string, progress: Function): string;

export function start(): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_reply_free: (a: number, b: number) => void;
    readonly __wbg_wasmengine_free: (a: number, b: number) => void;
    readonly reply_body: (a: number) => [number, number];
    readonly reply_contentType: (a: number) => [number, number];
    readonly reply_status: (a: number) => number;
    readonly reply_text: (a: number) => [number, number];
    readonly runExperiment: (a: number, b: number, c: any) => [number, number, number, number];
    readonly start: () => void;
    readonly wasmengine_exp_abort: (a: number) => void;
    readonly wasmengine_exp_finish: (a: number, b: number, c: number) => [number, number];
    readonly wasmengine_exp_progress: (a: number, b: number) => void;
    readonly wasmengine_new: () => number;
    readonly wasmengine_request: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => number;
    readonly wasmengine_snapshot: (a: number) => [number, number];
    readonly wasmengine_tick: (a: number, b: number) => [number, number];
    readonly BrotliDecoderCreateInstance: (a: number, b: number, c: number) => number;
    readonly BrotliDecoderDecompress: (a: number, b: number, c: number, d: number) => number;
    readonly BrotliDecoderDecompressPrealloc: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => void;
    readonly BrotliDecoderDecompressStream: (a: number, b: number, c: number, d: number, e: number, f: number) => number;
    readonly BrotliDecoderDecompressStreaming: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly BrotliDecoderDecompressWithReturnInfo: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly BrotliDecoderDestroyInstance: (a: number) => void;
    readonly BrotliDecoderErrorString: (a: number) => number;
    readonly BrotliDecoderFreeU8: (a: number, b: number, c: number) => void;
    readonly BrotliDecoderFreeUsize: (a: number, b: number, c: number) => void;
    readonly BrotliDecoderGetErrorCode: (a: number) => number;
    readonly BrotliDecoderGetErrorString: (a: number) => number;
    readonly BrotliDecoderHasMoreOutput: (a: number) => number;
    readonly BrotliDecoderIsFinished: (a: number) => number;
    readonly BrotliDecoderIsUsed: (a: number) => number;
    readonly BrotliDecoderMallocU8: (a: number, b: number) => number;
    readonly BrotliDecoderMallocUsize: (a: number, b: number) => number;
    readonly BrotliDecoderSetParameter: (a: number, b: number, c: number) => void;
    readonly BrotliDecoderTakeOutput: (a: number, b: number) => number;
    readonly BrotliDecoderVersion: () => number;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
