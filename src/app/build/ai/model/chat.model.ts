export interface Chat {
    id: number;
    title: string;
    /** A tool of it waits for the user */
    asking?: boolean;
    /** "yyyy-MM-dd HH:mm:ss", used to group the conversation list by time */
    createdTime?: string;
}

export interface ChatMessage {
    id: number;
    senderType: 'USER' | 'MODEL';
    content: string;
    /** Content of the call block from API-loaded historical messages */
    think?: string;
    /** May already be HTML after streaming ends, to avoid calling md.render again */
    contentHtml?: string;
    createdAt?: string;
    loading: boolean;
    chatId?: number;
    /** Incremented on each streaming update to trigger the typing animation (not for parts messages) */
    streamingTick?: number;
    /** Frozen HTML fragments of completed code blocks (not for parts messages) */
    frozenSegments?: string[];
    /** Whether the message is currently being rendered (for async lazy-load render) */
    rendering?: boolean;
    /** Message action state */
    copied?: boolean;
    speaking?: boolean;
    /** True when the user stopped the generation before it finished */
    interrupted?: boolean;
    /** What a tool wants to do and waits for the user to agree to */
    asked?: AskedChange;
    /** JSON array (string) of image attachment paths sent with a user message */
    images?: string;
    /** Parsed cache of images, filled lazily on first render */
    imagesParsed?: string[];
}

export interface UserInfo {
    nickname: string;
}

export interface Agent {
    id: number;
    name: string;
    desc: string;
    hints: string[]
}

export interface Llm {
    id: number;
    name: string;
    defaultLLM?: boolean;
}

export interface SseMessage {
    event: SseMessageEvent;
    data: any;
}

export enum SseMessageEvent {
    CALL = "CALL",
    TOKEN = "TOKEN",
    DONE = "DONE",
    /** The chat was renamed after its first message; data is the new title */
    TITLE = "TITLE",
    /** A tool is about to change something and waits for the user; data is a ChangeConfirm (JSON) */
    CONFIRM = "CONFIRM",
    /** It waits no more; data is the ConfirmAnswer */
    CONFIRMED = "CONFIRMED"
}

export enum ConfirmAnswer {
    AGREED = "AGREED",
    DECLINED = "DECLINED",
    EXPIRED = "EXPIRED",
    STOPPED = "STOPPED"
}

export enum ChangeAction {
    ADD = "ADD",
    EDIT = "EDIT",
    DELETE = "DELETE",
    OPERATE = "OPERATE",
    /** Runs on the server itself */
    COMMAND = "COMMAND"
}

/** A change as the chat asks about it, in place */
export interface AskedChange {
    id: string;
    title: string;
    /** What it is done to: the model and its first rows */
    target?: string;
    /** Titles of the fields it leaves empty */
    emptied?: string;
    note?: string;
    /** The command, or the arguments of a tool that does not act on a model */
    args: { title: string; value?: string }[];
    command: boolean;
    danger: boolean;
    agree: string;
    /** Not to be pressed: it has only just come up, or is answered and the server has yet to say so */
    locked?: boolean;
}

/** What an AI tool is about to do, as the server read it from the call */
export interface ChangeConfirm {
    id: string;
    /** As the CALL event named it */
    tool: string;
    action: ChangeAction;
    /** What is asked, for a tool that does not act on a model */
    title?: string;
    change: {
        model?: string;
        operation?: string;
        rows: { id: string; label?: string }[];
        fields: { name: string; title: string; before?: string; after?: string }[];
        note?: string;
    };
}
