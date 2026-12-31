import {AI_ICON} from "@shared/util/ai-icon";
import {
    AfterViewChecked,
    ChangeDetectorRef,
    Component,
    ElementRef,
    Inject,
    Input,
    NgZone,
    OnDestroy,
    OnInit,
    TemplateRef,
    ViewChild,
    inject
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ClipboardService} from '@shared/service/clipboard.service';
import {SharedModule} from '@shared/shared.module';
import {AiConversationsComponent} from '../ai-conversations/ai-conversations.component';
import {ActivatedRoute, Router} from '@angular/router';
import {DA_SERVICE_TOKEN, ITokenService} from '@delon/auth';
import {Subject} from 'rxjs';
import {throttleTime} from 'rxjs/operators';
import {ChatApiService} from '../../service/chat-api.service';
import {MarkdownService} from '../../service/markdown.service';
import {Agent, AskedChange, ChangeAction, ChangeConfirm, Chat, ChatMessage, ConfirmAnswer, Llm, SseMessage, SseMessageEvent} from '../../model/chat.model';
import {NzModalService} from 'ng-zorro-antd/modal';
import {NzMessageService} from 'ng-zorro-antd/message';
import {NzImageService} from 'ng-zorro-antd/image';
import {RestPath} from "../../../erupt/model/erupt.enum";
import {DataService} from "@shared/service/data.service";
import {SettingsService} from "@delon/theme";
import {I18NService} from '@core';

/** Number of items per page in the chat list */
const CHAT_PAGE_SIZE = 20;

/** Cache of ongoing SSE state for each chat session */
interface ChatSseState {
    chatId: number;
    eventSource: EventSource;
    /** Accumulated markdown text for the current token segment */
    accumulatedMarkdown: string;
    /** Reference to the message object being streamed (always holds the latest content, appended to the list when switching back) */
    streamingMsg: ChatMessage;
    /** Frozen end position in the accumulated markdown (position after the last complete code block) */
    frozenEndPos: number;
    /** Render debounce timer to prevent page freeze from high-frequency tokens */
    renderTimer: ReturnType<typeof setTimeout> | null;
    /** Previous SSE event type, used to detect call/token transitions */
    lastEventType: 'call' | 'token' | null;
    /** Previous call name; duplicates with the same name are deduplicated and not rendered */
    lastCallName: string;
}
/** Characters that take no room or turn the order of the text around: what is agreed to must read as it is */
const UNSEEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]|\r(?!\n)/g;
const seen = (char: string) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0');
/** The mark of a tool call in the text, up to where its class ends */
const CALL_BLOCK = '<div class="call-block-inline';
/** ... of the one call the user is being asked about */
const ASKED = ' is-asked">';
/** Rows named when a change is asked about */
const ASKED_ROWS = 3;
/** One change may take the place of another under the pointer: a double click must not agree to it unread */
const ASKED_LOCK_MS = 800;
/** Buffer in px for considering the message area "at the bottom": auto-scroll to bottom only when the user is within this range */
const BUBBLES_BOTTOM_BUFFER_PX = 300;

@Component({
    standalone: true,
    selector: 'erupt-ai-chat',
    templateUrl: './ai-chat.component.html',
    styleUrls: ['./ai-chat.component.less'],
    imports: [SharedModule, AiConversationsComponent],
    providers: [ChatApiService, MarkdownService, NzImageService]
})
export class AiChatComponent implements OnInit, OnDestroy, AfterViewChecked {

    private clipboard = inject(ClipboardService);
    readonly AI_ICON = AI_ICON;

    @Input() collapseSidebar = false;

    @Input() embedded = false;

    // when set, a drawer header (icon, title, close) is drawn above the chat, in place of the drawer's own
    @Input() drawerTitle: string;

    @Input() context = '';

    // What the context is about (a menu, a dashboard), shown above the input so the user knows the
    // AI is answering with the page in mind; the context itself stays out of sight
    @Input() contextName = '';

    @ViewChild('bubblesRef') bubblesRef!: ElementRef<HTMLDivElement>;
    @ViewChild('renameModalTpl') renameModalTpl!: TemplateRef<unknown>;
    @ViewChild('textareaRef') textareaRef!: ElementRef<HTMLTextAreaElement>;
    @ViewChild('senderWrapRef') senderWrapRef!: ElementRef<HTMLDivElement>;
    @ViewChild('imageInputRef') imageInputRef!: ElementRef<HTMLInputElement>;

