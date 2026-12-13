import {format} from "date-fns";
import {parseDate} from "@shared/util/date.util";
import {EruptFieldModel} from "../../model/erupt-field.model";
import {DateEnum, EditType} from "../../model/erupt.enum";

/**
 * What the cells of a grid hold as a spreadsheet sees them: text to copy out and to paste in. The
 * values here are in the shape a record stores (what the row submits), so a value goes into a
 * control the way a loaded record does (DataHandlerService.objectToEruptFieldValue).
 */

// one cell of the grid: a row and the field of a column
export interface GridCell<R> {
    row: R;
    field: string;
}

// a value a cell changed from and to, as stored
export interface GridChange<R> {
    row: R;
    field: string;
    before: any;
    after: any;
}

// One step of the history: what was changed together, undone and done again together. Rows a paste
// added are taken away again by its undo.
export interface GridStep<R> {
    changes: GridChange<R>[];
    added?: R[];
    // typed into a control: the next keystrokes in the same cell join the step
    typed?: boolean;
}

// a range as the rows and fields it spans, and where it starts among all rows (r0) and columns (c0, in cols)
export interface GridBounds<R> {
    r0: number;
    c0: number;
    cols: string[];
    rows: R[];
    fields: string[];
}

// What leaves the grid by copy: the text any spreadsheet reads, and the stored values, for a paste
// back into the grid that takes them as they are (a reference, which text cannot name)
export interface GridClip {
    text: string;
    values: any[][];
}

// a picked list typed or pasted as text: commas, semicolons, the ideographic comma, new lines
const LIST_SEPARATORS = /[,;\n、，；]/;

const TRUE_WORDS = ["true", "1", "yes", "y", "on"];
const FALSE_WORDS = ["false", "0", "no", "n", "off"];

const DATE_FORMATS: Partial<Record<DateEnum, string>> = {
    [DateEnum.DATE]: "yyyy-MM-dd",
    [DateEnum.DATE_TIME]: "yyyy-MM-dd HH:mm:ss",
    [DateEnum.TIME]: "HH:mm:ss",
    [DateEnum.MONTH]: "yyyy-MM",
    [DateEnum.YEAR]: "yyyy"
};

// the text forms a pasted date is read in, the strictest first
const DATE_INPUTS = ["yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd HH:mm", "yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd", "yyyy/MM/dd HH:mm:ss",
    "yyyy/MM/dd HH:mm", "yyyy/MM/dd", "yyyy.MM.dd", "yyyyMMdd", "yyyy-MM", "yyyy/MM", "HH:mm:ss", "HH:mm", "yyyy"];

