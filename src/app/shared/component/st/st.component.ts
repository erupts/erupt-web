import {DragDropModule, moveItemInArray} from "@angular/cdk/drag-drop";
import {CdkConnectedOverlay, ConnectedOverlayPositionChange, ConnectedPosition} from "@angular/cdk/overlay";
import type {CdkVirtualScrollViewport} from "@angular/cdk/scrolling";
import {DecimalPipe, DOCUMENT, NgTemplateOutlet} from "@angular/common";
import {
    afterNextRender,
    AfterViewInit,
    booleanAttribute,
    ChangeDetectionStrategy,
    ChangeDetectorRef,
    Component,
    DestroyRef,
    effect,
    ElementRef,
    EventEmitter,
    inject,
    Injector,
    input,
    NgZone,
    Input,
    numberAttribute,
    OnChanges,
    Output,
    SimpleChange,
    SimpleChanges,
    TemplateRef,
    TrackByFunction,
    ViewChild,
    ViewEncapsulation
} from "@angular/core";
import {FormsModule} from "@angular/forms";
import {DatePipe, DelonLocaleService} from "@delon/theme";
import {deepMergeKey} from "@delon/util/other";
import {NzCheckboxComponent} from "ng-zorro-antd/checkbox";
import {NzDividerComponent} from "ng-zorro-antd/divider";
import {NzDropdownModule} from "ng-zorro-antd/dropdown";
import {NzIconDirective} from "ng-zorro-antd/icon";
import {NzMenuModule} from "ng-zorro-antd/menu";
import {NzPopconfirmDirective} from "ng-zorro-antd/popconfirm";
import {NzRadioComponent} from "ng-zorro-antd/radio";
import {NzResizableModule, NzResizeEvent} from "ng-zorro-antd/resizable";
import {NzTableComponent, NzTableModule} from "ng-zorro-antd/table";
import {NzTooltipDirective} from "ng-zorro-antd/tooltip";
import {skip} from "rxjs";
import {arrange, choosable, columnKey, FLEX_COLUMN_WIDTH} from "./st-column-state";
import {STColumnSource} from "./st-column-source";
import {STDataSource} from "./st-data-source";
import {STFilterComponent} from "./st-filter.component";
import {STWidgetHostDirective} from "./st-widget";
import {ST_CONFIG} from "./st.config";
import {STOverflowTip} from "./st-overflow-tip";
import type {
    STCellEdit,
    STCellEditor,
    STChange,
    STChangeType,
    STColumn,
    STColumnButton,
    STColumnChoice,
    STColumnsState,
    STColumnState,
    STColumnStore,
    STData,
    STDragOptions,
    STLoadOptions,
    STPage,
    STResetColumnsOption,
    STResizable,
    STSortMap,
    STWidthMode
} from "./st.interfaces";
import type {_STColumn, _STHeader, _STTdNotify, _STTdNotifyType} from "./st.types";

// `scroll.y` of a table that fills its container
export const ST_FILL = "fill";
// `scroll.x` of a table as wide as its columns ask for
export const ST_FIT = "fit";

// One cell of the table: its text by the type of the column, or its buttons.
@Component({
    selector: "st-td",
    templateUrl: "./st-td.component.html",
    changeDetection: ChangeDetectionStrategy.OnPush,
    encapsulation: ViewEncapsulation.None,
    imports: [
        FormsModule,
        NzTooltipDirective,
        NgTemplateOutlet,
        NzPopconfirmDirective,
        NzIconDirective,
        NzCheckboxComponent,
        NzRadioComponent,
        STWidgetHostDirective,
        NzDropdownModule,
        NzMenuModule,
        NzDividerComponent
    ]
})
export class STTdComponent {
    private readonly stComp = inject(STComponent, {host: true});

    @Input() c!: _STColumn;
    @Input() cIdx!: number;
    @Input() data!: STData[];
    @Input() i!: STData;
    @Input() index!: number;
    @Output() readonly n = new EventEmitter<_STTdNotify>();

    private report(type: _STTdNotifyType): void {
        this.n.emit({type, item: this.i, col: this.c});
    }

    _checkbox(value: boolean): void {
        this.i.checked = value;
        this.report("checkbox");
    }

    _radio(): void {
        this.data.filter(w => !w.disabled).forEach(i => (i.checked = false));
        this.i.checked = true;
        this.report("radio");
    }

    _link(e: Event): boolean {
        this._stopPropagation(e);
        this.c.click!(this.i, this.stComp, e);
        return false;
    }

    _stopPropagation(ev: Event): void {
        ev.preventDefault();
        ev.stopPropagation();
    }

    _btn(btn: STColumnButton, ev?: Event): void {
        ev?.stopPropagation();
        btn.click?.(this.i, undefined, this.stComp);
    }
}

/**
 * The table of erupt: columns declared as data (`STColumn`), rows handed over as an array. It
 * sorts, filters and pages what it is given, or leaves that to a host that reads one page at a
 * time (`page.front: false`), and tells every change through `change`.
 *
 * It began as the `st` of @delon/abc 21.2 and is erupt's own now: cut down to what erupt uses
 * (no remote data, export, expand rows, context menu, statistics or sorting by several columns), and free to grow.
 */