    chats: Chat[] = [];
    agents: Agent[] = [];
    /** Enabled models; the picker is shown only when there is more than one */
    llms: Llm[] = [];
    messages: ChatMessage[] = [];
    selectChat: number | null = null;
    /** Selected agent id, bound to the dropdown; use get selectAgent() to retrieve the full object when sending */
    selectAgentId: number | null = null;
    /** Selected model id; preset by the llm query param, otherwise the default model */
    selectLlmId: number | null = null;
    /** True when the model is pinned via the llm query param (model test): the picker is hidden */
    private fixedLlm = false;
    content = '';
    /** Images attached to the next message; uploaded immediately on pick/paste */
    pendingImages: { path: string; url: string }[] = [];
    /** Number of image uploads in flight; sending is blocked until it drops to 0 */
    uploadingImageCount = 0;
    /** Input history */
    private inputHistory: string[] = [];
    private historyIndex = -1;
    private historyDraft = '';
    sending = false;
    sendDisabled = false;
    messagePage = 1;
    loadingMoreMessages = false;
    hasMoreMessages = true;
    /** Chat list pagination: current page (1-based) */
    chatPage = 1;
    /** Whether there are more chats to load */
    hasMoreChats = true;
    /** Whether more chats are currently being loaded */
    loadingMoreChats = false;
    /** Whether the chat list is loading (first screen) */
    loadingChats = false;
    /** Whether the message list is loading (first screen after selecting a chat) */
    loadingMessages = false;
    /** Whether automatic tool call is enabled */
    autoToolCall = true;
    /** Whether fullscreen mode is active */
    fullscreen = false;
    private static readonly LAYOUT_KEY = 'ai-chat-layout';
    private static readonly layoutStorage = JSON.parse(localStorage.getItem(AiChatComponent.LAYOUT_KEY) || '{}');
    private saveLayout(): void {
        localStorage.setItem(AiChatComponent.LAYOUT_KEY, JSON.stringify({
            sidebarCollapsed: this.sidebarCollapsed,
            sidebarWidth: this.sidebarWidth,
            senderWrapHeight: this.senderWrapHeight,
            wideMode: this.wideMode
        }));
    }
    /** Message area wide mode (true = full width, false = fixed max width) */
    wideMode = AiChatComponent.layoutStorage.wideMode !== false;
    /** Whether the sidebar is collapsed */
    sidebarCollapsed = !!AiChatComponent.layoutStorage.sidebarCollapsed;
    /** Sidebar width (px) */
    sidebarWidth: number = AiChatComponent.layoutStorage.sidebarWidth || 220;
    /** Input area height (px), null means auto */
    senderWrapHeight: number | null = AiChatComponent.layoutStorage.senderWrapHeight || null;
    /** Whether to show the "scroll to bottom" button */
    showScrollToBottom = false;
    /** Whether streaming output is in progress (used to display the cursor at the end, shares lifecycle with eventSource) */
    streaming = false;
    /** Input value in the rename modal */
    renameTitle = '';
    /** Chat id of the current rename operation, used in nzOnOk */
    private renameChatId: number | null = null;
    /** Running SSE state for each chat, keyed by chatId */
    private pendingSse = new Map<number, ChatSseState>();
    private scrollSubject = new Subject<void>();
    private speakingMessage: ChatMessage | null = null;

    get selectedChat(): Chat | undefined {
        return this.chats.find(c => c.id === this.selectChat);
    }

    get selectedAgent(): Agent | undefined {
        return this.agents.find(a => a.id === this.selectAgentId);
    }

    constructor(
        protected settingsService: SettingsService,
        private chatApi: ChatApiService,
        // Constructing DataService seeds its static tokenService, which the static
        // previewAttachment helper (used for image URLs) depends on
        private dataService: DataService,
        private markdown: MarkdownService,
        @Inject(DA_SERVICE_TOKEN) private tokenService: ITokenService,
        private modal: NzModalService,
        private message: NzMessageService,
        private imageService: NzImageService,
        private ngZone: NgZone,
        private cdr: ChangeDetectorRef,
        private route: ActivatedRoute,
        private router: Router,
        private i18n: I18NService
    ) {
        this.selectLlmId = +this.route.snapshot.queryParams['llm'] || null;
        this.fixedLlm = this.selectLlmId != null;
        // when embedded the drawer/modal host is OnPush, which gates this subtree from
        // zone-driven global change detection; run a local check per turn instead, the
        // same treatment it gets under the Default-strategy ancestors of the routed page
        this.ngZone.onMicrotaskEmpty.pipe(takeUntilDestroyed()).subscribe(() => {
            if (this.embedded) this.cdr.detectChanges();
        });
    }

    ngOnInit(): void {
        if (this.collapseSidebar) this.sidebarCollapsed = true;
        if (this.embedded) {
            // a drawer/modal host is narrow already: use the full width and hide the sidebar
            this.wideMode = true;
            this.sidebarCollapsed = true;
        }
        this.markdown.warmup();
        // ?q= (the home page's prompt box) starts a fresh conversation with that question; the
        // parameter is dropped from the URL at once so a reload does not ask it again
        const ask = (this.route.snapshot.queryParams['q'] || '').trim();
        if (ask && !this.embedded) {
            this.fetchChats(true, () => {
                this.createConversation();
                this.send(ask);
            });
            this.router.navigate([], {relativeTo: this.route, queryParams: {q: null}, queryParamsHandling: 'merge', replaceUrl: true}).then();
        } else {
            this.fetchChats();
        }
        this.chatApi.agents().subscribe(res => {
            this.agents = res.data;
        });
        // With a pinned model (?llm=, model test) the picker is hidden, no need to fetch
        if (!this.fixedLlm) {
            this.chatApi.llms().subscribe(res => {
                this.llms = res.data || [];
                this.selectLlmId = (this.llms.find(l => l.defaultLLM) ?? this.llms[0])?.id ?? null;
            });
        }
        this.scrollSubject.pipe(throttleTime(50)).subscribe(() => {
            if (this.isBubblesNearBottom()) {
                this.scrollBubblesToBottom();
            }
        });
    }

    ngOnDestroy(): void {
        this.pendingSse.forEach(s => s.eventSource.close());
        this.pendingSse.clear();
        this.scrollSubject.complete();
        speechSynthesis.cancel();
    }

