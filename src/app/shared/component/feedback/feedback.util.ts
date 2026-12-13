export enum FeedbackKind {
    BUG = "BUG",
    SUGGESTION = "SUGGESTION",
    STYLE = "STYLE"
}

// where on the page an element sits, as erupt sees it
export enum FeedbackView {
    TABLE = "TABLE",
    SHEET = "SHEET",
    FORM = "FORM",
    PAGE = "PAGE"
}

export interface FeedbackContext {
    // the model the element belongs to, and the field when it is one's
    erupt?: string;
    field?: string;
    fieldTitle?: string;
    view: FeedbackView;
    // the panel of the edit dialog: 0 the record form, n the n-th sub row open beside it
    depth?: number;
    // the records the panel sits in, outermost first
    trail?: string;
}

export interface FeedbackTarget {
    // what is shown for it: the field's title, or the element's own text
    label: string;
    selector: string;
    context: FeedbackContext;
    // where in the element the pointer was, as a share of its size, to mark the spot again
    at?: { x: number, y: number };
    // while on the page
    element?: Element;
}

export enum FeedbackStatus {
    OPEN = "OPEN",
    ACCEPTED = "ACCEPTED",
    DONE = "DONE",
    REJECTED = "REJECTED"
}

// what the page sends
export interface FeedbackInput {
    kind: FeedbackKind;
    content: string;
    route: string;
    eruptName?: string;
    recordId?: string;
    client: string;
    targets: FeedbackTarget[];
}

// and what it is shown back, with how it was handled
export interface FeedbackEntry extends FeedbackInput {
    id: number;
    status: FeedbackStatus;
    reply?: string;
    assignee?: string;
    createTime: string;
}

/**
 * What a press on an element is about: the cell of a grid, the item of a form, a button, rather
 * than the text or the icon inside it; with alt held, the element itself.
 */
export function snapTarget(el: Element, exact = false): Element {
    if (exact) {
        return el;
    }
    return el.closest("td, th, .ant-form-item, button, a, .ant-tabs-tab, .ant-tag")
        ?? el.closest("[data-field]:not([style*=contents])")
        ?? el;
}

/**
 * What an element is to erupt: the model and field it belongs to, read from the marks the forms
 * and grids leave on the page, and where it sits (list, sheet, which panel of the edit dialog).
 */
export function resolveTarget(el: Element, clientX?: number, clientY?: number): FeedbackTarget {
    const context: FeedbackContext = {view: FeedbackView.PAGE};
    const modal = el.closest(".ant-modal");
    const fieldHost = el.closest<HTMLElement>("[data-field]");
    const eruptHost = el.closest<HTMLElement>("[data-erupt]");
    if (fieldHost) {
        context.field = fieldHost.dataset["field"];
        context.fieldTitle = fieldHost.dataset["fieldTitle"];
    }
    context.erupt = eruptHost?.dataset["erupt"] ?? routeErupt();
    // a cell or a column title of a grid: the field is its column's
    const cell = el.closest("td, th");
    const grid = el.closest("erupt-row-grid, erupt-st, st, .ant-table");
    if (cell && grid && grid.contains(cell)) {
        const column = columnOf(cell);
        if (column) {
            // the field of the cell's own form when the cell is in one (a sub table), else the grid's
            context.field = column.field ?? context.field;
            context.fieldTitle = column.title ?? context.fieldTitle;
            if (fieldHost && fieldHost.contains(cell)) {
                context.erupt = `${context.erupt}.${fieldHost.dataset["field"]}`;
            }
        }
    }
    if (modal) {
        context.view = FeedbackView.FORM;
        const panel = el.closest(".erupt-form-panel");
        if (panel?.parentElement) {
            context.depth = Array.from(panel.parentElement.querySelectorAll(":scope > .erupt-form-panel")).indexOf(panel);
            context.trail = text(modal.querySelector(".erupt-form-trail"))?.replace(/\s*›\s*/g, " › ");
        }
    } else if (el.closest("erupt-row-grid")) {
        context.view = FeedbackView.SHEET;
    } else if (el.closest(".ant-table")) {
        context.view = FeedbackView.TABLE;
    }
    const rect = el.getBoundingClientRect();
    return {
        label: context.fieldTitle || text(el)?.slice(0, 40) || el.tagName.toLowerCase(),
        selector: selectorOf(el),
        context,
        at: clientX == null ? undefined : {
            x: +((clientX - rect.left) / (rect.width || 1)).toFixed(3),
            y: +((clientY - rect.top) / (rect.height || 1)).toFixed(3)
        },
        element: el
    };
}

// the model of the page: /build/table/EruptUser and the like
export function routeErupt(): string | undefined {
    return /\/build\/[\w-]+\/([\w.-]+)/.exec(location.hash)?.[1];
}

// the field of a grid column: a sheet cell names it, else the title cell of the same column
function columnOf(cell: Element): { field?: string, title?: string } | null {
    const named = cell.querySelector<HTMLElement>("[data-f]")?.dataset["f"];
    const index = (cell as HTMLTableCellElement).cellIndex;
    const table = cell.closest("table");
    const head = table?.closest(".ant-table")?.querySelector(`thead tr:last-child > th:nth-child(${index + 1})`) as HTMLElement;
    const field = named ?? head?.dataset["col"];
    const title = text(head);
    return field || title ? {field, title} : null;
}

function text(el: Element | null): string | undefined {
    return (el as HTMLElement)?.innerText?.trim().replace(/\s+/g, " ") || undefined;
}

// a path from the nearest element with a lasting id (else from the body), by tag and position among its kind
export function selectorOf(el: Element): string {
    const parts: string[] = [];
    let node: Element | null = el;
    while (node && node !== document.body) {
        // (ids the libraries make up, as _se-8 or cdk-drop-list-6, change from one visit to the next)
        if (node.id && !/^(_|cdk-|nz-|ng-)|\d/.test(node.id)) {
            parts.unshift(`#${CSS.escape(node.id)}`);
            break;
        }
        const tag = node.tagName.toLowerCase();
        const parent = node.parentElement;
        const same = parent ? Array.from(parent.children).filter(c => c.tagName === node!.tagName) : [];
        parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag);
        node = parent;
    }
    return parts.join(" > ");
}

// the feedback a page link names, "#/build/table/X?erupt_feedback=12": its elements are framed
export const LOCATE_PARAM = "erupt_feedback";

export function locateParam(): string | null {
    const query = location.hash.split("?")[1];
    return query ? new URLSearchParams(query).get(LOCATE_PARAM) : null;
}

/**
 * The element a target names, on the page as it is now: by what erupt knows of it first (the
 * form item of its field, in the panel of the dialog it was in), which outlives a change of the
 * page; by its selector else.
 */
export function findTarget(target: FeedbackTarget): Element | null {
    const c = target.context;
    if (c?.field && c.view === FeedbackView.FORM) {
        const panels = document.querySelectorAll(".erupt-form-panels > .erupt-form-panel");
        const scope: ParentNode = (c.depth != null && panels[c.depth]) || document;
        const host = Array.from(scope.querySelectorAll<HTMLElement>(`[data-field="${CSS.escape(c.field)}"]`))
            .find(el => el.closest<HTMLElement>("[data-erupt]")?.dataset["erupt"] === c.erupt);
        const item = host?.querySelector(".ant-form-item") ?? host?.querySelector("*");
        if (item) {
            return item;
        }
    }
    try {
        return document.querySelector(target.selector);
    } catch {
        return null;
    }
}
