import {inject, Injectable} from "@angular/core";
import {DomSanitizer} from "@angular/platform-browser";
import {deepCopy} from "@delon/util/other";
import type {NgClassInterface} from "ng-zorro-antd/core/types";
import {STWidgetRegistry} from "./st-widget";
import {ST_CONFIG} from "./st.config";
import type {
    STColumn,
    STColumnButton,
    STColumnButtonPop,
    STColumnFilter,
    STColumnGroupType,
    STColumnSafeType,
    STIcon,
    STResizable,
    STSortMap,
    STWidthMode
} from "./st.interfaces";
import type {_STColumn, _STHeader} from "./st.types";

export interface STColumnSourceProcessOptions {
    widthMode: STWidthMode;
    resizable?: STResizable;
    safeType: STColumnSafeType;
}

// Turns the columns a host declares into the ones the table draws: defaults filled in, the
// conditional ones left out, and the titles laid out in rows where columns share a title.

let measure: CanvasRenderingContext2D;

// The width the text of a column title takes as the header draws it (14px, weight 500), in the
// language it is shown in
export function titleTextWidth(text: string): number {
    if (!measure) {
        measure = document.createElement("canvas").getContext("2d")!;
        measure.font = `500 14px ${getComputedStyle(document.body).fontFamily}`;
    }
    return Math.ceil(measure.measureText(text.replace(/<[^>]*>/g, "")).width);
}

@Injectable()
export class STColumnSource {
    private readonly dom = inject(DomSanitizer);
    private readonly widgets = inject(STWidgetRegistry);

    private fixPop(i: STColumnButton, def: STColumnButtonPop): void {
        if (i.pop == null || i.pop === false) {
            i.pop = false;
            return;
        }
        let pop: STColumnButtonPop = {okType: "primary", ...def};
        if (typeof i.pop === "string") {
            pop.title = i.pop;
        } else if (typeof i.pop === "object") {
            pop = {...pop, ...i.pop};
        }
        if (typeof pop.condition !== "function") {
            pop.condition = () => false;
        }
        i.pop = pop;
    }

    private btnCoerce(list: STColumnButton[]): STColumnButton[] {
        if (!list) return [];
        const ret: STColumnButton[] = [];
        for (const item of list) {
            if (item.type === "del" && typeof item.pop === "undefined") {
                item.pop = true;
            }
            this.fixPop(item, ST_CONFIG.pop);
            if (typeof item.icon !== "function") {
                item.icon = {
                    ...ST_CONFIG.btnIcon,
                    ...(typeof item.icon === "string" ? {type: item.icon} : item.icon)
                } as STIcon;
            }
            item.children = Array.isArray(item.children) ? this.btnCoerce(item.children) : null;
            item.iifBehavior = item.iifBehavior ?? ST_CONFIG.iifBehavior;
            ret.push(item);
        }
        return ret;
    }

    // where a fixed column sticks: the widths of the fixed columns before (or after) it
    fixedCoerce(list: _STColumn[]): void {
        // counted over the fixed columns alone: one fixed in the middle of the table has columns
        // before it that are not fixed (and may have no width), which take no room beside it
        const stick = (cols: _STColumn[], side: "_left" | "_right"): void => {
            let offset = 0;
            cols.forEach(col => {
                col[side] = `${offset}px`;
                offset += parseFloat(`${col.width}`) || 0;
            });
        };
        stick(list.filter(w => w.fixed === "left" && w.width), "_left");
        stick(list.filter(w => w.fixed === "right" && w.width).reverse(), "_right");
    }

