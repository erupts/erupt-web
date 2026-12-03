// Rules a user draws up for a sheet: the rows (or cells) whose field meets a condition take a color.
// They are a matter of how one user reads the sheet, so they stay in this browser, per model.

export enum TintOp {
    EQ = "EQ",
    NE = "NE",
    GT = "GT",
    GE = "GE",
    LT = "LT",
    LE = "LE",
    CONTAINS = "CONTAINS",
    EMPTY = "EMPTY",
    NOT_EMPTY = "NOT_EMPTY",
    // a date against the day the sheet is looked at
    BEFORE_TODAY = "BEFORE_TODAY",
    TODAY = "TODAY",
    AFTER_TODAY = "AFTER_TODAY"
}

// what a rule colors: the whole row, or the cell of its field alone
export enum TintScope {
    ROW = "ROW",
    CELL = "CELL"
}

// The colors on offer. A name, not a value: each is mixed into the background of the theme in use,
// so a tint reads the same on a light and on a dark sheet.
export enum TintColor {
    RED = "red",
    ORANGE = "orange",
    YELLOW = "yellow",
    GREEN = "green",
    CYAN = "cyan",
    BLUE = "blue",
    PURPLE = "purple",
    GRAY = "gray"
}

export interface SheetTint {
    field: string;
    op: TintOp;
    value?: string;
    color: TintColor;
    scope: TintScope;
    // the color goes to the text, not to the background
    ink?: boolean;
}

// how an operator is written; one without a sign is named by the translation of its key
export const TINT_SIGNS: Partial<Record<TintOp, string>> = {
    [TintOp.EQ]: "=", [TintOp.NE]: "≠", [TintOp.GT]: ">", [TintOp.GE]: "≥", [TintOp.LT]: "<", [TintOp.LE]: "≤"
};

// operators that only a date can be asked
export const TINT_DATE: TintOp[] = [TintOp.BEFORE_TODAY, TintOp.TODAY, TintOp.AFTER_TODAY];

// operators that ask nothing of a value
export const TINT_UNARY: TintOp[] = [TintOp.EMPTY, TintOp.NOT_EMPTY, ...TINT_DATE];

const STORE = "erupt-sheet-tints:";

const known = <T>(values: object, value: any): value is T => Object.values(values).includes(value);

// what is kept may be of another version, or not ours at all: only whole rules are taken
export function loadTints(eruptName: string): SheetTint[] {
    try {
        const kept = JSON.parse(localStorage.getItem(STORE + eruptName) || "[]");
        return (Array.isArray(kept) ? kept : []).filter(tint => tint && typeof tint.field === "string"
            && known(TintOp, tint.op) && known(TintColor, tint.color) && known(TintScope, tint.scope))
            .map(tint => ({field: tint.field, op: tint.op, value: tint.value == null ? "" : String(tint.value),
                color: tint.color, scope: tint.scope, ink: tint.ink === true}));
    } catch {
        return [];
    }
}

export function saveTints(eruptName: string, tints: SheetTint[]) {
    try {
        if (tints.length) {
            localStorage.setItem(STORE + eruptName, JSON.stringify(tints));
        } else {
            localStorage.removeItem(STORE + eruptName);
        }
    } catch {
        // storage may be closed to the page: the rules then last as long as the page does
    }
}

// a rule still being drawn up colors nothing
function whole(tint: SheetTint): boolean {
    return !!tint.field && (TINT_UNARY.includes(tint.op) || (tint.value ?? "") !== "");
}

// The day of a date as yyyy-MM-dd, in the time of this browser; null for what is no date.
// (Text is taken by its first ten characters: the list and the controls both write a day that way.)
function dayOf(value: any): string {
    if (value instanceof Date) {
        const pad = (n: number) => String(n).padStart(2, "0");
        return value.getFullYear() + "-" + pad(value.getMonth() + 1) + "-" + pad(value.getDate());
    }
    const text = String(value);
    return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

// a date and time reads "2026-12-01T08:00:00" from the list and "2026-12-01 08:00:00" from a
// control: one spelling, so the two compare
function plain(value: any): string {
    const text = String(value);
    return /^\d{4}-\d{2}-\d{2}T\d{2}:/.test(text) ? text.replace("T", " ") : text;
}

function meets(tint: SheetTint, value: any): boolean {
    const blank = value == null || value === "";
    if (tint.op === TintOp.EMPTY || tint.op === TintOp.NOT_EMPTY) {
        return blank === (tint.op === TintOp.EMPTY);
    }
    // a value that is not plain (a reference, a list) is not compared
    if (blank || typeof value === "object") {
        return false;
    }
    if (TINT_DATE.includes(tint.op)) {
        const day = dayOf(value);
        const order = day ? day.localeCompare(dayOf(new Date())) : NaN;
        return tint.op === TintOp.TODAY ? order === 0 : tint.op === TintOp.BEFORE_TODAY ? order < 0 : order > 0;
    }
    const a = plain(value), b = plain(tint.value ?? "");
    if (tint.op === TintOp.CONTAINS) {
        return a.toLowerCase().includes(b.toLowerCase());
    }
    // as numbers where both are, as text otherwise (which orders ISO dates as well)
    const order = a.trim() !== "" && !isNaN(Number(a)) && !isNaN(Number(b)) ? Number(a) - Number(b) : a.localeCompare(b);
    switch (tint.op) {
        case TintOp.EQ:
            return order === 0;
        case TintOp.NE:
            return order !== 0;
        case TintOp.GT:
            return order > 0;
        case TintOp.GE:
            return order >= 0;
        case TintOp.LT:
            return order < 0;
        default:
            return order <= 0;
    }
}

// The classes of a row, or of the cell of `field` in it: the background of the first rule it
// meets that gives one, and the text color of the first that gives that.
export function tintClasses(tints: SheetTint[], item: any, field?: string): string {
    if (!item || !tints?.length) {
        return "";
    }
    let fill: TintColor = null, ink: TintColor = null;
    for (const tint of tints) {
        if ((tint.ink ? ink : fill) || !whole(tint)
            || (field == null ? tint.scope !== TintScope.ROW : tint.scope !== TintScope.CELL || tint.field !== field)
            || !meets(tint, item[tint.field])) {
            continue;
        }
        if (tint.ink) {
            ink = tint.color;
        } else {
            fill = tint.color;
        }
    }
    return (fill ? "sheet-tint-" + fill : "") + (ink ? " sheet-ink-" + ink : "");
}
