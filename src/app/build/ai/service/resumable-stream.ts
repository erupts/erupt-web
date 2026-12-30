import {SseMessage, SseMessageEvent} from '../model/chat.model';

/**
 * Persisted cursor for an unfinished generation, used to resume after a page reload.
 * Kept in localStorage so a refresh on the same browser can call /ai/chat/resume.
 */
export interface StreamResumeState {
    generationId: string;
    chatId: number;
    lastSeq: number;
    updatedAt: number;
}

const STORAGE_KEY = 'ai-chat-stream-resume';
/** Aligned with the backend's default eventCacheTtl (30 minutes) */
export const STREAM_RESUME_TTL_MS = 30 * 60 * 1000;
const MAX_STATES = 20;

export class StreamResumeStore {

    static load(chatId: number): StreamResumeState | null {
        const all = StreamResumeStore.readAll();
        const state = all[String(chatId)];
        if (!state || !state.generationId) return null;
        if (Date.now() - state.updatedAt >= STREAM_RESUME_TTL_MS || state.updatedAt > Date.now() + 60_000) {
            StreamResumeStore.clear(chatId, state.generationId);
            return null;
        }
        return state;
    }

    static save(state: StreamResumeState): void {
        const all = StreamResumeStore.readAll();
        const existing = all[String(state.chatId)];
        // Monotonic across tabs sharing localStorage: a slower tab must never roll back
        // a higher cursor of the same generation. A new generationId may supersede it.
        if (existing && existing.generationId === state.generationId) {
            if (existing.lastSeq > state.lastSeq) return;
            if (existing.lastSeq === state.lastSeq && existing.updatedAt >= state.updatedAt) return;
        }
        all[String(state.chatId)] = state;
        const entries = Object.entries(all)
            .filter(([key, value]) => value && value.generationId && Date.now() - value.updatedAt < STREAM_RESUME_TTL_MS)
            .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
            .slice(0, MAX_STATES);
        StreamResumeStore.writeAll(Object.fromEntries(entries));
    }

    /** Clears the cursor only when no generationId is given or it matches the stored one. */
    static clear(chatId: number, generationId?: string): void {
        const all = StreamResumeStore.readAll();
        const existing = all[String(chatId)];
        if (!existing) return;
        if (generationId && existing.generationId !== generationId) return;
        delete all[String(chatId)];
        StreamResumeStore.writeAll(all);
    }

    private static readAll(): Record<string, StreamResumeState> {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
        } catch {
            return {};
        }
    }

    private static writeAll(all: Record<string, StreamResumeState>): void {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
        } catch {
            // storage disabled or full: resume-after-reload degrades gracefully
        }
    }
}

export interface ResumableStreamOptions {
    /** Initial /ai/chat/send URL (already includes auth token and query params) */
    url: string;
    /** Builds the /ai/chat/resume URL for a given generationId and lastSeq */
    resumeUrl: (generationId: string, lastSeq: number) => string;
    chatId: number;
    headers?: Record<string, string>;
    /** Called for every new, in-order SSE event */
    onMessage?: (message: SseMessage, seq: number, generationId: string | null) => void;
    onDone?: () => void;
    /** Called only when the stream cannot be resumed (legacy mode or retries exhausted) */
    onError?: (reason: string) => void;
    /** Start from an existing persisted generation (page reload recovery) */
    initialGenerationId?: string | null;
    initialLastSeq?: number;
    maxRetries?: number;
    maxRetryDurationMs?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    /** Injectable for deterministic tests */
    fetcher?: typeof fetch;
    sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

class NonRetryableError extends Error {
}

/** A missing seq range cannot be repaired by reconnecting; the client must reset its cursor. */
class StreamGapError extends NonRetryableError {
}

/**
 * Fetch-based SSE reader with Last-Event-ID reconnect for resumable streams.
 *
 * <p>When the backend emits a generationId (erupt.ai.resumable-stream=true), a dropped
 * connection is retried with exponential backoff against /ai/chat/resume using the last
 * received seq; events are deduplicated by strictly increasing seq. A backend without
 * generationId (legacy mode) never reconnects and reports the error immediately.
 */
export class ResumableStreamClient {