@Component({
    selector: "st",
    exportAs: "st",
    templateUrl: "./st.component.html",
    providers: [STDataSource, STColumnSource, DatePipe, DecimalPipe],
    host: {
        "[class.st]": `true`,
        "[class.st__p-left]": `page.placement === 'left'`,
        "[class.st__p-center]": `page.placement === 'center'`,
        "[class.st__width-strict]": `widthMode.type === 'strict'`,
        "[class.st__nowrap]": `widthMode.strictBehavior !== 'wrap'`,
        "[class.st__fill]": `filling`,
        "[style.--st-rows-height.px]": `filling && virtualScroll ? _data.length * _itemSize : null`,
        "[class.st__sticky]": `sticky`,
        "[style.--st-y]": `sticky && !filling ? scroll.y : null`,
        "[class.ant-table-rep]": `responsive`
    },
    changeDetection: ChangeDetectionStrategy.OnPush,
    encapsulation: ViewEncapsulation.None,
    imports: [
        FormsModule,
        NzTableModule,
        NzTooltipDirective,
        NzCheckboxComponent,
        NzResizableModule,
        NgTemplateOutlet,
        NzIconDirective,
        STFilterComponent,
        STTdComponent,
        DragDropModule,
        CdkConnectedOverlay
    ]
})
export class STComponent implements AfterViewInit, OnChanges {
    private readonly el: HTMLElement = inject(ElementRef).nativeElement;
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly doc = inject(DOCUMENT);
    private readonly zone = inject(NgZone);
    private readonly destroyRef = inject(DestroyRef);
    private readonly injector = inject(Injector);
    private readonly columnSource = inject(STColumnSource);
    private readonly dataSource = inject(STDataSource);

    private totalTpl = ``;
    private inied = false;
    private _page: STPage = {...ST_CONFIG.page};
    private _widthMode: STWidthMode = {...ST_CONFIG.widthMode};
    _widthConfig: string[] = [];
    locale = inject(DelonLocaleService).valueSignal("st");
    _loading = false;
    _data: STData[] = [];
    readonly _skeletonRows = Array.from({length: 10}, () => ({}));
    _isPagination = true;
    _allChecked = false;
    _allCheckedDisabled = false;
    _indeterminate = false;
    _headers: _STHeader[][] = [];
    _columns: _STColumn[] = [];
    @ViewChild("table") readonly orgTable!: NzTableComponent<STData>;

    @Input()
    get page(): STPage {
        return this._page;
    }

    set page(value: STPage) {
        this._page = {...ST_CONFIG.page, ...value};
        this.updateTotalTpl();
    }

    @Input() data?: STData[];
    @Input() columns?: STColumn[] | null;
    @Input({transform: (v: unknown) => numberAttribute(v, 10)}) ps = 10;
    @Input({transform: (v: unknown) => numberAttribute(v, 1)}) pi = 1;
    @Input({transform: (v: unknown) => numberAttribute(v, 0)}) total = 0;
    @Input() loading: boolean | null = null;
    @Input({transform: booleanAttribute}) bordered = false;
    @Input() size: "small" | "middle" | "default" = "default";
    /**
     * The box the table scrolls in. `y: "fill"` makes the table as tall as its rows and no taller
     * than the room its container leaves it: the rows then scroll under the titles. That needs a
     * container of a set height that lays the table out as a flex item which may shrink.
     * `x: "fit"` makes it as wide as its columns ask for (a column without a width counts as 200px),
     * so it scrolls sideways once they no longer fit, whatever its user hides, widens or pins.
     */
    @Input() scroll: { x?: string | null; y?: string | null } = {x: null, y: null};

    get filling(): boolean {
        return this.scroll?.y === ST_FILL;
    }

    // The titles and the rows share one scroll box, where the titles stick to its top: they move
    // sideways as one, drawn in the same frame. (Given a height, nz-table puts the titles in a box
    // of their own and moves it after every scroll of the rows, which shows as the titles lagging.)
    // Virtual rows need nz-table's own viewport, so they keep the two boxes.
    get sticky(): boolean {
        return !!this.scroll?.y && !this.virtualScroll;
    }

    // what nz-table is given: a height only for virtual rows, the style sets the real one
    _scroll: { x?: string | null; y?: string | null } = this.scroll;
    // the width the columns ask for
    private fitWidth = 0;

    // takes the width the columns ask for; true when the scroll box changed with it
    private fit(): boolean {
        const x = this._scroll?.x;
        this.fitWidth = this._columns.reduce((sum, col) => sum
            + (typeof col.width === "string" && col.width.endsWith("px") && parseFloat(col.width) || FLEX_COLUMN_WIDTH), 0);
        this.layoutScroll();
        return this._scroll?.x !== x;
    }

    private layoutScroll(): void {
        const x = this.scroll?.x === ST_FIT ? `${this.fitWidth}px` : this.scroll?.x;
        const y = this.sticky ? null : this.filling ? "100%" : this.scroll?.y;
        if (x !== this._scroll?.x || y !== this._scroll?.y) {
            this._scroll = {...this.scroll, x, y};
        }
    }