    private sortCoerce(item: _STColumn): STSortMap {
        if (typeof item.sort === "undefined") {
            return {enabled: false, reName: {...ST_CONFIG.sortReName}};
        }
        let res: STSortMap = {};
        if (typeof item.sort === "string") {
            if (item.sort === "ascend" || item.sort === "descend") {
                res.directions = [item.sort, null];
            } else {
                res.key = item.sort;
            }
        } else if (typeof item.sort !== "boolean") {
            res = item.sort;
        } else {
            res.compare = (a, b) => a[item.indexKey!] - b[item.indexKey!];
        }
        if (!res.key) {
            res.key = item.indexKey;
        }
        if (!Array.isArray(res.directions)) {
            res.directions = ST_CONFIG.sortDirections ?? ["ascend", "descend", null];
        }
        res.enabled = true;
        res.reName = {...ST_CONFIG.sortReName, ...res.reName};
        return res;
    }

    private filterCoerce(item: _STColumn): STColumnFilter | null {
        if (item.filter == null) {
            return null;
        }
        const res: STColumnFilter = item.filter;
        res.type = "keyword";
        res.showOPArea = res.showOPArea !== false;
        res.key = res.key ?? item.indexKey;
        const baseIcon = {type: "search", theme: "outline"} as STIcon;
        res.icon = typeof res.icon === "string" ? {...baseIcon, type: res.icon} : {...baseIcon, ...res.icon};
        this.updateDefault(res);
        return res;
    }