    ngAfterViewChecked(): void {
        if (this.streaming) return;
        const el = this.bubblesRef?.nativeElement;
        if (el) {
            const nodes = el.querySelectorAll('.mermaid:not([data-processed])');
            if (nodes.length > 0) {
                this.markdown.runMermaid(el).then();
            }
            const echartsNodes = el.querySelectorAll('.echarts-block:not([data-processed])');
            if (echartsNodes.length > 0) {
                this.markdown.runEcharts(el).then();
            }
        }
    }

    createConversation(): void {
        this.messages = [];
        this.selectChat = null;
        this.sending = false;
        this.sendDisabled = false;
        this.streaming = false;
    }

    /** Fetch the chat list: when reset is true, re-fetch from the first page and select the first item */
    fetchChats(reset = true, after?: () => void): void {
        if (reset) {
            this.chatPage = 1;
            this.hasMoreChats = true;
            this.loadingChats = true;
        }
        const page = this.chatPage;
        const size = CHAT_PAGE_SIZE;
        this.chatApi.chats(page, size).subscribe({
            next: res => {
                const pageData = res.data;
                const list = pageData?.list ?? [];
                const total = pageData?.total ?? 0;
                if (reset) {
                    this.loadingChats = false;
                    this.chats = list;
                    if (list.length) {
                        this.selectChat = list[0].id;
                        this.onSelectChat(list[0].id, after);
                    } else {
                        this.clearStatus();
                        after?.();
                    }
                } else {
                    this.chats = this.chats.concat(list);
                }
                this.hasMoreChats = this.chats.length < total;
                if (!reset) {
                    after?.();
                }
            },
            error: () => {
                if (reset) {
                    this.loadingChats = false;
                    this.chats = [];
                    this.clearStatus();
                }
                after?.();
            }
        });
    }

    /** Chat list scroll: load the next page when reaching the bottom */
    loadMoreChats(): void {
        if (this.loadingMoreChats || !this.hasMoreChats) return;
        this.loadingMoreChats = true;
        this.chatPage += 1;
        this.chatApi.chats(this.chatPage, CHAT_PAGE_SIZE).subscribe({
            next: res => {
                const pageData = res.data;
                const list = pageData?.list ?? [];
                const total = pageData?.total ?? 0;
                this.chats = this.chats.concat(list);
                this.hasMoreChats = this.chats.length < total;
            },
            complete: () => {
                this.loadingMoreChats = false;
            }
        });
    }

    clearStatus(): void {
        this.selectChat = null;
        this.sending = false;
        this.sendDisabled = false;
        this.streaming = false;
        this.messagePage = 1;
        this.hasMoreMessages = true;
        this.messages = [];
    }

    onSelectChat(chatId: number, after?: () => void): void {
        // in embedded mode the sidebar overlays the chat, so close it once a conversation is picked
        if (this.embedded) {
            this.sidebarCollapsed = true;
        }
        // reset UI state (without closing SSE connections of other chats)
        this.selectChat = chatId;
        this.sending = false;
        this.streaming = false;
        this.sendDisabled = false;
        this.messagePage = 1;
        this.hasMoreMessages = true;
        this.messages = [];

        // always fetch persisted messages from the backend; after fetching, append streaming message if SSE is still running
        this.fetchMessages(chatId, true, () => {
            const pending = this.pendingSse.get(chatId);
            if (pending) {
                // SSE not yet finished: append the continuously updating streamingMsg to the end of the list
                this.messages.push(pending.streamingMsg);
                this.streaming = true;
                this.sendDisabled = true;
                this.scrollBubblesToBottom();
            }
            after?.();
        });
    }

    fetchMessages(chatId: number, toBottom: boolean, after?: () => void): void {
        const isFirstPage = this.messagePage === 1;
        if (isFirstPage) this.loadingMessages = true;
        this.loadingMoreMessages = true;
        this.chatApi.messages(chatId, 20, this.messagePage).subscribe({
            next: res => {
                const list = (res.data || []).slice().reverse();
                if (isFirstPage) {
                    this.messages = list;
                    this.loadingMessages = false;
                } else {
                    this.messages = list.concat(this.messages);
                }
                this.hasMoreMessages = (res.data?.length ?? 0) === 20;
                after?.();
                if (toBottom) {
                    setTimeout(() => this.scrollBubblesToBottom(), 100);
                }
            },
            error: err => {
                if (isFirstPage) this.loadingMessages = false;
                const msg = err?.message || err?.data || String(err);
                this.messages.push({
                    content: msg,
                    senderType: 'MODEL',
                    id: 0,
                    loading: false
                });
            },
            complete: () => {
                this.loadingMoreMessages = false;
            }
        });
    }

    send(message: string): void {
        message = message ?? '';
        const images = this.pendingImages.map(i => i.path);
        if (!message.trim() && !images.length) return;
        if (this.uploadingImageCount > 0) return;
        if (message.trim()) {
            this.inputHistory.push(message.trim());
            this.historyIndex = -1;
        }
        const doStart = (chatId: number, awaitTitle = false) => {
            this.sending = true;
            this.content = '';
            this.pendingImages = [];
            this.messages.push({
                id: Math.random(),
                senderType: 'USER',
                content: message,
                images: images.length ? JSON.stringify(images) : undefined,
                loading: false
            } as ChatMessage);
            this.messages.push({
                id: Math.random(),
                senderType: 'MODEL',
                content: '',
                loading: true
            } as ChatMessage);
            setTimeout(() => this.scrollBubblesToBottom(), 10);
            this.openSse(chatId, message, images, awaitTitle);
        };

        if (this.selectChat == null) {
            const title = message.trim() || this.i18n.fanyi('ai.chat.image_message');
            this.chatApi.createChat(title).subscribe({
                next: res => {
                    this.fetchChats(true, () => doStart(res.data, !!message.trim()));
                }
            });
        } else {
            doStart(this.selectChat);
        }
    }

