import {DecimalPipe} from "@angular/common";
import {inject, Injectable} from "@angular/core";
import {DomSanitizer} from "@angular/platform-browser";
import {DatePipe} from "@delon/theme";
import {deepCopy, deepGet} from "@delon/util/other";
import type {
    STColumn,
    STData,
    STIcon,
    STPage,
    STSortMap
} from "./st.interfaces";
import type {_STColumn, _STColumnButton, _STDataValue, _STHeader} from "./st.types";

export interface STDataSourceOptions {
    pi: number;
    ps: number;
    data?: STData[];
    total: number;
    page: STPage;
    columns: _STColumn[];
    headers: _STHeader[][];
}

export interface STDataSourceResult {
    // whether the pager shows
    pageShow: boolean;
    // undefined where the host is in charge of the value
    pi: number;
    total: number;
    list: STData[];
}

// Turns the rows a host hands over into the rows on screen: sorted, filtered and cut to a page
// where the table pages itself, with the text of every cell worked out once.
@Injectable()
export class STDataSource {
    private readonly datePipe = inject(DatePipe, {host: true});
    private readonly numberPipe = inject(DecimalPipe, {host: true});
    private readonly dom = inject(DomSanitizer);
    // the row of the host each row on screen was copied from
    private readonly sources = new WeakMap<STData, STData>();

    sourceOf(row: STData): STData | undefined {
        return this.sources.get(row);
    }

    process(options: STDataSourceOptions): STDataSourceResult {
        const {data, total, page, pi, ps, columns, headers} = options;
        let retPi: number;
        let retTotal: number;
        let list = (data ?? []).map(row => {
            const copy = deepCopy(row) as STData;
            this.sources.set(copy, row);
            return copy;
        });
        const sorterFn = this.getSorterFn(headers);
        if (sorterFn) {
            list = list.sort(sorterFn);
        }
        columns.filter(w => w.filter).forEach(c => {
            const filter = c.filter!;
            const onFilter = filter.fn;
            if (typeof onFilter !== "function") return;
            list = list.filter(record => onFilter(filter, record));
        });
        if (page.front) {
            const maxPageIndex = Math.ceil(list.length / ps);
            retPi = Math.max(1, pi > maxPageIndex ? maxPageIndex : pi);
            retTotal = list.length;
            if (page.show === true) {
                list = list.slice((retPi - 1) * ps, retPi * ps);
            }
        }
        return {
            pi: retPi,
            total: retTotal,
            list: this.optimizeData({result: list, columns}),
            pageShow: typeof page.show === "undefined" ? (retTotal ?? total) > ps : page.show
        };
    }

    private get(item: STData, col: _STColumn, idx: number): _STDataValue {
        try {
            const safeHtml = col.safeType === "safeHtml";
            if (col.format) {
                const formatRes = col.format(item, col, idx) ?? "";
                return {
                    text: formatRes,
                    _text: safeHtml ? this.dom.bypassSecurityTrustHtml(formatRes) : formatRes,
                    org: formatRes,
                    safeType: col.safeType!
                };
            }
            const value = deepGet(item, col.index as string[], col.default);
            let text = value;
            switch (col.type) {
                case "number":
                    // what is not a number is shown as it is, the pipe would refuse it
                    text = value == null || value === "" || isNaN(+value) ? value : this.numberPipe.transform(value);
                    break;
                case "date":
                    text = value == null || value === col.default || (typeof value === "number" && value <= 0)
                        ? col.default : this.datePipe.transform(value, col.dateFormat);
                    break;
            }
            if (text == null) text = "";
            return {
                text,
                _text: safeHtml ? this.dom.bypassSecurityTrustHtml(text) : text,
                org: value,
                safeType: col.safeType!,
                buttons: []
            };
        } catch (ex) {
            const text = `INVALID DATA`;
            console.error(`Failed to get data`, item, col, ex);
            return {text, _text: text, org: text, buttons: [], safeType: "text"};
        }
    }

    // works out the text and the buttons of every cell, and the class of every row
    optimizeData(options: { columns: _STColumn[]; result: STData[] }): STData[] {
        const {result, columns} = options;
        for (let i = 0, len = result.length; i < len; i++) {
            result[i]._values = columns.map(c => Array.isArray(c.buttons) && c.buttons.length > 0
                ? {buttons: this.genButtons(c.buttons as _STColumnButton[], result[i], c), _text: ""}
                : this.get(result[i], c, i));
            result[i]._rowClassName = result[i].className || "";
        }
        return result;
    }

    // the buttons of one row: the ones its `iif` lets through, with text, class and icon settled
    private genButtons(_btns: _STColumnButton[], item: STData, col: STColumn): _STColumnButton[] {
        const pick = (btns: _STColumnButton[]): _STColumnButton[] => deepCopy(btns).filter(btn => {
            const result = typeof btn.iif === "function" ? btn.iif(item, btn, col) : true;
            const isRenderDisabled = btn.iifBehavior === "disabled";
            btn._result = result;
            btn._disabled = !result && isRenderDisabled;
            if (Array.isArray(btn.children)) {
                if (btn.children.length > 0) {
                    btn.children = pick(btn.children);
                } else {
                    return false;
                }
            }
            return result || isRenderDisabled;
        });
        const settle = (btns: _STColumnButton[]): _STColumnButton[] => {
            for (const btn of btns) {
                btn._text = typeof btn.text === "function" ? btn.text(item, btn) : (btn.text ?? "");
                btn._className = typeof btn.className === "function" ? btn.className(item, btn) : btn.className;
                btn._icon = typeof btn.icon === "function" ? btn.icon(item, btn) : (btn.icon as STIcon);
                if (btn.children?.length) {
                    btn.children = settle(btn.children!);
                }
            }
            return btns;
        };
        return settle(pick(_btns));
    }

    // #region sort

    private getValidSort(headers: _STHeader[][]): STSortMap[] {
        return headers.reduce((a, header) => a.concat(...header
            .map(i => i.column)
            .filter(item => item._sort && item._sort.enabled && item._sort.default)
            .map(item => item._sort!)), [] as STSortMap[]);
    }

    private getSorterFn(headers: _STHeader[][]): ((a: STData, b: STData) => number) | void {
        const sortItem = this.getValidSort(headers)[0];
        if (!sortItem || typeof sortItem.compare !== "function") {
            return;
        }
        return (a: STData, b: STData) => {
            const result = sortItem.compare!(a, b);
            return result !== 0 && sortItem.default === "descend" ? -result : result;
        };
    }

    // the order in force, as the parameter a host would send to its server
    getReqSortMap(headers: _STHeader[][]): Record<string, string> {
        const sort = this.getValidSort(headers)[0];
        return sort ? {[sort.key as string]: ((sort.reName ?? {})[sort.default!] ?? sort.default) as string} : {};
    }

    // #endregion
}