    /**
     * Where what the user makes of the columns is kept: which show, how wide, pinned to which
     * side, in which order. With a store the titles can also be dragged into another order.
     * Without one the table still obeys `showColumn`, `pinColumn` and `moveColumn`, until it is gone.
     */
    @Input() columnStore?: STColumnStore | null;
    private state: STColumnsState = {};
    // the columns the user may hide, pin and move, in the order they are in
    columnChoices: STColumnChoice[] = [];

    private loadState(): void {
        const saved = this.columnStore?.load();
        this.state = {columns: {...saved?.columns}, order: [...(saved?.order ?? [])]};
    }

    private patchColumn(key: string, patch: STColumnState): void {
        this.state = {...this.state, columns: {...this.state.columns, [key]: {...this.state.columns?.[key], ...patch}}};
    }

    // the state changed: it is kept, and the columns are laid out by it
    private stateChanged(): this {
        this.columnStore?.save(this.state);
        return this.inied ? this.remeasure() : this;
    }

    showColumn(key: string, show: boolean): this {
        this.patchColumn(key, {show});
        return this.stateChanged();
    }

    // Pins a column to a side, or lets it go (null). With no side said it goes on to the next: left, right, free.
    pinColumn(key: string, fixed?: "left" | "right" | null): this {
        if (fixed === undefined) {
            const now = this.columnChoices.find(col => col.key === key)?.fixed;
            fixed = now == null ? "left" : now === "left" ? "right" : null;
        }
        const patch: STColumnState = {fixed};
        // a pinned column sticks by its width: one that shares the room left keeps the width it has on screen
        const th = Array.from(this.el.querySelectorAll<HTMLElement>("thead th[data-col]"))
            .find(it => it.dataset["col"] === key && it.offsetParent != null);
        if (fixed && th != null) {
            patch.pinWidth = `${Math.round(th.getBoundingClientRect().width)}px`;
        }
        this.patchColumn(key, patch);
        return this.stateChanged();
    }

    // moves a column to the place of another, which makes room
    moveColumn(key: string, toKey: string): this {
        const order = this.columnChoices.map(col => col.key);
        const from = order.indexOf(key);
        const to = order.indexOf(toKey);
        if (from === -1 || to === -1 || from === to) return this;
        moveItemInArray(order, from, to);
        this.state = {...this.state, order};
        return this.stateChanged();
    }

    // a double click on the edge of a title gives its column the width it was declared with
    _resetWidth(col: _STColumn): void {
        const key = columnKey(col);
        if (key == null || this.state.columns?.[key]?.width == null) return;
        this.patchColumn(key, {width: undefined});
        this.stateChanged();
    }

    // gives every column the width it was declared with
    resetColumnWidths(): this {
        const columns: Record<string, STColumnState> = {};
        Object.entries(this.state.columns ?? {}).forEach(([key, {width, ...rest}]) => (columns[key] = rest));
        this.state = {...this.state, columns};
        return this.stateChanged();
    }

    // the titles can be dragged into another order: where that order is kept, and no title spans several
    get reorderable(): boolean {
        return this.columnStore != null && this._headers.length === 1;
    }

    _movable(col?: _STColumn): boolean {
        return this.reorderable && col != null && !col.fixed && choosable(col);
    }

    // a title may only be dropped among the titles that move
    readonly _canDropAt = (index: number): boolean => this._movable(this._headers[0]?.[index]?.column);

    _dropColumn(e: { previousIndex: number; currentIndex: number }): void {
        const row = this._headers[0] ?? [];
        const from = row[e.previousIndex]?.column;
        const to = row[e.currentIndex]?.column;
        if (from != null && to != null && from !== to) {
            this.moveColumn(columnKey(from)!, columnKey(to)!);
        }
    }

    // rows dragged into another order; `true` reorders the rows on screen, an object takes over
    drag = input<STDragOptions | null, unknown>(null, {
        transform: v => {
            const obj: STDragOptions | null = typeof v === "object" ? v : booleanAttribute(v) ? {} : null;
            if (obj == null) return null;
            if (typeof obj.dropped !== "function") {
                obj.dropped = e => {
                    moveItemInArray(this._data, e.previousIndex, e.currentIndex);
                    this.refreshData();
                };
            }
            return obj;
        }
    });
    @Input()
    set widthMode(value: STWidthMode) {
        this._widthMode = {...ST_CONFIG.widthMode, ...value};
    }

    get widthMode(): STWidthMode {
        return this._widthMode;
    }

    private _resizable?: STResizable;

    // the columns can be dragged wider or narrower
    @Input()
    set resizable(val: STResizable | boolean | string) {
        this._resizable = typeof val === "object" ? val : {disabled: !booleanAttribute(val)};
    }

    // rows of the host's own, drawn below the data
    @Input() body?: TemplateRef<void> | null;
    @Input({transform: booleanAttribute}) responsive: boolean = true;
    @Output() readonly change = new EventEmitter<STChange>();
    @Input({transform: booleanAttribute}) virtualScroll = false;
    // the height of a row before one is on screen to be measured
    @Input({transform: numberAttribute}) virtualItemSize = 54;
    // the height virtual scrolling counts a row as: the one a row really has, once known
    _itemSize = this.virtualItemSize;
    @Input() trackBy: TrackByFunction<STData> = (_, item) => item;

    // the rows of the page on screen
    get list(): STData[] {
        return this._data;
    }