    /** Open an SSE connection and listen for streaming events; supports background operation, caching continues after switching chats */
    private openSse(chatId: number, message: string, images?: string[], awaitTitle = false): void {
        // if this chat already has an SSE connection (e.g. regenerating), close the old one first
        const existing = this.pendingSse.get(chatId);
        if (existing) {
            existing.eventSource.close();
            this.setAsked(existing, undefined);
            this.pendingSse.delete(chatId);
        }

        const streamingMsg = this.messages[this.messages.length - 1];
        const state: ChatSseState = {
            chatId,
            eventSource: null!,
            accumulatedMarkdown: '',
            streamingMsg,
            frozenEndPos: 0,
            renderTimer: null,
            lastEventType: null,
            lastCallName: ''
        };

        const token = this.tokenService.get()?.token || '';
        const contextParam = this.context ? `&contextPrompt=${encodeURIComponent(this.context)}` : '';
        const imagesParam = images?.length ? `&images=${encodeURIComponent(JSON.stringify(images))}` : '';
        const url = RestPath.erupt + `/ai/chat/send?chatId=${chatId}&message=${encodeURIComponent(message)}&_token=${encodeURIComponent(token)}&agentId=${this.selectAgentId ?? ''}&llmId=${this.selectLlmId ?? ''}&autoToolCall=${this.autoToolCall}&_lang=${encodeURIComponent(this.i18n.currentLang || '')}${contextParam}${imagesParam}${DataService.scopeParam()}`;
        state.eventSource = new EventSource(url);
        this.pendingSse.set(chatId, state);
        this.streaming = true;

        const isActive = () => this.selectChat === chatId;
        let done = false;

        state.eventSource.onmessage = (event) => {
            const data: SseMessage = JSON.parse(event.data);

            if (data.event === SseMessageEvent.TOKEN) {
                if (!data.data) return;
                const msg = state.streamingMsg;

                state.lastEventType = 'token';
                state.accumulatedMarkdown += data.data;

                if (msg.loading) {
                    msg.loading = false;
                    if (isActive()) this.ngZone.run(() => {});
                }

                if (state.renderTimer !== null) clearTimeout(state.renderTimer);
                state.renderTimer = setTimeout(() => {
                    state.renderTimer = null;

                    const codeBlockRe = /```(?:echarts|mermaid)[\s\S]*?```/g;
                    let newFrozenEnd = 0;
                    let m: RegExpExecArray | null;
                    while ((m = codeBlockRe.exec(state.accumulatedMarkdown)) !== null) {
                        newFrozenEnd = m.index + m[0].length;
                    }

                    const hasNewSegment = newFrozenEnd > state.frozenEndPos;
                    const segmentMd = hasNewSegment
                        ? state.accumulatedMarkdown.slice(state.frozenEndPos, newFrozenEnd) : null;
                    const tailMd = state.accumulatedMarkdown.slice(newFrozenEnd || state.frozenEndPos);
                    // snapshot the current value to prevent it from being cleared by a CALL event before the Promise callback runs
                    const contentSnapshot = state.accumulatedMarkdown;

                    const tasks: Promise<string>[] = [this.markdown.render(tailMd)];
                    if (segmentMd !== null) tasks.unshift(this.markdown.render(segmentMd));

                    Promise.all(tasks).then(([r0, r1]) => {
                        const segmentHtml = segmentMd !== null ? r0 : null;
                        const tailHtml = segmentMd !== null ? r1 : r0;

                        msg.streamingTick = (msg.streamingTick ?? 0) + 1;
                        msg.contentHtml = tailHtml;
                        msg.content = contentSnapshot;
                        if (segmentHtml !== null) {
                            msg.frozenSegments = [...(msg.frozenSegments ?? []), segmentHtml];
                            state.frozenEndPos = newFrozenEnd;
                        }

                        if (isActive()) {
                            this.ngZone.run(() => {
                                this.sending = false;
                                this.sendDisabled = true;
                                this.scrollSubject.next();
                                if (segmentHtml !== null) {
                                    setTimeout(() => {
                                        const el = this.bubblesRef?.nativeElement;
                                        if (!el) return;
                                        if (el.querySelector('.mermaid:not([data-processed])')) this.markdown.runMermaid(el).then();
                                        if (el.querySelector('.echarts-block:not([data-processed])')) this.markdown.runEcharts(el).then();
                                    }, 0);
                                }
                            });
                        }
                    });
                }, 30);

            } else if (data.event === SseMessageEvent.CALL) {
                if (!data.data) return;
                const msg = state.streamingMsg;
                // deduplicate calls with the same name
                if (data.data === state.lastCallName) return;
                state.lastCallName = data.data;
                state.lastEventType = 'call';

                if (state.renderTimer !== null) { clearTimeout(state.renderTimer); state.renderTimer = null; }

                // inject call block HTML directly into accumulatedMarkdown to render in the same stream as tokens
                state.accumulatedMarkdown += '\n\n' + this.callBlockHtml(data.data) + '\n\n';

                if (msg.loading) {
                    msg.loading = false;
                    if (isActive()) this.ngZone.run(() => {});
                }

                const contentSnapshot = state.accumulatedMarkdown;
                const tailMd = state.accumulatedMarkdown.slice(state.frozenEndPos);
                this.markdown.render(tailMd).then(html => {
                    msg.contentHtml = html;
                    msg.content = contentSnapshot;
                    if (isActive()) this.ngZone.run(() => this.scrollSubject.next());
                });

            } else if (data.event === SseMessageEvent.CONFIRM) {
                const confirm: ChangeConfirm = JSON.parse(data.data, (_, it) => typeof it === 'string' ? it.replace(UNSEEN, seen) : it);
                if (state.renderTimer !== null) { clearTimeout(state.renderTimer); state.renderTimer = null; }
                this.ngZone.run(() => {
                    this.markAsked(state, confirm.tool);
                    const asked: AskedChange = {...this.askedChange(confirm), locked: true};
                    this.setAsked(state, asked);
                    setTimeout(() => asked.locked = false, ASKED_LOCK_MS);
                    // the reply waits for it, wherever the page is scrolled to
                    if (isActive()) setTimeout(() => this.scrollBubblesToBottom(), 10);
                    else this.message.info(this.i18n.fanyi('ai.confirm.elsewhere').replace('{0}', () => this.chats.find(it => it.id === chatId)?.title ?? ''));
                });
            } else if (data.event === SseMessageEvent.CONFIRMED) {
                this.ngZone.run(() => this.closeConfirm(state, data.data));
                // the next call of the same tool is another one
                state.lastCallName = '';
            } else if (data.event === SseMessageEvent.TITLE) {
                // generated in the background from the first message; may arrive during or right after the reply
                const chat = this.chats.find(c => c.id === chatId);
                if (chat && data.data) this.ngZone.run(() => chat.title = data.data);
                awaitTitle = false;
                if (done) state.eventSource.close();
            } else if (data.event === SseMessageEvent.DONE) {
                done = true;
                if (state.renderTimer !== null) { clearTimeout(state.renderTimer); state.renderTimer = null; }
                const finalize = async () => {
                    const tokenHtml = await this.markdown.render(state.accumulatedMarkdown);
                    const frozen = state.streamingMsg.frozenSegments ?? [];
                    state.streamingMsg.frozenSegments = undefined;
                    state.streamingMsg.contentHtml = frozen.join('') + tokenHtml;
                    state.streamingMsg.content = state.accumulatedMarkdown;
                };
                finalize().then(() => {
                    this.ngZone.run(() => {
                        // a new chat's title may still be on its way: the server closes the stream once it is sent
                        if (!awaitTitle) state.eventSource.close();
                        if (this.pendingSse.get(chatId) === state) this.pendingSse.delete(chatId);
                        if (isActive()) {
                            this.streaming = false;
                            this.sendDisabled = false;
                            this.sending = false;
                            this.scrollSubject.next();
                            setTimeout(() => {
                                this.scrollBubblesToBottom();
                                const el = this.bubblesRef?.nativeElement;
                                if (el) this.markdown.runMermaid(el).then();
                                if (el) this.markdown.runEcharts(el).then();
                            }, 50);
                        }
                    });
                });
            }
        };

        state.eventSource.onerror = () => {
            // the reply is already finalized: this is only the server closing a stream kept open for the title
            if (done) return state.eventSource.close();
            setTimeout(() => {
                this.ngZone.run(() => {
                    if (state.renderTimer !== null) { clearTimeout(state.renderTimer); state.renderTimer = null; }
                    state.eventSource.close();
                    this.setAsked(state, undefined);
                    this.pendingSse.delete(chatId);
                    if (isActive()) {
                        this.streaming = false;
                        this.sendDisabled = false;
                        this.sending = false;
                        const el = this.bubblesRef?.nativeElement;
                        if (el) this.markdown.runMermaid(el).then();
                        if (el) this.markdown.runEcharts(el).then();
                    }
                });
            }, 100);
        };

        state.eventSource.onopen = () => {
            if (isActive()) this.sendDisabled = true;
        };
    }