    static readonly DEFAULT_MAX_RETRIES = 8;
    static readonly DEFAULT_MAX_RETRY_DURATION_MS = 60_000;
    static readonly DEFAULT_BASE_DELAY_MS = 500;
    static readonly DEFAULT_MAX_DELAY_MS = 10_000;

    private readonly options: ResumableStreamOptions;
    private readonly fetcher: typeof fetch;
    private readonly sleep: (ms: number, signal: AbortSignal) => Promise<void>;
    private readonly controller = new AbortController();
    private readonly maxRetries: number;
    private readonly maxRetryDurationMs: number;
    private readonly baseDelayMs: number;
    private readonly maxDelayMs: number;
    /** EventSource-compatible callbacks so callers can swap new EventSource(url) with this client */
    onmessage: ((event: {data: string; lastEventId: string}) => void) | null = null;
    onerror: ((event?: unknown) => void) | null = null;
    onopen: ((event?: unknown) => void) | null = null;
    private aborted = false;
    private done = false;
    private generationId: string | null;
    private lastSeq: number;

    constructor(options: ResumableStreamOptions) {
        this.options = options;
        this.fetcher = options.fetcher || ((input, init) => fetch(input, init));
        this.sleep = options.sleep || ((ms, signal) => new Promise<void>((resolve, reject) => {
            if (signal.aborted) {
                reject(new DOMException('Aborted', 'AbortError'));
                return;
            }
            const timer = setTimeout(() => {
                signal.removeEventListener('abort', onAbort);
                resolve();
            }, ms);
            const onAbort = () => {
                clearTimeout(timer);
                reject(new DOMException('Aborted', 'AbortError'));
            };
            signal.addEventListener('abort', onAbort, {once: true});
        }));
        this.maxRetries = options.maxRetries ?? ResumableStreamClient.DEFAULT_MAX_RETRIES;
        this.maxRetryDurationMs = options.maxRetryDurationMs ?? ResumableStreamClient.DEFAULT_MAX_RETRY_DURATION_MS;
        this.baseDelayMs = options.baseDelayMs ?? ResumableStreamClient.DEFAULT_BASE_DELAY_MS;
        this.maxDelayMs = options.maxDelayMs ?? ResumableStreamClient.DEFAULT_MAX_DELAY_MS;
        this.generationId = options.initialGenerationId ?? null;
        this.lastSeq = options.initialLastSeq ?? 0;
    }

    /** Aborts the current HTTP stream and stops all reconnect attempts. */
    abort(): void {
        this.aborted = true;
        this.controller.abort();
    }

    /** EventSource-compatible close(), used by callers that manage a connection lifecycle. */
    close(): void {
        this.abort();
    }

    start(): void {
        const resume = !!this.generationId;
        void this.run(resume ? this.options.resumeUrl(this.generationId!, this.lastSeq) : this.options.url, resume);
    }

