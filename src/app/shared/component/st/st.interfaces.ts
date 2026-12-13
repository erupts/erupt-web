import type {CdkDragDrop, CdkDragEnter, CdkDragExit, CdkDragSortEvent} from "@angular/cdk/drag-drop";
import type {ElementRef, TemplateRef} from "@angular/core";
import type {ThemeType} from "@ant-design/icons-angular";
import type {NgClassType, NgStyleInterface} from "ng-zorro-antd/core/types";
import type {NzTablePaginationType, NzTableSortOrder} from "ng-zorro-antd/table";
import type {STComponent} from "./st.component";

/**
 * The contract of erupt's table (`st`). It began as the `st` of @delon/abc 21.2 and was cut down
 * to what erupt uses: rows are always handed over as an array, never fetched by the table.
 */

// how the text of a cell is put into the page
export type STColumnSafeType = "text" | "html" | "safeHtml";

export interface STWidthMode {
    // strict: the columns keep the widths they are given
    type?: "strict" | "default";
    // what a cell does with text wider than its column
    strictBehavior?: "wrap" | "truncate";
}

export interface STResetColumnsOption {
    pi?: number;
    ps?: number;
    columns?: STColumn[];
    // drop the rows on screen before the columns change
    preClearData?: boolean;
    // lay the data out again once the columns changed
    emitReload?: boolean;
}

export interface STLoadOptions {
    toTop?: boolean;
}

export interface STPage {
    // the table pages the rows itself; false when its host hands it one page at a time
    front?: boolean;
    position?: "top" | "bottom" | "both";
    type?: NzTablePaginationType;
    placement?: "left" | "center" | "right";
    show?: boolean;
    showSize?: boolean;
    pageSizes?: number[];
    showQuickJumper?: boolean;
    simple?: boolean;
    // the text of the total, or true for the one of the language
    total?: string | boolean;
    toTop?: boolean;
    toTopOffset?: number;
}

export interface STData {
    checked?: boolean;
    disabled?: boolean;
    // class of the row
    className?: string;

    // kept by the table: the cells of the row and its class
    _values?: any;
    _rowClassName?: any;
    [key: string]: any;
}

export interface STColumn<T extends STData = any> {
    key?: string;
    title?: string | STColumnTitle;
    index?: keyof T | (string & { _?: never }) | string[] | null;
    type?: "" | "checkbox" | "radio" | "link" | "number" | "date" | "widget";
    // a link cell was clicked; the event tells what in the cell (one of several pictures, say)
    click?: (record: T, instance?: STComponent, event?: Event) => any;
    buttons?: Array<STColumnButton<T>>;
    // a template of the host that draws the cells
    render?: TemplateRef<void> | TemplateRef<{ $implicit: T; index: number }>;
    width?: string | number;
    sort?: true | STColumnSort<T> | "ascend" | "descend" | string;
    filter?: STColumnFilter<T>;
    format?: (item: T, col: STColumn, index: number) => string;
    safeType?: STColumnSafeType;
    className?: NgClassType;
    dateFormat?: string;
    // shown where the row holds no value
    default?: string;
    fixed?: "left" | "right";
    // false leaves the column out
    iif?: (item: STColumn<T>) => boolean;
    // false hides the column until its user shows it
    show?: boolean;
    // neighbours of the same group go under one title of that name
    group?: string;
    // its cells may be edited where they stand, by the editor of the table (`cellEditor`)
    editable?: boolean;
    widget?: STWidgetColumn<T>;
    // columns under a shared title
    children?: Array<STColumn<T>>;
    colSpan?: number;
    rowSpan?: number;
    resizable?: STResizable | boolean;
}

// what its user made of one column
export interface STColumnState {
    show?: boolean;
    width?: string | number;
    // null: not pinned, though declared so
    fixed?: "left" | "right" | null;
    // the width a column without one of its own holds while pinned
    pinWidth?: string | number;
}

// what its user made of the columns of a table
export interface STColumnsState {
    columns?: Record<string, STColumnState>;
    // the keys of the columns, in the order they are shown in
    order?: string[];
}

// where the state of the columns is kept between visits
export interface STColumnStore {
    load(): STColumnsState | null | undefined;

    save(state: STColumnsState): void;
}

// a column its user may hide, pin and move, as a list of settings would show it
// one cell while it is edited: what the editor template is given, and the handlers of the host
export interface STCellEdit<T extends STData = any> {
    record: T;
    index: number;
    column: STColumn<T>;
    // the corner of the cell the editor opened at: bottomLeft, bottomRight, topLeft or topRight
    placement: string;
    // saves what was entered and closes the editor (Enter, Tab)
    commit(): void;
    // closes the editor and leaves the cell as it was (Escape, a click elsewhere)
    cancel(): void;
}

// How a host edits the cells of the `editable` columns. The table knows which cell is open, moves
// between cells by the keyboard and places the editor; the host draws it and saves the value.
export interface STCellEditor<T extends STData = any> {
    // false: this row does not let this cell be edited
    allow?(record: T, column: STColumn<T>): boolean;
    // the cell is about to open; false when the host edits it in a way of its own, and no editor opens
    open?(edit: STCellEdit<T>): boolean | void;
    // saves what was entered, then tells how it went: `done(false)` keeps the editor open
    commit(edit: STCellEdit<T>, done: (saved?: boolean) => void): void;
    // the editor is gone, saved or not
    close?(edit: STCellEdit<T>): void;
}

