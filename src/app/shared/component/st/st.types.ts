import type {SafeHtml} from "@angular/platform-browser";
import type {NgClassType} from "ng-zorro-antd/core/types";
import type {STColumn, STColumnButton, STColumnSafeType, STData, STIcon, STSortMap} from "./st.interfaces";

// What the table makes of the columns and rows it is given. Not part of its contract.

export type _STTdNotifyType = "checkbox" | "radio";

export interface _STTdNotify {
    type: _STTdNotifyType;
    item: STData;
    col: _STColumn;
}

export interface _STColumn extends STColumn {
    children?: _STColumn[];
    indexKey?: string;
    // text wider than the column is cut short
    _isTruncate?: boolean;
    _className?: string | string[] | Set<string> | Record<string, any> | null;
    _sort: STSortMap;
    _width?: number;
    _left: string | boolean;
    _right: string | boolean;
}

export interface _STHeader {
    hasSubColumns: boolean;
    colSpan: number;
    rowSpan: number;
    column: _STColumn;
}

export interface _STColumnButton<T extends STData = any> extends STColumnButton<T> {
    _text?: string;
    _className?: NgClassType | null;
    _icon?: STIcon | null;
    children?: Array<_STColumnButton<T>>;
}

export interface _STDataValue {
    text: string;
    _text: SafeHtml;
    org?: any;
    safeType: STColumnSafeType;
    buttons?: _STColumnButton[];
}