    /** What is asked, in a few words: the rows by name, never the values they get. Those go to the operation log */
    private askedChange({id, action, title, change}: ChangeConfirm): AskedChange {
        const {rows, fields} = change, count = rows.length;
        const names = rows.slice(0, ASKED_ROWS).map(it => [it.id && '#' + it.id, it.label].filter(Boolean).join(' ')).filter(Boolean).join(', ');
        const agree = action === ChangeAction.OPERATE && change.operation ? change.operation : this.i18n.fanyi('ai.confirm.agree.' + action);
        return {
            id,
            title: title || this.i18n.fanyi('ai.confirm.title.' + action),
            target: [change.model, change.operation, names + (names && count > ASKED_ROWS ? ' …' : '')].filter(Boolean).join(' · '),
            // a record the model sent without a field loses what the field held, and nothing else here would tell
            emptied: action === ChangeAction.EDIT ? [...new Set(fields.filter(it => it.before != null && it.after == null).map(it => it.title))].join(', ') : undefined,
            note: change.note,
            args: title ? fields.map(it => ({title: it.title, value: it.after})) : [],
            command: action === ChangeAction.COMMAND,
            danger: action === ChangeAction.DELETE || action === ChangeAction.COMMAND,
            agree: count > 1 ? `${agree} (${count})` : agree
        };
    }