    private genHeaders(rootColumns: _STColumn[]): { headers: _STHeader[][]; headerWidths: string[] | null } {
        const rows: _STHeader[][] = [];
        const widths: string[] = [];
        const fillRowCells = (columns: _STColumn[], colIndex: number, rowIndex = 0): number[] => {
            rows[rowIndex] = rows[rowIndex] ?? [];
            let currentColIndex = colIndex;
            return columns.map(column => {
                const cell: STColumnGroupType = {column, colStart: currentColIndex, hasSubColumns: false};
                let colSpan = 1;
                const subColumns = column.children;
                if (Array.isArray(subColumns) && subColumns.length > 0) {
                    colSpan = fillRowCells(subColumns, currentColIndex, rowIndex + 1).reduce((total, count) => total + count, 0);
                    cell.hasSubColumns = true;
                } else {
                    widths.push((cell.column.width as string) ?? "");
                }
                if ("colSpan" in column) {
                    colSpan = column.colSpan!;
                }
                if ("rowSpan" in column) {
                    cell.rowSpan = column.rowSpan;
                }
                cell.colSpan = colSpan;
                cell.colEnd = cell.colStart + colSpan - 1;
                rows[rowIndex].push(cell as any);
                currentColIndex += colSpan;
                return colSpan;
            });
        };
        fillRowCells(rootColumns, 0);
        // a title without columns under it reaches down to the last row of titles
        const rowCount = rows.length;
        for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
            rows[rowIndex].forEach(cell => {
                if (cell.rowSpan == null && !cell.hasSubColumns) {
                    cell.rowSpan = rowCount - rowIndex;
                }
            });
        }
        return {headers: rows, headerWidths: rowCount > 1 ? widths : null};
    }

    private cleanCond(list: _STColumn[]): _STColumn[] {
        const res: _STColumn[] = [];
        for (const item of deepCopy(list)) {
            if (typeof item.iif === "function" && !item.iif(item)) {
                continue;
            }
            if (Array.isArray(item.children) && item.children.length > 0) {
                item.children = this.cleanCond(item.children);
            }
            res.push(item);
        }
        return res;
    }

    private mergeClass(item: _STColumn): void {
        const builtIn: string[] = item._isTruncate ? ["text-truncate"] : [];
        const raw = item.className;
        if (!raw) {
            const typeClass = ({number: "text-right", date: "text-center"} as Record<string, string>)[item.type!];
            if (typeClass) {
                builtIn.push(typeClass);
            }
            item._className = builtIn;
            return;
        }
        if (!Array.isArray(raw) && typeof raw === "object") {
            const classes: NgClassInterface = raw as NgClassInterface;
            builtIn.forEach(key => (classes[key] = true));
            item._className = classes;
            return;
        }
        item._className = [...new Set([...builtIn, ...(Array.isArray(raw) ? raw as string[] : [raw as string])])].filter(w => !!w);
    }

    process(list: STColumn[], options: STColumnSourceProcessOptions):
        { columns: _STColumn[]; headers: _STHeader[][]; headerWidths: string[] | null } {
        if (!list || list.length === 0) {
            return {columns: [], headers: [], headerWidths: null};
        }
        let checkboxCount = 0;
        let radioCount = 0;
        const columns: _STColumn[] = [];

        const processItem = (item: _STColumn): _STColumn => {
            if (item.index) {
                if (!Array.isArray(item.index)) {
                    item.index = item.index.toString().split(".");
                }
                item.indexKey = item.index.join(".");
            }
            const title = (typeof item.title === "string" ? {text: item.title} : item.title) ?? {};
            if (title.text) {
                title._text = this.dom.bypassSecurityTrustHtml(title.text);
            }
            item.title = title;

            if (item.type === "checkbox") {
                ++checkboxCount;
                item.width = item.width || "50px";
            }
            if (item.type === "radio") {
                ++radioCount;
                item.width = item.width || "50px";
            }
            if (item.type === "date") {
                item.dateFormat = item.dateFormat ?? ST_CONFIG.dateFormat;
            }
            if (item.type === "link" && typeof item.click !== "function") {
                item.type = "";
            }
            if (item.type === "widget" && (item.widget == null || !this.widgets.has(item.widget.type))) {
                console.warn(`[st] no widget for type "${item.widget?.type}"`);
                item.type = "";
            }
            item._isTruncate = !!item.width && options.widthMode.strictBehavior === "truncate";
            this.mergeClass(item);
            if (typeof item.width === "number") {
                item._width = item.width;
                item.width = `${item.width}px`;
            }
            // Never narrower than its title, in any language: the text, the padding and the marks
            // beside it. A width declared, or dragged and kept, below that is raised to it.
            const least = title.text ? titleTextWidth(title.text) + 26 + (item.sort ? 20 : 0)
                + (item.filter ? 20 : 0) + (title.optionalHelp ? 18 : 0) : 0;
            if (least && typeof item.width === "string" && item.width.endsWith("px") && parseFloat(item.width) < least) {
                item._width = least;
                item.width = `${least}px`;
            }
            item._left = false;
            item._right = false;
            item.safeType = item.safeType ?? options.safeType;
            item._sort = this.sortCoerce(item);
            item.filter = this.filterCoerce(item) as STColumnFilter;
            item.buttons = this.btnCoerce(item.buttons!);
            item.resizable = {
                disabled: true,
                bounds: "window",
                minWidth: 60,
                maxWidth: 360,
                preview: false,
                ...options.resizable,
                ...(typeof item.resizable === "boolean" ? ({disabled: !item.resizable} as STResizable) : item.resizable)
            };
            item.resizable.minWidth = Math.max(item.resizable.minWidth ?? 60, least);
            item.resizable.maxWidth = Math.max(item.resizable.maxWidth ?? 360, least);
            return item;
        };

        const processList = (data: _STColumn[]): void => {
            for (const item of data) {
                columns.push(processItem(item));
                if (Array.isArray(item.children)) {
                    processList(item.children);
                }
            }
        };

        const copyList = this.cleanCond(list as _STColumn[]);
        processList(copyList);
        if (checkboxCount > 1) {
            throw new Error(`[st]: just only one column checkbox`);
        }
        if (radioCount > 1) {
            throw new Error(`[st]: just only one column radio`);
        }
        this.fixedCoerce(columns);
        return {
            columns: columns.filter(w => !Array.isArray(w.children) || w.children.length === 0),
            ...this.genHeaders(copyList)
        };
    }

    // whether a filter is in force: something is typed in it
    updateDefault(filter: STColumnFilter): this {
        filter.default = !!filter.value;
        return this;
    }

    cleanFilter(col: _STColumn): this {
        const f = col.filter!;
        f.default = false;
        f.value = undefined;
        return this;
    }
}