    get count(): number {
        return this._data.length;
    }

    // read for the first time (or after it was emptied): nothing to show yet but where the rows will be
    get _skeleton(): boolean {
        return this._loading && !this._data.length && !this.noColumns;
    }

    get noColumns(): boolean {
        return this.columns == null;
    }

    constructor() {
        // what a cell cuts short is read in a card on resting the pointer on it
        const tip = new STOverflowTip(this.el, this.doc, this.zone);
        this.destroyRef.onDestroy(() => tip.destroy());
        // the text of the total follows the language
        effect(() => {
            this.locale();
            if (this._columns.length > 0) {
                this.updateTotalTpl();
                this.cd();
            }
        });
    }

    cd(): this {
        this.cdr.detectChanges();
        return this;
    }

    // #region cell editing

    /**
     * Edits the cells of the `editable` columns where they stand. Such a cell takes the focus: the
     * arrows move to the next one, Enter, F2 or a double click opens it. In the editor Enter saves,
     * Escape gives up, Tab saves and opens the next cell (Shift+Tab the one before).
     */
    // Classes of the host's for a row and for a cell, by what the record holds. They are asked
    // for whenever the table is drawn; a new function is how the host says the answers changed.
    @Input() rowClassName?: ((record: STData, index: number) => string | null) | null;
    @Input() cellClassName?: ((record: STData, column: STColumn) => string | null) | null;
    // the classes a column gives its cells, as text: worked out once per column
    private readonly _columnClasses = new WeakMap<object, string>();

    private _classText(classes: any): string {
        return Array.isArray(classes) ? classes.join(" ")
            : classes && typeof classes === "object" ? Object.keys(classes).filter(name => classes[name]).join(" ")
                : classes || "";
    }

    _rowClass(record: STData, index: number): any {
        const more = this.rowClassName?.(record, index);
        return more ? this._classText(record._rowClassName) + " " + more : record._rowClassName;
    }

    _cellClass(record: STData, column: _STColumn): string {
        let own = this._columnClasses.get(column);
        if (own === undefined) {
            this._columnClasses.set(column, own = this._classText(column._className));
        }
        const more = this.cellClassName?.(record, column);
        return more ? own + " " + more : own;
    }
    @Input() cellEditor?: STCellEditor | null;
    // what the editor shows, given the cell (`STCellEdit`) it edits
    @Input() cellEditorTpl?: TemplateRef<{ $implicit: STCellEdit }> | null;
    // the cell that is open
    editing: STCellEdit | null = null;
    _editOrigin: HTMLElement | null = null;
    readonly _editPositions: ConnectedPosition[] = [
        {originX: "start", originY: "bottom", overlayX: "start", overlayY: "top"},
        {originX: "end", originY: "bottom", overlayX: "end", overlayY: "top"},
        {originX: "start", originY: "top", overlayX: "start", overlayY: "bottom"},
        {originX: "end", originY: "top", overlayX: "end", overlayY: "bottom"}
    ];
    @ViewChild(CdkConnectedOverlay) private readonly editOverlay?: CdkConnectedOverlay;
    // what was entered is on its way to the host: the editor stays as it is until that is settled
    private committing = false;
    // row and column of the cell last opened, and when it closed: it has the focus back after the rows are drawn anew
    private editAt: [number, number] = [0, 0];
    private editClosed = 0;

    _editable(item: STData, c: _STColumn): boolean {
        return !!this.cellEditor && !!c.editable && this.cellEditor.allow?.(item, c) !== false;
    }

    private cellOf(index: number, cIdx: number): HTMLElement | null {
        return this.el.querySelector(`tbody tr[data-index="${index}"] > td[data-col-index="${cIdx}"]`);
    }

    // opens the editor of a cell, by its row on screen and its column (or the place of the column)
    editCell(index: number, column: number | STColumn): void {
        const cIdx = typeof column === "number" ? column : this._columns.indexOf(column as _STColumn);
        const record = this._data[index];
        const c = this._columns[cIdx];
        if (this.editing || record == null || c == null || !this._editable(record, c)) return;
        const edit: STCellEdit = {
            record, index, column: c, placement: "bottomLeft",
            commit: () => this.commitEdit(),
            cancel: () => this.cancelEdit()
        };
        this.editAt = [index, cIdx];
        if (this.cellEditor!.open?.(edit) === false) return;
        this.editing = edit;
        this._editOrigin = this.cellOf(index, cIdx);
        this.cdr.markForCheck();
        this.focusEditor();
    }

    // once the editor is drawn, what is typed goes into it
    private focusEditor(): void {
        afterNextRender(() => (this.editOverlay?.overlayRef?.overlayElement
            .querySelector("input, textarea, [tabindex]:not([tabindex='-1'])") as HTMLElement | null)?.focus(),
            {injector: this.injector});
    }

    _editingAt(index: number, cIdx: number): boolean {
        return this.editing != null && this.editAt[0] === index && this.editAt[1] === cIdx;
    }

    // saves what was entered; `then` runs once it is saved and the editor has closed
    commitEdit(then?: () => void): void {
        const edit = this.editing;
        if (edit == null || this.committing) return;
        this.committing = true;
        this.cellEditor!.commit(edit, saved => {
            this.committing = false;
            if (saved === false) return;
            this.endEdit(edit);
            then?.();
        });
    }