export interface STColumnChoice {
    key: string;
    title: string;
    show: boolean;
    fixed?: "left" | "right";
}

export interface STWidgetColumn<T extends STData = any> {
    type: string;
    params?: (options: { record: T; column: STColumn }) => Record<string, unknown>;
}

export interface STColumnTitle {
    _text?: any;
    [key: string]: any;

    text?: string;
    // a template of the host that draws the title, given the column
    render?: TemplateRef<{ $implicit: STColumn }>;
    optional?: string;
    optionalHelp?: string;
}

export interface STColumnSort<T extends STData = any> {
    default?: "ascend" | "descend" | null;
    // orders the rows the table holds; null leaves the order to the host (which sorts on its server)
    compare?: ((a: T, b: T) => number) | null;
    key?: string | null;
    reName?: { ascend?: string; descend?: string };
    directions?: NzTableSortOrder[];
}

export interface STSortMap<T extends STData = any> extends STColumnSort<T> {
    [key: string]: any;

    enabled?: boolean;
}

export interface STColumnFilter<T extends STData = any> {
    // a text typed in
    type?: "keyword";
    // what was typed
    value?: any;
    // whether a row passes; asked for every row, with nothing typed as well
    fn?: ((filter: STColumnFilter<T>, record: T) => boolean) | null;
    // the filter is in force
    default?: boolean;
    icon?: string | STIcon;
    confirmText?: string;
    clearText?: string;
    key?: string | null;
    showOPArea?: boolean;
    placeholder?: string;
}

export interface STIcon {
    type: string;
    theme?: ThemeType;
    spin?: boolean;
    twoToneColor?: string;
    iconfont?: string;
}

export interface STColumnButton<T extends STData = any> {
    text?: string | ((record: T, btn: STColumnButton<T>) => string);
    icon?: string | STIcon | ((record: T, btn: STColumnButton<T>) => STIcon | null | undefined);
    // del: asks before it acts; divider: a rule between the buttons of a menu
    type?: "none" | "del" | "link" | "divider";
    click?: (record: T, modal?: any, instance?: STComponent) => any;
    pop?: boolean | string | STColumnButtonPop;
    // the buttons of a menu that opens from this one
    children?: Array<STColumnButton<T>> | null;
    iif?: (item: T, btn: STColumnButton<T>, column: STColumn) => boolean;
    // a button whose `iif` fails is left out, or shown but dead
    iifBehavior?: IifBehaviorType;
    tooltip?: string;
    className?: NgClassType | ((record: T, btn: STColumnButton<T>) => NgClassType | null | undefined);

    // kept by the table: whether `iif` let the button through for the row
    _result?: boolean;
    _disabled?: boolean;
    [key: string]: any;
}

export type IifBehaviorType = "hide" | "disabled";

export interface STColumnButtonPop<T extends STData = any> {
    title?: string;
    trigger?: "click" | "focus" | "hover";
    placement?: "top" | "left" | "right" | "bottom" | "topLeft" | "topRight" | "bottomLeft" | "bottomRight"
        | "leftTop" | "leftBottom" | "rightTop" | "rightBottom";
    overlayClassName?: string;
    overlayStyle?: NgStyleInterface;
    cancelText?: string;
    okText?: string;
    okType?: "primary" | "ghost" | "dashed" | "danger" | "default";
    icon?: string;
    // true skips the question
    condition?: (item: T) => boolean;
}

export type STChangeType = "checkbox" | "radio" | "sort" | "click" | "dblClick" | "resize";

export interface STChange<T extends STData = any> {
    type: STChangeType;
    pi: number;
    ps: number;
    total: number;
    checkbox?: T[];
    radio?: T;
    sort?: STChangeSort;
    click?: STChangeRowClick<T>;
    dblClick?: STChangeRowClick<T>;
    resize?: STColumn;
}

export interface STChangeSort {
    value?: "ascend" | "descend";
    map?: Record<string, string>;
    column?: STColumn;
}

export interface STChangeRowClick<T extends STData = any> {
    e?: Event;
    item?: T;
    index?: number;
}

export interface STColumnGroupType {
    column: STColumn;
    colStart: number;
    colEnd?: number;
    colSpan?: number;
    rowSpan?: number;
    hasSubColumns?: boolean;
}

export interface STResizable {
    disabled?: boolean;
    bounds?: "window" | "parent" | ElementRef<HTMLElement>;
    maxWidth?: number;
    minWidth?: number;
    preview?: boolean;
}

export interface STDragOptions {
    dropped?: (e: CdkDragDrop<any, any, any>) => void;
    entered?: (e: CdkDragEnter<any>) => void;
    exited?: (e: CdkDragExit<any>) => void;
    sorted?: (e: CdkDragSortEvent<any>) => void;
    // a row is taken only by the grip at the left of its first cell, the rest of the row stays
    // free for what is in its cells (controls); without it the whole row is taken
    handle?: boolean;
}

// what the table falls back on where its host says nothing
export interface STConfig {
    page: STPage;
    pop: STColumnButtonPop;
    btnIcon: Partial<STIcon>;
    widthMode: STWidthMode;
    iifBehavior: IifBehaviorType;
    safeType: STColumnSafeType;
    dateFormat: string;
    sortDirections?: NzTableSortOrder[];
    sortReName?: { ascend?: string; descend?: string };
}