// Tab separated text with Excel's quoting: a cell holding a tab, a new line or a quote is quoted
export function toTsv(rows: string[][]): string {
    return rows.map(cells => cells.map(cell => /[\t\n\r"]/.test(cell) ? '"' + cell.replace(/"/g, '""') + '"' : cell)
        .join("\t")).join("\n");
}

// What a spreadsheet put on the clipboard, as rows of cells. A quoted cell may hold tabs and new
// lines; the new line a spreadsheet adds after the last row makes no row of its own.
export function parseTsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [], cell = "", quoted = false;
    const source = text.replace(/\r\n?/g, "\n");
    for (let i = 0; i < source.length; i++) {
        const c = source[i];
        if (quoted) {
            if (c === '"' && source[i + 1] === '"') {
                cell += '"';
                i++;
            } else if (c === '"') {
                quoted = false;
            } else {
                cell += c;
            }
        } else if (c === '"' && cell === "") {
            quoted = true;
        } else if (c === "\t") {
            row.push(cell);
            cell = "";
        } else if (c === "\n") {
            row.push(cell);
            rows.push(row);
            row = [];
            cell = "";
        } else {
            cell += c;
        }
    }
    if (cell !== "" || row.length) {
        row.push(cell);
        rows.push(row);
    }
    return rows.length ? rows : [[""]];
}

// whether the text is more than one cell: a paste into a control takes it as the control's own text
export function isBlock(text: string): boolean {
    return /[\t\n]/.test(text.replace(/\r?\n$/, ""));
}

// the options of a choice, from the row's own field (its fetched options) or the model's
function options(field: EruptFieldModel, model: EruptFieldModel): any[] {
    const map = field.choiceMap ?? model.choiceMap;
    return map ? Array.from(map.values()) : (field.componentValue ?? model.componentValue ?? []);
}

// the option a text names: by its label, then by its value, ignoring case at last
function option(text: string, field: EruptFieldModel, model: EruptFieldModel): any {
    const all = options(field, model);
    const lower = text.toLowerCase();
    return all.find(vl => vl.label === text) ?? all.find(vl => String(vl.value) === text)
        ?? all.find(vl => String(vl.label).toLowerCase() === lower);
}

/**
 * A cell's text as a value to store. `undefined` where the text names nothing the field can hold
 * (a word in a number column, an option the choice does not have, a reference): the cell is left
 * as it was. Empty text clears the cell.
 */
export function textToStored(text: string, field: EruptFieldModel, model: EruptFieldModel): any {
    const edit = field.eruptFieldJson.edit;
    const trimmed = text.trim();
    if (trimmed === "") {
        return null;
    }
    switch (edit.type) {
        case EditType.NUMBER:
        case EditType.SLIDER:
        case EditType.RATE: {
            const number = Number(trimmed.replace(/[,\s]/g, ""));
            return isFinite(number) ? number : undefined;
        }
        case EditType.BOOLEAN: {
            const lower = trimmed.toLowerCase();
            if (lower === String(edit.boolType?.trueText ?? "").toLowerCase() || TRUE_WORDS.includes(lower)) {
                return true;
            }
            if (lower === String(edit.boolType?.falseText ?? "").toLowerCase() || FALSE_WORDS.includes(lower)) {
                return false;
            }
            return undefined;
        }
        case EditType.CHOICE: {
            const vl = option(trimmed, field, model);
            return vl ? vl.value : undefined;
        }
        case EditType.MULTI_CHOICE: {
            const picked = trimmed.split(LIST_SEPARATORS).map(part => part.trim()).filter(part => part)
                .map(part => option(part, field, model));
            if (picked.some(vl => !vl)) {
                return undefined;
            }
            // as the list holds them: a value of digits as a number
            return picked.map(vl => /^-?\d+$/.test(String(vl.value)) ? parseInt(vl.value, 10) : vl.value);
        }
        case EditType.TAGS:
            return trimmed.split(LIST_SEPARATORS).map(part => part.trim()).filter(part => part);
        case EditType.DATE: {
            const pattern = DATE_FORMATS[edit.dateType?.type];
            const date = parseDate(trimmed, DATE_INPUTS);
            return pattern && date ? format(date, pattern) : undefined;
        }
        case EditType.INPUT:
        case EditType.PASSWORD:
        case EditType.AUTO_COMPLETE:
        case EditType.COLOR:
        case EditType.ICON:
            // a line, as typed: the new lines a paste may carry go
            return text.replace(/[\r\n]+/g, " ");
        case EditType.TEXTAREA:
        case EditType.MARKDOWN:
        case EditType.CODE_EDITOR:
        case EditType.HTML_EDITOR:
            return text;
        default:
            // references and the like are named by an id text does not carry
            return undefined;
    }
}

// What a cell shows as text, from its stored value: an option by its label, a reference by the
// column shown of it, a list joined, a yes or no by the words the field gives them.
export function storedToText(value: any, field: EruptFieldModel, model: EruptFieldModel): string {
    if (value == null || value === "") {
        return "";
    }
    const edit = field.eruptFieldJson.edit;
    switch (edit.type) {
        case EditType.CHOICE:
            return options(field, model).find(vl => String(vl.value) === String(value))?.label ?? String(value);
        case EditType.MULTI_CHOICE:
            return (Array.isArray(value) ? value : [value]).map(v =>
                options(field, model).find(vl => String(vl.value) === String(v))?.label ?? String(v)).join(", ");
        case EditType.BOOLEAN:
            return value === true || value === "true" ? (edit.boolType?.trueText ?? "true") : (edit.boolType?.falseText ?? "false");
        case EditType.REFERENCE_TABLE:
            return String(value[edit.referenceTableType?.label] ?? "");
        case EditType.REFERENCE_TREE:
            return String(value[edit.referenceTreeType?.label] ?? value.label ?? "");
        default:
            if (Array.isArray(value)) {
                return value.join(", ");
            }
            return typeof value === "object" ? "" : String(value);
    }
}

// Values to fill a run of cells with, continuing the ones the run starts from. Numbers that step
// evenly go on stepping; anything else repeats. `count` cells after the source (down), or before
// it (up, the nearest first).
export function fillValues(source: any[], count: number, up: boolean): any[] {
    const n = source.length;
    const numbers = n >= 2 && source.every(v => typeof v === "number");
    const step = numbers ? source[1] - source[0] : 0;
    const even = numbers && source.every((v, i) => i === 0 || Math.abs(v - source[i - 1] - step) < 1e-9);
    const out: any[] = [];
    for (let k = 1; k <= count; k++) {
        if (even) {
            out.push(up ? source[0] - step * k : source[n - 1] + step * k);
        } else {
            out.push(up ? source[(n - (k % n)) % n] : source[(k - 1) % n]);
        }
    }
    return out;
}