    cancelEdit(): void {
        if (this.editing != null && !this.committing) {
            this.endEdit(this.editing);
        }
    }

    private endEdit(edit: STCellEdit): void {
        if (this.editing !== edit) return;
        this.editing = null;
        this._editOrigin = null;
        this.cellEditor?.close?.(edit);
        this.editClosed = Date.now();
        this.cdr.markForCheck();
        setTimeout(() => this.editing ?? this.cellOf(...this.editAt)?.focus());
    }

    // The rows were drawn anew (a save reads the page again): the editor holds on to its cell, or
    // the cell just closed has the focus back, which went with the row it was in
    private restoreEdit(): void {
        if (this.editing != null) {
            const record = this._data[this.editAt[0]];
            if (record == null) {
                this.committing = false;
                this.cancelEdit();
                return;
            }
            this.editing.record = record;
            this._editOrigin = this.cellOf(...this.editAt);
            this.cdr.markForCheck();
            if (this.doc.activeElement === this.doc.body) {
                this.focusEditor();
            }
        } else if (Date.now() - this.editClosed < 3000 && this.doc.activeElement === this.doc.body) {
            this.cellOf(...this.editAt)?.focus();
        }
    }

    // from a cell to the next that may be edited, by rows or by columns (as far as rows are drawn)
    private stepCell(index: number, cIdx: number, rows: number, cols: number): HTMLElement | null {
        for (let r = index + rows, c = cIdx + cols; this._data[r] && this._columns[c]; r += rows, c += cols) {
            if (this._editable(this._data[r], this._columns[c])) return this.cellOf(r, c);
        }
        return null;
    }

    // the cell that may be edited after (or before) one, reading on into the next row
    private nextCell(index: number, cIdx: number, back: boolean): [number, number] | null {
        const n = this._columns.length;
        const step = back ? -1 : 1;
        for (let p = index * n + cIdx + step; p >= 0 && p < this._data.length * n; p += step) {
            const at: [number, number] = [Math.floor(p / n), p % n];
            if (this._editable(this._data[at[0]], this._columns[at[1]])) return at;
        }
        return null;
    }