    private async run(initialUrl: string, initialResume: boolean): Promise<void> {
        const startedAt = Date.now();
        let attempt = 0;
        let url = initialUrl;
        let isResume = initialResume;
        while (!this.aborted && !this.done) {
            try {
                const headers: Record<string, string> = {
                    Accept: 'text/event-stream',
                    ...(this.options.headers || {})
                };
                if (isResume && this.lastSeq > 0) headers['Last-Event-ID'] = String(this.lastSeq);
                const response = await this.fetcher(url, {
                    method: 'GET',
                    headers,
                    signal: this.controller.signal
                });
                if (!response.ok) {
                    // 400/401/403/404 are deterministic (expired generation, auth, invalid cursor)
                    if (response.status >= 400 && response.status < 500 && response.status !== 429) {
                        throw new NonRetryableError('HTTP ' + response.status);
                    }
                    throw new Error('HTTP ' + response.status);
                }
                this.onopen?.();
                await this.consume(response);
                if (!this.done) throw new Error('Stream closed before DONE');
            } catch (e: any) {
                if (this.aborted || this.done) return;
                const reason = e?.message || String(e);
                // Backend 404 = expired generation or MAXLEN-trimmed cursor gap: reset the
                // persisted cursor so a page reload does not hit the same 404 forever.
                if (e instanceof StreamGapError
                    || (e instanceof NonRetryableError && reason === 'HTTP 404')) {
                    if (this.generationId) StreamResumeStore.clear(this.options.chatId, this.generationId);
                }
                // Legacy backend (no generationId) must keep the old non-reconnecting behavior.
                if (!this.generationId || e instanceof NonRetryableError) {
                    this.options.onError?.(reason);
                    this.onerror?.();
                    return;
                }
                if (attempt >= this.maxRetries || Date.now() - startedAt >= this.maxRetryDurationMs) {
                    this.options.onError?.(reason);
                    this.onerror?.();
                    return;
                }
                const delay = Math.min(this.maxDelayMs, this.baseDelayMs * Math.pow(2, attempt));
                try {
                    await this.sleep(delay, this.controller.signal);
                } catch {
                    return;
                }
                if (this.aborted || this.done) return;
                attempt++;
                isResume = true;
                url = this.options.resumeUrl(this.generationId, this.lastSeq);
            }
        }
    }

    private async consume(response: Response): Promise<void> {
        const reader = response.body?.getReader();
        if (!reader) throw new Error('Stream body unavailable');
        const decoder = new TextDecoder();
        let buffer = '';
        try {
            while (!this.aborted) {
                const {done, value} = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, {stream: true}).replace(/\r\n/g, '\n');
                let boundary: number;
                while ((boundary = buffer.indexOf('\n\n')) !== -1) {
                    const frame = buffer.slice(0, boundary);
                    buffer = buffer.slice(boundary + 2);
                    if (this.handleFrame(frame)) {
                        await reader.cancel().catch(() => undefined);
                        return;
                    }
                }
            }
            buffer += decoder.decode().replace(/\r\n/g, '\n');
            if (buffer.trim()) this.handleFrame(buffer);
        } catch (e) {
            await reader.cancel().catch(() => undefined);
            throw e;
        } finally {
            reader.releaseLock();
        }
    }

    /** Returns true when the DONE terminal has been handled. */
    private handleFrame(frame: string): boolean {
        let id: string | null = null;
        let dataLine = '';
        for (const line of frame.split('\n')) {
            if (line.startsWith('id:')) id = line.slice(3).trim();
            else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) return false;
        let parsed: SseMessage;
        try {
            parsed = JSON.parse(dataLine) as SseMessage;
        } catch {
            return false;
        }
        const seq = id !== null && /^\d+$/.test(id) ? Number(id) : -1;
        // Strictly increasing seq deduplicates replay/live overlap and resume retries.
        if (seq >= 0 && seq <= this.lastSeq) return false;
        const genId = (parsed as any).generationId || this.generationId;
        if (genId && genId !== this.generationId) {
            this.generationId = genId;
        }
        // A gap in a known generation means cached events were trimmed; reset instead of
        // silently displaying a partial reply. Legacy frames without seq are unaffected.
        if (seq >= 0 && this.generationId && seq > this.lastSeq + 1) {
            throw new StreamGapError(`Stream gap detected: expected seq <= ${this.lastSeq + 1}, got ${seq}`);
        }
        // Consume first: if a callback throws, lastSeq stays put so reconnect replays this seq.
        this.options.onMessage?.(parsed, seq, this.generationId);
        this.onmessage?.({data: dataLine, lastEventId: id ?? ''});
        if (seq >= 0) this.lastSeq = seq;
        if (this.generationId && seq > 0) {
            StreamResumeStore.save({
                generationId: this.generationId,
                chatId: this.options.chatId,
                lastSeq: this.lastSeq,
                updatedAt: Date.now()
            });
        }
        if (parsed.event === SseMessageEvent.DONE) {
            this.done = true;
            StreamResumeStore.clear(this.options.chatId, this.generationId ?? undefined);
            this.options.onDone?.();
            return true;
        }
        return false;
    }
}
