import type {STColumn, STColumnChoice, STColumnsState, STColumnStore} from "./st.interfaces";

// What its user made of the columns of a table (which show, how wide, pinned to which side, in
// which order), laid over the columns its host declared.

// the room a column without a width of its own is counted as
export const FLEX_COLUMN_WIDTH = 200;

// what a column is known by in the state: its own key, or the field it shows
export function columnKey(col: STColumn): string | undefined {
    if (col.key) return col.key;
    return Array.isArray(col.index) ? col.index.join(".") : col.index == null ? undefined : `${col.index as string}`;
}

function titleOf(col: STColumn): string {
    return (typeof col.title === "string" ? col.title : col.title?.text) ?? "";
}

// a column its user may hide, pin and move: one that can be told apart and has a name to go by
export function choosable(col: STColumn): boolean {
    return !!columnKey(col) && !!titleOf(col) && !col.children?.length;
}

// Neighbours that share a `group` go under one title. A fixed column stays out: it sticks by
// itself, and a title spanning it would not follow. A group of one is no group
function fold(cols: STColumn[]): STColumn[] {
    const res: STColumn[] = [];
    const parents = new Set<STColumn>();
    let parent: STColumn | null = null;
    for (const col of cols) {
        if (!col.group || col.fixed || col.children?.length) {
            parent = null;
            res.push(col);
            continue;
        }
        if (parent == null || parent.title !== col.group) {
            parent = {title: col.group, className: "text-center", children: []};
            parents.add(parent);
            res.push(parent);
        }
        parent.children!.push(col);
    }
    return res.map(col => parents.has(col) && col.children!.length === 1 ? col.children![0] : col);
}

/**
 * The columns to draw, and the ones the user may choose among. The declared columns are left as
 * they are: the state is laid over copies, so taking it away gives the declaration back.
 */
export function arrange(declared: STColumn[], state: STColumnsState): { columns: STColumn[]; choices: STColumnChoice[] } {
    const cols = declared.map(col => {
        const saved = choosable(col) ? state.columns?.[columnKey(col)!] : undefined;
        if (saved == null) return col;
        // null says "not pinned" of a column declared pinned; nothing said leaves the declaration
        const fixed = saved.fixed === undefined ? col.fixed : saved.fixed ?? undefined;
        return {
            ...col, fixed, show: saved.show ?? col.show,
            // a pinned column sticks by its width, so it is given one where it has none
            width: saved.width ?? col.width ?? (fixed ? saved.pinWidth ?? FLEX_COLUMN_WIDTH : undefined)
        };
    });
    // the order is the user's among the columns he may move; the others keep their places
    const rank = new Map((state.order ?? []).map((key, i) => [key, i] as const));
    const at = (col: STColumn): number => rank.get(columnKey(col)!) ?? Number.MAX_SAFE_INTEGER;
    const moved = cols.filter(choosable).sort((a, b) => at(a) - at(b));
    let next = 0;
    const ordered = cols.map(col => choosable(col) ? moved[next++] : col);
    const shown = ordered.filter(col => col.show !== false && (typeof col.iif !== "function" || col.iif(col)));
    // A column without a width takes the room left. Where the one declared so is hidden, the last
    // column shown takes it instead (unless the user sized it): else the room would widen every
    // column, the pinned ones as well.
    const flex = (col: STColumn) => !col.fixed && !col.children?.length && col.width == null;
    if (declared.some(flex) && !shown.some(flex)) {
        const last = [...shown].reverse().find(col => !col.fixed && !col.children?.length
            && (!choosable(col) || state.columns?.[columnKey(col)!]?.width == null));
        last && shown.splice(shown.indexOf(last), 1, {...last, width: undefined});
    }
    return {
        columns: fold(shown),
        choices: ordered.filter(choosable).map(col => ({
            key: columnKey(col)!, title: titleOf(col), show: col.show !== false, fixed: col.fixed
        }))
    };
}

// a store that keeps the state of one table in the browser, under `key`
export function localColumnStore(key: string): STColumnStore {
    return {
        load: () => {
            try {
                return JSON.parse(localStorage.getItem(key) ?? "null");
            } catch {
                return null;
            }
        },
        save: state => localStorage.setItem(key, JSON.stringify(state))
    };
}