    /** The server holds the tool until the answer, and says when it has it */
    answerChange(item: ChatMessage, agree: boolean): void {
        const asked = item.asked!;
        if (asked.locked) return;
        asked.locked = true;
        this.chatApi.confirmChange(this.selectChat!, asked.id, agree).subscribe({error: () => asked.locked = false});
    }

    private setAsked(state: ChatSseState, asked?: AskedChange): void {
        state.streamingMsg.asked = asked;
        // the list of chats tells which one waits; it looks only when the list is another one
        this.chats = this.chats.map(it => it.id === state.chatId ? {...it, asking: !!asked} : it);
    }

    /** Nothing waits any more; a call that did not run says so on its mark, rather than the check of one that did */
    private closeConfirm(state: ChatSseState, answer: ConfirmAnswer): void {
        this.setAsked(state, undefined);
        const call = CALL_BLOCK + ASKED, at = state.accumulatedMarkdown.lastIndexOf(call);
        if (at < state.frozenEndPos) return;
        const tail = state.accumulatedMarkdown.slice(at);
        this.renderTail(state, state.accumulatedMarkdown.slice(0, at) + (answer === ConfirmAnswer.AGREED ? tail.replace(call, CALL_BLOCK + ' is-agreed">')
            : tail.replace(call, CALL_BLOCK + ' is-skipped">').replace('</div>', () => ` · ${this.escapeHtml(this.i18n.fanyi('ai.confirm.skipped.' + answer))}</div>`)));
    }

    /**
     * Each call that is asked about has a mark of its own. The names of a reply's calls come all at once and the same
     * one only once, so the marks they left cannot tell which call is which: they make room for it
     */
    private markAsked(state: ChatSseState, tool: string): void {
        const named = this.callBlockHtml(tool);
        this.renderTail(state, state.accumulatedMarkdown.slice(0, state.frozenEndPos) + state.accumulatedMarkdown.slice(state.frozenEndPos).replaceAll(named, '')
            + '\n\n' + named.replace(CALL_BLOCK + '">', () => CALL_BLOCK + ASKED) + '\n\n');
    }

    private renderTail(state: ChatSseState, markdown: string): void {
        state.accumulatedMarkdown = markdown;
        state.streamingMsg.loading = false;
        this.markdown.render(markdown.slice(state.frozenEndPos)).then(html => this.ngZone.run(() => {
            state.streamingMsg.contentHtml = html;
            state.streamingMsg.content = markdown;
            this.scrollSubject.next();
        }));
    }

    /** Fill the user message back into the input box and truncate subsequent messages, supporting back-editing */
    editResend(item: ChatMessage, index: number): void {
        this.content = item.content;
        this.pendingImages = this.getImages(item).map(path => ({path, url: this.imageUrl(path)}));
        this.messages = this.messages.slice(0, index);
        setTimeout(() => this.textareaRef?.nativeElement?.focus(), 50);
    }

    /** Append the model message to the input box as a quote block */
    quoteToInput(item: ChatMessage): void {
        const quoted = item.content.split('\n').map(line => `> ${line}`).join('\n');
        this.content = this.content ? `${this.content}\n\n${quoted}\n\n` : `${quoted}\n\n`;
        setTimeout(() => this.textareaRef?.nativeElement?.focus(), 50);
    }

    /** Toggle text-to-speech state (Web Speech API) */
    toggleSpeak(item: ChatMessage): void {
        if (item.speaking) {
            speechSynthesis.cancel();
            item.speaking = false;
            this.speakingMessage = null;
            return;
        }
        if (this.speakingMessage) {
            this.speakingMessage.speaking = false;
            speechSynthesis.cancel();
        }
        const utterance = new SpeechSynthesisUtterance(item.content || '');
        utterance.onend = () => this.ngZone.run(() => {
            item.speaking = false;
            this.speakingMessage = null;
        });
        item.speaking = true;
        this.speakingMessage = item;
        speechSynthesis.speak(utterance);
    }

    /** Copy message content to clipboard */
    copyMessage(item: ChatMessage): void {
        this.clipboard.copy(item.content || '', null).then(ok => {
            if (!ok) return;
            item.copied = true;
            setTimeout(() => item.copied = false, 2000);
        });
    }

    /** Regenerate the model message at the specified index */
    regenerate(index: number): void {
        if (this.sending || this.streaming || this.selectChat == null) return;
        let userContent = '';
        let userImages: string[] = [];
        for (let i = index - 1; i >= 0; i--) {
            if (this.messages[i].senderType === 'USER') {
                userContent = this.messages[i].content;
                userImages = this.getImages(this.messages[i]);
                break;
            }
        }
        if (!userContent && !userImages.length) return;
        this.messages = this.messages.slice(0, index);
        this.messages.push({
            id: Math.random(),
            senderType: 'MODEL',
            content: '',
            loading: true
        } as ChatMessage);
        this.sending = true;
        this.sendDisabled = true;
        setTimeout(() => this.scrollBubblesToBottom(), 10);
        this.openSse(this.selectChat, userContent, userImages);
    }

    /** Open the image picker dialog */
    pickImages(): void {
        this.imageInputRef?.nativeElement?.click();
    }

    onImageFilesSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        this.uploadImages(Array.from(input.files ?? []));
        input.value = '';
    }

    /** Paste images from the clipboard directly into the input box */
    onPaste(event: ClipboardEvent): void {
        const files = Array.from(event.clipboardData?.items ?? [])
            .filter(i => i.kind === 'file' && i.type.startsWith('image/'))
            .map(i => i.getAsFile())
            .filter((f): f is File => !!f);
        if (files.length) {
            event.preventDefault();
            this.uploadImages(files);
        }
    }

    private uploadImages(files: File[]): void {
        for (const file of files.filter(f => f.type.startsWith('image/'))) {
            this.uploadingImageCount++;
            this.chatApi.uploadImage(file).subscribe({
                next: res => {
                    this.uploadingImageCount--;
                    this.pendingImages.push({path: res.data, url: this.imageUrl(res.data)});
                },
                error: () => {
                    this.uploadingImageCount--;
                    this.message.error(this.i18n.fanyi('ai.chat.image_upload_failed'));
                }
            });
        }
    }

    removePendingImage(index: number): void {
        this.pendingImages.splice(index, 1);
    }

    /** Image attachment paths of a message, parsed from JSON once and cached on the object */
    getImages(item: ChatMessage): string[] {
        if (!item.images) return [];
        if (!item.imagesParsed) {
            try {
                item.imagesParsed = JSON.parse(item.images);
            } catch {
                item.imagesParsed = [];
            }
        }
        return item.imagesParsed!;
    }

    imageUrl(path: string): string {
        return DataService.previewAttachment(path);
    }

    /** Preview all images of a message as a switchable gallery, starting at the clicked one */
    openImage(item: ChatMessage, index: number): void {
        const ref = this.imageService.preview(this.getImages(item).map(p => ({src: this.imageUrl(p)})));
        if (index > 0) ref.switchTo(index);
    }

    previewPendingImage(index: number): void {
        const ref = this.imageService.preview(this.pendingImages.map(i => ({src: i.url})));
        if (index > 0) ref.switchTo(index);
    }

    /** HTML for displaying model messages: prefer contentHtml (already rendered during streaming), otherwise asynchronously render content (including historical think blocks) */
    getMessageHtml(item: ChatMessage): string {
        if (item.senderType === 'USER') return this.escapeHtml(item.content);
        if (item.contentHtml) return item.contentHtml;
        if (!item.content && !item.think) return '';
        if (item.rendering) return this.escapeHtml(item.content || '');
        item.rendering = true;
        const p = item.content ? this.markdown.render(item.content) : Promise.resolve('');
        p.then(contentHtml => {
            this.ngZone.run(() => {
                let html = item.think ? this.callBlockHtml(item.think) : '';
                html += contentHtml;
                item.contentHtml = html;
                item.rendering = false;
            });
        });
        return this.escapeHtml(item.content || '');
    }

    /** Format message time: show only hours and minutes for today, otherwise show date + hours and minutes */
    formatTime(createTime: string): string {
        if (!createTime) return this.i18n.fanyi('ai.chat.just_now');
        const d = new Date(createTime);
        if (isNaN(d.getTime())) return '';
        const now = new Date();
        const time = d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
        if (d.toDateString() === now.toDateString()) return time;
        const yesterday = new Date(now);
        yesterday.setDate(yesterday.getDate() - 1);
        if (d.toDateString() === yesterday.toDateString()) return `${this.i18n.fanyi('ai.chat.yesterday')} ${time}`;
        return `${d.getMonth() + 1}/${d.getDate()} ${time}`;
    }

    private callBlockHtml(name: string): string {
        return `${CALL_BLOCK}">${this.escapeHtml(name)}</div>`;
    }

    private escapeHtml(s: string): string {
        const div = document.createElement('div');
        div.textContent = s;
        return div.innerHTML;
    }

    /** Whether the message area is within the bottom buffer (user is viewing the latest content) */
    private isBubblesNearBottom(): boolean {
        const el = this.bubblesRef?.nativeElement;
        if (!el) return false;
        const {scrollTop, scrollHeight, clientHeight} = el;
        return scrollTop + clientHeight >= scrollHeight - BUBBLES_BOTTOM_BUFFER_PX;
    }

    scrollBubblesToBottom(): void {
        const el = this.bubblesRef?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
        this.showScrollToBottom = false;
    }

    deleteChat(chatId: number): void {
        this.modal.confirm({
            nzTitle: this.i18n.fanyi('ai.chat.delete_confirm_title'),
            nzContent: this.i18n.fanyi('ai.chat.delete_confirm_content'),
            nzOkText: this.i18n.fanyi('global.ok'),
            nzOkDanger: true,
            nzCancelText: this.i18n.fanyi('global.cancel'),
            nzOnOk: () =>
                new Promise<void>((resolve, reject) => {
                    this.chatApi.deleteChat(chatId).subscribe({
                        next: () => {
                            this.fetchChats();
                            this.message.success(this.i18n.fanyi('ai.chat.deleted'));
                            resolve();
                        },
                        error: err => reject(err)
                    });
                })
        });
    }

    renameChat(chatId: number, currentTitle: string): void {
        this.renameTitle = currentTitle;
        this.renameChatId = chatId;
        this.modal.create({
            nzTitle: this.i18n.fanyi('ai.chat.rename_modal_title'),
            nzContent: this.renameModalTpl,
            nzOkText: this.i18n.fanyi('global.ok'),
            nzCancelText: this.i18n.fanyi('global.cancel'),
            nzOnOk: () =>
                new Promise<void>((resolve, reject) => {
                    const newTitle = this.renameTitle?.trim();
                    if (!newTitle) {
                        this.message.error(this.i18n.fanyi('ai.chat.rename_empty_error'));
                        reject();
                        return;
                    }
                    const id = this.renameChatId;
                    if (id == null) {
                        reject();
                        return;
                    }
                    this.chatApi.renameChat(id, newTitle).subscribe({
                        next: () => {
                            const chat = this.chats.find(c => c.id === id);
                            if (chat) {
                                chat.title = newTitle;
                            }
                            this.message.success(this.i18n.fanyi('ai.chat.rename_success'));
                            this.renameChatId = null;
                            resolve();
                        },
                        error: err => {
                            reject(err);
                        }
                    });
                })
        });
    }

    onBubbleScroll(): void {
        const el = this.bubblesRef?.nativeElement;
        if (!el) return;
        this.showScrollToBottom = !this.isBubblesNearBottom();
        if (!this.loadingMoreMessages && this.hasMoreMessages && this.selectChat != null && el.scrollTop <= 10) {
            this.messagePage += 1;
            this.fetchMessages(this.selectChat, false);
        }
    }

    /** Input box keydown: Enter to send, Shift+Enter for new line, arrow keys to browse input history */
    onInputKeydown(e: KeyboardEvent): void {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!this.sendDisabled && (this.content?.trim() || this.pendingImages.length) && !this.uploadingImageCount) {
                this.send(this.content);
                this.content = '';
            }
            return;
        }
        if (!this.inputHistory.length) return;
        const textarea = e.target as HTMLTextAreaElement;
        if (e.key === 'ArrowUp' && textarea.selectionStart === 0) {
            e.preventDefault();
            if (this.historyIndex === -1) this.historyDraft = this.content;
            if (this.historyIndex < this.inputHistory.length - 1) {
                this.historyIndex++;
                this.content = this.inputHistory[this.inputHistory.length - 1 - this.historyIndex];
            }
        } else if (e.key === 'ArrowDown' && textarea.selectionStart === textarea.value.length) {
            e.preventDefault();
            if (this.historyIndex > 0) {
                this.historyIndex--;
                this.content = this.inputHistory[this.inputHistory.length - 1 - this.historyIndex];
            } else if (this.historyIndex === 0) {
                this.historyIndex = -1;
                this.content = this.historyDraft;
            }
        }
    }

    /** Toggle fullscreen: expand the main area to fill the viewport and hide the sidebar */
    toggleFullscreen(): void {
        this.fullscreen = !this.fullscreen;
    }

    /** Toggle message area wide mode */
    toggleWideMode(): void {
        this.wideMode = !this.wideMode;
        // embedded mode has its own forced default; don't overwrite the full-page layout preference
        if (!this.embedded) {
            this.saveLayout();
        }
    }

    onResizerMousedown(e: MouseEvent): void {
        e.preventDefault();
        const startX = e.clientX;
        const startW = this.sidebarWidth;
        document.body.style.userSelect = 'none';
        const onMove = (ev: MouseEvent) => {
            this.sidebarWidth = Math.min(480, Math.max(160, startW + ev.clientX - startX));
        };
        const onUp = () => {
            document.body.style.userSelect = '';
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            this.saveLayout();
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    }

    onSenderResizerMousedown(e: MouseEvent): void {
        e.preventDefault();
        const startY = e.clientY;
        const startH = this.senderWrapRef.nativeElement.getBoundingClientRect().height;
        document.body.style.userSelect = 'none';
        const onMove = (ev: MouseEvent) => {
            this.senderWrapHeight = Math.min(500, Math.max(160, startH + startY - ev.clientY));
        };
        const onUp = () => {
            document.body.style.userSelect = '';
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            this.saveLayout();
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    }

    toggleSidebar(): void {
        this.sidebarCollapsed = !this.sidebarCollapsed;
        // embedded mode has its own forced-collapsed default; don't overwrite the full-page layout preference
        if (!this.embedded) {
            this.saveLayout();
        }
    }

    /** Clear the input box */
    clearInput(): void {
        this.content = '';
    }

    /** Stop the streaming response of the current chat */
    stopGeneration(): void {
        if (this.selectChat == null) return;
        // Signal the backend to stop generating, so it persists the partial content
        // and stops consuming the LLM stream (closing the EventSource alone is only
        // detected server-side on the next write)
        this.chatApi.stopChat(this.selectChat).subscribe();
        const state = this.pendingSse.get(this.selectChat);
        if (state) {
            state.eventSource.close();
            if (state.streamingMsg.asked) this.closeConfirm(state, ConfirmAnswer.STOPPED);
            this.pendingSse.delete(this.selectChat);
        }
        this.streaming = false;
        this.sending = false;
        this.sendDisabled = false;
        const last = this.messages[this.messages.length - 1];
        if (last?.senderType === 'MODEL') {
            // Same marker the backend persists (AiChatMessage.interrupted), so the local
            // view matches what a reload of the chat history will show
            last.interrupted = true;
            if (last.loading) {
                last.loading = false;
                const md = state?.accumulatedMarkdown || '';
                const frozen = last.frozenSegments ?? [];
                if (md || frozen.length) {
                    last.frozenSegments = undefined;
                    last.content = md;
                    (md ? this.markdown.render(md) : Promise.resolve('')).then(tokenHtml => {
                        last.contentHtml = frozen.join('') + tokenHtml;
                    });
                }
            }
        }
    }

}
