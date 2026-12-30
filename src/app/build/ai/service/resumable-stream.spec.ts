import {ResumableStreamClient, StreamResumeState, StreamResumeStore} from './resumable-stream';
import {SseMessageEvent} from '../model/chat.model';

function sseResponse(frames: {id?: number; event: string; data?: any; generationId?: string}[]): Response {
    const text = frames.map(f => {
        const body = {event: f.event, data: f.data, ...(f.generationId ? {generationId: f.generationId} : {})};
        return `${f.id !== undefined ? 'id: ' + f.id + '\n' : ''}data: ${JSON.stringify(body)}\n\n`;
    }).join('');
    const stream = new ReadableStream<Uint8Array>({
        start(controller) {
            controller.enqueue(new TextEncoder().encode(text));
            controller.close();
        }
    });
    return new Response(stream, {status: 200, headers: {'Content-Type': 'text/event-stream'}});
}

describe('ResumableStreamClient', () => {

    beforeEach(() => localStorage.clear());

    it('reconnects with exponential backoff and Last-Event-ID without gaps or duplicates', async () => {
        const delays: number[] = [];
        const calls: {url: string; headers: Record<string, string>}[] = [];
        const seen: number[] = [];
        const gens: string[] = [];
        let done = false;
        const fetcher = (async (input: any, init?: any) => {
            calls.push({url: String(input), headers: init?.headers || {}});
            if (calls.length === 1) {
                return sseResponse([
                    {id: 1, event: 'TOKEN', data: 'a', generationId: 'g1'},
                    {id: 2, event: 'TOKEN', data: 'b', generationId: 'g1'},
                    {id: 3, event: 'TOKEN', data: 'c', generationId: 'g1'}
                ]);
            }
            if (calls.length === 2) {
                // Simulate a dropped connection with no new events
                return sseResponse([]);
            }
            return sseResponse([
                {id: 2, event: 'TOKEN', data: 'b', generationId: 'g1'}, // overlap, deduplicated
                {id: 4, event: 'TOKEN', data: 'd', generationId: 'g1'},
                {id: 5, event: SseMessageEvent.DONE, data: null, generationId: 'g1'}
            ]);
        }) as typeof fetch;

        const client = new ResumableStreamClient({
            url: '/erupt-api/ai/chat/send?chatId=1',
            resumeUrl: (gid, seq) => `/erupt-api/ai/chat/resume?chatId=1&generationId=${gid}&lastSeq=${seq}`,
            chatId: 1,
            baseDelayMs: 500,
            maxDelayMs: 4000,
            fetcher,
            sleep: async (ms, signal) => {
                if (signal.aborted) throw new Error('aborted');
                delays.push(ms);
            },
            onMessage: (_msg, seq, gid) => {
                seen.push(seq);
                gens.push(gid || '');
            },
            onDone: () => done = true
        });
        client.start();
        await new Promise(resolve => setTimeout(resolve, 50));

        expect(done).toBe(true);
        expect(seen).toEqual([1, 2, 3, 4, 5]);
        expect(gens.every(g => g === 'g1')).toBe(true);
        expect(delays).toEqual([500, 1000]);
        expect(calls[1].url).toBe('/erupt-api/ai/chat/resume?chatId=1&generationId=g1&lastSeq=3');
        expect(calls[1].headers['Last-Event-ID']).toBe('3');
        expect(calls[2].url).toBe('/erupt-api/ai/chat/resume?chatId=1&generationId=g1&lastSeq=3');
        expect(StreamResumeStore.load(1)).toBeNull();
    });

    it('does not reconnect when the backend does not emit a generationId (legacy mode)', async () => {
        let calls = 0;
        let errors = 0;
        const fetcher = (async () => {
            calls++;
            return sseResponse([{id: 1, event: 'TOKEN', data: 'legacy'}]);
        }) as typeof fetch;
        const client = new ResumableStreamClient({
            url: '/erupt-api/ai/chat/send?chatId=2',
            resumeUrl: () => '/erupt-api/ai/chat/resume',
            chatId: 2,
            fetcher,
            onError: () => errors++
        });
        client.start();
        await new Promise(resolve => setTimeout(resolve, 50));

        expect(calls).toBe(1);
        expect(errors).toBe(1);
        expect(StreamResumeStore.load(2)).toBeNull();
    });

    it('stops after maxRetries and reports the error', async () => {
        const calls: string[] = [];
        let errors = 0;
        const fetcher = (async (input: any) => {
            calls.push(String(input));
            if (calls.length === 1) return sseResponse([{id: 1, event: 'TOKEN', data: 'a', generationId: 'g3'}]);
            return sseResponse([]);
        }) as typeof fetch;
        const client = new ResumableStreamClient({
            url: '/erupt-api/ai/chat/send?chatId=3',
            resumeUrl: (gid, seq) => `/resume?generationId=${gid}&lastSeq=${seq}`,
            chatId: 3,
            maxRetries: 2,
            fetcher,
            sleep: async () => undefined,
            onError: () => errors++
        });
        client.start();
        await new Promise(resolve => setTimeout(resolve, 50));

        expect(calls).toHaveLength(3);
        expect(errors).toBe(1);
        expect(StreamResumeStore.load(3)).not.toBeNull();
    });

    it('stops immediately on non-retryable 404 (expired generation)', async () => {
        let calls = 0;
        let errors = 0;
        const fetcher = (async (input: any) => {
            calls++;
            if (calls === 1) return sseResponse([{id: 1, event: 'TOKEN', data: 'a', generationId: 'g4'}]);
            return new Response(null, {status: 404});
        }) as typeof fetch;
        const client = new ResumableStreamClient({
            url: '/send',
            resumeUrl: () => '/resume',
            chatId: 4,
            maxRetries: 5,
            fetcher,
            sleep: async () => undefined,
            onError: () => errors++
        });
        client.start();
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(calls).toBe(2);
        expect(errors).toBe(1);
    });

    it('resumes from a persisted cursor after reload and applies only seq > lastSeq', async () => {
        const seen: number[] = [];
        const headers: Record<string, string>[] = [];
        const fetcher = (async (_input: any, init?: any) => {
            headers.push(init?.headers || {});
            return sseResponse([
                {id: 3, event: 'TOKEN', data: 'old', generationId: 'g5'},
                {id: 4, event: 'TOKEN', data: 'new', generationId: 'g5'},
                {id: 5, event: SseMessageEvent.DONE, data: null, generationId: 'g5'}
            ]);
        }) as typeof fetch;
        const client = new ResumableStreamClient({
            url: '/send',
            resumeUrl: (gid, seq) => `/resume?generationId=${gid}&lastSeq=${seq}`,
            chatId: 5,
            initialGenerationId: 'g5',
            initialLastSeq: 3,
            fetcher,
            onMessage: (_msg, seq) => seen.push(seq)
        });
        client.start();
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(seen).toEqual([4, 5]);
        expect(headers[0]['Last-Event-ID']).toBe('3');
    });
});

describe('StreamResumeStore', () => {

    beforeEach(() => localStorage.clear());

    it('saves, loads and clears per-chat cursors', () => {
        const state: StreamResumeState = {generationId: 'g1', chatId: 10, lastSeq: 7, updatedAt: Date.now()};
        StreamResumeStore.save(state);
        expect(StreamResumeStore.load(10)).toEqual(state);
        expect(StreamResumeStore.load(11)).toBeNull();
        StreamResumeStore.clear(10);
        expect(StreamResumeStore.load(10)).toBeNull();
    });

    it('drops cursors older than the cache TTL', () => {
        const state: StreamResumeState = {
            generationId: 'g1', chatId: 10, lastSeq: 7, updatedAt: Date.now() - 31 * 60 * 1000
        };
        StreamResumeStore.save(state);
        expect(StreamResumeStore.load(10)).toBeNull();
    });
});