    _cellKey(e: KeyboardEvent, index: number, cIdx: number): void {
        if (this.editing) {
            // the editor did not take the focus: Escape still closes it
            if (e.key === "Escape") this.cancelEdit();
            return;
        }
        if (e.target !== e.currentTarget) return;
        const move = ({ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1]} as Record<string, number[]>)[e.key];
        if (move) {
            e.preventDefault();
            this.stepCell(index, cIdx, move[0], move[1])?.focus();
        } else if (e.key === "Enter" || e.key === "F2") {
            e.preventDefault();
            this.editCell(index, cIdx);
        }
    }

    _editKey(e: KeyboardEvent): void {
        const edit = this.editing;
        if (edit == null || e.isComposing) return;
        const target = e.target as HTMLElement;
        if (e.key === "Escape") {
            // an open list closes first
            if (target.closest(".ant-select-open")) return;
            e.preventDefault();
            this.cancelEdit();
        } else if (e.key === "Tab") {
            e.preventDefault();
            const to = this.nextCell(this.editAt[0], this.editAt[1], e.shiftKey);
            this.commitEdit(() => to && this.editCell(to[0], to[1]));
        } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey
            // Enter belongs to a control that picks from a list, and to a text of several lines
            || (target.nodeName === "INPUT" && !target.closest(".ant-select, .ant-picker, [role=combobox]")))) {
            e.preventDefault();
            this.commitEdit();
        }
    }

    _editPlaced({connectionPair: at}: ConnectedOverlayPositionChange): void {
        if (this.editing == null) return;
        this.editing.placement = (at.overlayY === "top" ? "bottom" : "top") + (at.overlayX === "start" ? "Left" : "Right");
        this.cdr.markForCheck();
    }

    // #endregion

    private refreshData(): this {
        this._data = [...this._data];
        return this.cd();
    }

    renderTotal(total: string, range: string[]): string {
        return this.totalTpl
            ? this.totalTpl.replace("{{total}}", total).replace("{{range[0]}}", range[0]).replace("{{range[1]}}", range[1])
            : "";
    }

    changeEmit(type: STChangeType, data?: any): void {
        const res: STChange = {type, pi: this.pi, ps: this.ps, total: this.total};
        if (data != null) {
            (res as any)[type] = data;
        }
        this.change.emit(res);
    }

    // #region data

    private updateTotalTpl(): void {
        const {total} = this.page;
        if (typeof total === "string" && total.length) {
            this.totalTpl = total;
        } else if (booleanAttribute(total)) {
            this.totalTpl = this.locale().total;
        } else {
            this.totalTpl = "";
        }
    }

    // lays the rows of `data` out again: sorted, filtered and cut to the page where the table pages itself
    private loadPageData(): this {
        // The rows on screen are copies made anew each time, so what was checked is told by the
        // row of the host a copy came from: sorting or filtering the same rows keeps their checks
        const checked = new Set(this._data.filter(w => w.checked).map(w => this.dataSource.sourceOf(w)));
        checked.delete(undefined);
        const result = this.dataSource.process({
            pi: this.pi,
            ps: this.ps,
            total: this.total,
            data: this.data,
            page: this.page,
            columns: this._columns,
            headers: this._headers
        });
        if (typeof result.pi !== "undefined") {
            this.pi = result.pi;
        }
        if (typeof result.total !== "undefined") {
            this.total = result.total;
        }
        if (typeof result.pageShow !== "undefined") {
            this._isPagination = result.pageShow;
        }
        this._data = result.list ?? [];
        if (checked.size > 0) {
            this._data.forEach(row => checked.has(this.dataSource.sourceOf(row)) && (row.checked = true));
        }
        this._refCheck();
        this.syncCheckList();
        if (this.editing != null || this.editClosed) {
            setTimeout(() => this.restoreEdit());
        }
        // a virtual viewport measures itself a tick after its rows change
        if (this.cdkVirtualScrollViewport != null) {
            Promise.resolve().then(() => this.cdkVirtualScrollViewport?.checkViewportSize());
        }
        this.fitItemSize();
        return this;
    }

    // lays the rows of the page on screen out again
    reload(options?: STLoadOptions): this {
        this.loadPageData().cd();
        this._toTop(options?.toTop);
        return this;
    }

    private _toTop(enforce?: boolean): void {
        if (!(enforce == null ? this.page.toTop : enforce)) return;
        const el = this.el;
        el.scrollIntoView();
        // leave room for a header above the table
        this.doc.documentElement.scrollTop -= this.page.toTopOffset!;
        if (this.scroll) {
            if (this.cdkVirtualScrollViewport) {
                this.cdkVirtualScrollViewport.scrollTo({top: 0, left: 0});
            } else {
                el.querySelector(".ant-table-body, .ant-table-content")?.scrollTo(0, 0);
            }
        }
    }

    _change(type: "pi" | "ps"): void {
        // a page size that leaves the page out of range is followed by a change of page
        if (type === "pi" || this.pi <= Math.ceil(this.total / this.ps)) {
            this.reload();
        }
    }

    _rowClick(e: Event, item: STData, index: number, dbl: boolean): void {
        if ((e.target as HTMLElement).nodeName === "INPUT") return;
        this.changeEmit(dbl ? "dblClick" : "click", {e, item, index});
    }

    /**
     * Merges `item` into a row on screen, by position or the row itself. `refreshSchema` builds
     * the columns again as well, `arrayProcessMethod: true` replaces arrays instead of merging them.
     */
    setRow(index: number | STData, item: STData,
           options?: { refreshSchema?: boolean; emitReload?: boolean; arrayProcessMethod?: boolean }): this {
        options = {refreshSchema: false, emitReload: false, ...options};
        if (typeof index !== "number") {
            index = this._data.indexOf(index);
        }
        // not a row of the page on screen
        if (this._data[index] == null) return this;
        this._data[index] = deepMergeKey(this._data[index], options?.arrayProcessMethod ?? false, item);
        this.optimizeData();
        if (options.refreshSchema) {
            this.resetColumns({emitReload: options.emitReload});
            return this;
        }
        return this.refreshData();
    }

    // #endregion

    // #region sort

    sort(col: _STColumn, value: any): void {
        this._headers.forEach(row => row.forEach(item => (item.column._sort.default = item.column === col ? value : null)));
        this.loadPageData().cd();
        this.changeEmit("sort", {
            value,
            map: this.dataSource.getReqSortMap(this._headers),
            column: col
        });
    }

    // #endregion

    // #region filter

    _handleFilter(col: _STColumn, confirm: boolean): void {
        if (!confirm) {
            this.columnSource.cleanFilter(col);
        }
        // a filter changes what there is to page through
        this.pi = 1;
        this.columnSource.updateDefault(col.filter!);
        this.loadPageData().cd();
    }

    // #endregion

    // #region checkbox

    checkList: STData[] = [];

    clearCheck(): this {
        this.checkList = [];
        return this.checkAll(false);
    }

    private _refCheck(): this {
        const validData = this._data.filter(w => !w.disabled);
        const checkedList = validData.filter(w => w.checked === true);
        this._allChecked = checkedList.length > 0 && checkedList.length === validData.length;
        this._indeterminate = !this._allChecked && !validData.every(value => !value.checked);
        this._allCheckedDisabled = this._data.length === this._data.filter(w => w.disabled).length;
        return this.cd();
    }

    checkAll(checked?: boolean): this {
        checked = typeof checked === "undefined" ? this._allChecked : checked;
        this._data.filter(w => !w.disabled).forEach(i => (i.checked = checked));
        return this._refCheck()._checkNotify().refreshData();
    }

    _checkNotify(): this {
        this.checkList = this._data.filter(w => !w.disabled && w.checked === true);
        this.changeEmit("checkbox", this.checkList);
        return this;
    }

    // After the rows were laid out again the checked ones are other objects, or gone (another
    // page, other data): the list follows, and the host is told when rows dropped out of it
    private syncCheckList(): void {
        if (this.checkList.length === 0) return;
        const now = this._data.filter(w => !w.disabled && w.checked === true);
        const dropped = now.length !== this.checkList.length;
        this.checkList = now;
        if (dropped) {
            this.changeEmit("checkbox", this.checkList);
        }
    }

    // #endregion

    clearRadio(): this {
        this._data.filter(w => w.checked).forEach(item => (item.checked = false));
        this.changeEmit("radio", null);
        return this.refreshData();
    }

    _handleTd(ev: _STTdNotify): void {
        switch (ev.type) {
            case "checkbox":
                this._refCheck()._checkNotify();
                break;
            case "radio":
                this.changeEmit("radio", ev.item);
                this.refreshData();
                break;
        }
    }

    private resizeFrame = 0;

    // a column follows the pointer while its edge is dragged, a frame at a time
    colResizing({width}: NzResizeEvent, column: _STColumn): void {
        cancelAnimationFrame(this.resizeFrame);
        this.resizeFrame = requestAnimationFrame(() => {
            this.setWidth(column, width!);
            this.cd();
        });
    }

    // the edge was let go: the host is told the width the column was left with
    colResize({width}: NzResizeEvent, column: _STColumn): void {
        cancelAnimationFrame(this.resizeFrame);
        this.setWidth(column, width!);
        // the width is the user's from now on
        const key = columnKey(column);
        if (key && choosable(column)) {
            this.patchColumn(key, {width: column.width});
            this.columnStore?.save(this.state);
        }
        if (this.fit()) {
            this.releaseWidths();
        }
        this.changeEmit("resize", column);
    }

    private setWidth(column: _STColumn, width: number): void {
        column.width = `${Math.round(width)}px`;
        // the fixed columns after it stick further in, and titles in several rows keep the widths apart
        this.columnSource.fixedCoerce(this._columns);
        if (this._headers.length > 1) {
            this._widthConfig = this._columns.map(col => (col.width as string) ?? "");
        }
    }

    get cdkVirtualScrollViewport(): CdkVirtualScrollViewport | undefined {
        return this.orgTable?.cdkVirtualScrollViewport as any;
    }

    // Builds the columns again (new ones with `columns`) and, unless `emitReload` is false, the rows with them.
    resetColumns(options?: STResetColumnsOption): Promise<this> {
        options = {emitReload: true, preClearData: false, ...options};
        if (typeof options.columns !== "undefined") {
            this.columns = options.columns;
        }
        if (typeof options.pi !== "undefined") {
            this.pi = options.pi;
        }
        if (typeof options.ps !== "undefined") {
            this.ps = options.ps;
        }
        // rows laid out for the old columns do not fit the new ones
        if (options.emitReload || options.preClearData) {
            this._data = [];
        }
        this.refreshColumns();
        if (options.emitReload) {
            this.loadPageData();
        }
        return Promise.resolve(this.cd());
    }

    // the order each column was declared with, when the columns were last built
    private declaredSort = new Map<string, unknown>();

    // Builds the columns again from what the host declared. What the user sorted by is his, not the
    // declaration's: it is carried over to the column of the same index, or the title would forget
    // it. A host that declares another order than last time means it, and is obeyed
    private refreshColumns(): this {
        const sorted = new Map<string, STSortMap>(this._columns
            .filter(col => col.indexKey && col._sort?.enabled).map(col => [col.indexKey!, col._sort]));
        const arranged = arrange(this.columns ?? [], this.state);
        this.columnChoices = arranged.choices;
        const res = this.columnSource.process(arranged.columns as _STColumn[], {
            widthMode: this.widthMode,
            resizable: this._resizable,
            safeType: ST_CONFIG.safeType
        });
        const declaredSort = new Map<string, unknown>();
        res.columns.forEach(col => {
            if (!col.indexKey || !col._sort?.enabled) return;
            const declared = col._sort.default ?? null;
            const was = sorted.get(col.indexKey);
            if (was && this.declaredSort.get(col.indexKey) === declared) {
                col._sort.default = was.default;
            }
            declaredSort.set(col.indexKey, declared);
        });
        this.declaredSort = declaredSort;
        this._columns = res.columns;
        this._headers = res.headers;
        if (res.headerWidths != null) {
            this._widthConfig = res.headerWidths;
        }
        this.fit();
        return this;
    }

    /**
     * Lets the columns find their widths again after a width was changed in place. nz-table lays
     * the table out by the widths it measured once, so a column without a width of its own keeps
     * the room it had: one column made wider then pushes the table past its box.
     */
    remeasure(): this {
        this.refreshColumns().optimizeData().refreshData();
        this.releaseWidths();
        return this;
    }

    // lets go of the widths nz-table measured, so they are taken anew for the table as it is now
    private releaseWidths(): void {
        const style = (this.orgTable as any)?.nzTableStyleService;
        if (!style) return;
        // a tick later, when nz-table has taken what changed (a width, its scroll box)
        this.zone.runOutsideAngular(() => setTimeout(() => {
            let fresh = false;
            style.setListOfAutoWidth([]);
            // the first value told is the one just set
            const sub = style.listOfAutoWidthPx$.pipe(skip(1)).subscribe(() => (fresh = true));
            // The widths are measured as their cells change size. Where none did, nothing is told
            // and the table would be left without measured widths: they are read off the cells then
            setTimeout(() => {
                sub.unsubscribe();
                if (fresh) return;
                const cells = this.el.querySelectorAll<HTMLElement>("tr[nz-table-measure-row] > td");
                if (cells.length) {
                    this.zone.run(() => style.setListOfAutoWidth(
                        Array.from(cells).map(td => Math.floor(td.getBoundingClientRect().width))));
                }
            }, 80);
        }));
    }

    // nz-table follows the scrolling of the body it had when its scroll box was last set, and the
    // body is another element once virtual scrolling turns on or off: the header and the shadows
    // of the fixed columns would stay behind. It is told to look for its body again
    private followBody(): void {
        this.zone.runOutsideAngular(() => setTimeout(
            () => (this.orgTable as any)?.nzTableInnerScrollComponent?.scroll$.next()));
    }

    // Virtual scrolling works out what to draw, and how far there is to scroll, from one height
    // for every row. The host can only guess it (it changes with the size of the table and the
    // theme): a guess too tall leaves a gap under the last row, one too short cuts rows off. The
    // height is read off a row on screen instead
    private fitItemSize(): void {
        if (!this.virtualScroll) return;
        this.zone.runOutsideAngular(() => requestAnimationFrame(() => {
            const height = this.el.querySelector("cdk-virtual-scroll-viewport tr[data-index]")?.getBoundingClientRect().height;
            if (height && Math.abs(height - this._itemSize) >= 0.5) {
                this.zone.run(() => {
                    this._itemSize = height;
                    this.cdr.markForCheck();
                });
            }
        }));
    }

    private optimizeData(): this {
        this._data = this.dataSource.optimizeData({columns: this._columns, result: this._data});
        return this;
    }

    ngAfterViewInit(): void {
        this.loadPageData().cd();
        this.inied = true;
        // A virtual viewport measures itself when the window changes size, and a filling table
        // changes size with whatever shares its container: it is told to measure again
        if (typeof ResizeObserver !== "undefined") {
            // nz-table decides whether the rows overflow (the shadows of the fixed columns) on a
            // scroll or a resize of the window only: a table first drawn hidden (a tab not open
            // yet) reads as overflowing until then. Its body is told it scrolled when it shows.
            const observer = new ResizeObserver(() => {
                this.filling && this.cdkVirtualScrollViewport?.checkViewportSize();
                this.el.querySelector(".ant-table-body, .ant-table-content")?.dispatchEvent(new Event("scroll"));
            });
            observer.observe(this.el);
            this.destroyRef.onDestroy(() => observer.disconnect());
        }
        this.remeasureWhenUnscaled();
    }

    // nz-table measures the columns without a width of their own by their size on screen. A table
    // drawn inside something still zooming in (a modal opening) is measured too small, and every
    // later pass, measuring what it was given and sharing out the rest, gets back only a few pixels:
    // the columns creep wider for a second or two. They are measured anew once nothing scales them.
    // The row in hand is cloned into the overlay, out of the table: its cells keep their widths
    // and padding only if they are written on them, until the row is let go.
    _pinRow(e: MouseEvent): void {
        const tr = (e.target as HTMLElement).closest("tr");
        if (!tr) return;
        const cells = Array.from(tr.cells);
        const styles = cells.map(cell => getComputedStyle(cell)).map(s => ({width: s.width, padding: s.padding}));
        cells.forEach((cell, i) => Object.assign(cell.style, styles[i]));
        document.addEventListener("mouseup", () => cells.forEach(cell => cell.style.width = cell.style.padding = ""), {once: true});
    }

    private remeasureWhenUnscaled(): void {
        let scaled = false;
        let frames = 0;
        let gone = false;
        this.destroyRef.onDestroy(() => (gone = true));
        const check = (): void => {
            if (gone) return;
            // (the layout width is whole pixels, the one on screen is not: only a real scale counts)
            const width = this.el.offsetWidth;
            const shown = this.el.getBoundingClientRect().width;
            if (width && Math.abs(shown / width - 1) > 0.01) {
                scaled = true;
            } else if (scaled) {
                this.releaseWidths();
                return;
            }
            // (an animation is over in well under this many frames)
            if (++frames < 120) {
                requestAnimationFrame(check);
            }
        };
        this.zone.runOutsideAngular(() => requestAnimationFrame(check));
    }

    ngOnChanges(changes: { [P in keyof this]?: SimpleChange } & SimpleChanges): void {
        if (changes.loading) {
            this._loading = changes.loading.currentValue;
        }
        if (changes.virtualItemSize) {
            this._itemSize = this.virtualItemSize;
        }
        const x = this._scroll?.x;
        if (changes.scroll || changes.virtualScroll) {
            this.layoutScroll();
        }
        // (before the first rows as well: the width the columns ask for is part of the scroll box)
        if (changes.columns || changes.columnStore) {
            this.loadState();
            this.refreshColumns();
        }
        if (!this.inied) return;
        if (changes.columns || changes.columnStore) {
            this.optimizeData();
        }
        if (changes.data) {
            this.loadPageData();
        }
        if (changes.virtualScroll) {
            this.followBody();
        }
        if (changes.virtualScroll || changes.size || changes.virtualItemSize) {
            this.fitItemSize();
        }
        // widths measured in one scroll box do not fit another
        if (this._scroll?.x !== x) {
            this.releaseWidths();
        }
    }
}
