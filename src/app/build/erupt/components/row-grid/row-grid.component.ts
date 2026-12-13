import {AfterViewChecked, AfterViewInit, ApplicationRef, Component, DoCheck, ElementRef, EventEmitter, inject, Input, NgZone, OnDestroy, OnInit, Output, TemplateRef, ViewChild, HostBinding} from "@angular/core";
import {DA_SERVICE_TOKEN} from "@delon/auth";
import {NzImageService} from "ng-zorro-antd/image";
import {NzMessageService} from "ng-zorro-antd/message";
import {NzUploadChangeParam, NzUploadFile} from "ng-zorro-antd/upload";
import {I18NService} from "@core";
import {localColumnStore, ST_FIT, STChange, STColumn, STColumnStore, STComponent, STData, STDragOptions, STPage, STResizable} from "@shared/component/st";
import {EruptFieldModel} from "../../model/erupt-field.model";
import {AttachmentEnum, DateEnum, EditType, RestPath, Scene} from "../../model/erupt.enum";
import {DataService} from "@shared/service/data.service";
import {UiBuildService} from "../../service/ui-build.service";
import {filledCount, GRID_CELL_TYPES, GRID_VIEW_TYPES, GridFields, SubRow, TYPE_ICONS, typeIconName} from "../../util/sub-row.util";
import {NzIconService} from "ng-zorro-antd/icon";
import {EditTypeComponent} from "../edit-type/edit-type.component";
import {EruptApiModel, Status} from "../../model/erupt-api.model";
import {DataHandlerService} from "../../service/data-handler.service";
import {fillValues, GridBounds, GridCell, GridChange, GridClip, GridStep, isBlock, parseTsv, storedToText, textToStored, toTsv} from "./grid-range";
import {safeColor} from "../../util/choice-color";

// a file shown in an attachment cell
export interface GridFile {
    name: string;
    url: string;
    // the entry of the upload list it stands for, once the row is read
    file?: NzUploadFile;
}

const IMAGE_ACCEPT = [".bmp", ".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".avif", ".svg"];

// where what a user makes of the columns of a grid is remembered, followed by its widthKey
const COLUMNS = "erupt-grid-columns:";

// A row as the table (st) is handed it. The table copies the plain objects it is given, all the
// way down, and this is none: the row itself reaches the cells, with the state its host keeps on it.
class RowRef {
    constructor(readonly row: SubRow) {
    }
}

/**
 * The table of an editable grid: one row per {@link SubRow}, a cell per field. Every row runs a
 * headless edit form over its own build model and the cells stamp that form's field renderer, so
 * a cell is the very control the edit form would show, with the row's linkage rules, change
 * handlers and reference dependencies intact. The table itself is erupt's own (st): it lays the
 * columns out, lets them be sized and moved, and keeps the number and the operations in sight. What the rows are and where they are saved is the
 * host's business: the sub-table grid (TabGridComponent) submits them with their parent record,
 * the sheet view (SheetComponent) saves each one as a record of its own.
 */
@Component({
    standalone: false,
    selector: "erupt-row-grid",
    templateUrl: "./row-grid.component.html",
    styleUrls: ["./row-grid.component.less"]
})
export class RowGridComponent implements OnInit, AfterViewInit, AfterViewChecked, DoCheck, OnDestroy {

    // what a user makes of the columns (their widths, their order) is remembered under (the model
    // of the rows); without it that lasts as long as the grid
    @Input() widthKey: string;

    store: STColumnStore = null;

    // the edit form of each row that has its controls mounted (RowFormDirective)
    readonly forms = new Map<SubRow, EditTypeComponent>();

    // what the table is given: its rows, and the columns laid out from the fields
    lines: STData[] = [];

    columns: STColumn[] = [];

    readonly page: STPage = {show: false, front: false};

    // The height the rows scroll in under a header that stays (a length, or "fill" for the room the
    // page leaves); none: the grid is as tall as its rows
    @Input() set scrollY(y: string) {
        this.scroll = y ? {x: ST_FIT, y} : {x: ST_FIT};
    }

    scroll: { x: string, y?: string } = {x: ST_FIT};

    // the host reads the rows: with none yet the table draws where they will be
    @Input() loading: boolean = false;

    // a row keeps its place in the table (and its controls the focus) however the rows around it change
    readonly trackLine = (_: number, line: STData) => (line["ref"] as RowRef).row;

    // the rows and the shape of the columns the table was last given
    private laid: SubRow[] = [];

    private shape: string;

    // the table itself: the page's column control acts on it (which columns show, pinned, in which order)
    @ViewChild(STComponent) st: STComponent;

    @ViewChild("indexHead", {static: true}) private indexHead: TemplateRef<any>;

    @ViewChild("head", {static: true}) private head: TemplateRef<any>;

    @ViewChild("operationHead", {static: true}) private operationHead: TemplateRef<any>;

    @ViewChild("indexCell", {static: true}) private indexCell: TemplateRef<any>;

    @ViewChild("cell", {static: true}) private cell: TemplateRef<any>;

    @ViewChild("operationCell", {static: true}) private operationCell: TemplateRef<any>;

    // the rows on screen
    @Input() rows: SubRow[] = [];

    // a checkbox per row, for a host that acts on several rows at once
    @Input() selectable: boolean = false;

    // rows that take no part in the selection (a draft)
    @Input() rowSelectable: (row: SubRow) => boolean = () => true;

    // the checked rows, in the order they are laid out; told on every change
    @Output() selection = new EventEmitter<SubRow[]>();

    private checked = new Set<SubRow>();

    // position of the first row on screen among all the rows, for the row numbers
    @Input() offset: number = 0;

    @Input() fields: GridFields = {cells: [], rest: []};

    @Input() parentEruptName: string;

    // the buttons of a row; context: the row and its position among all the rows
    @Input() operation: TemplateRef<{ $implicit: SubRow, index: number }>;

    // what the host puts after the title of the operation column
    @Input() headTools: TemplateRef<any>;

    @Input() operationWidth: number = 102;

    // rows the user may only look at
    @Input() rowReadonly: (row: SubRow) => boolean = () => false;

    // Rows whose controls are not mounted: a host with many rows mounts a row only while it is
    // near the viewport (rowsSeen), and the row shows plain text (rowText) the rest of the time
    @Input() rowReady: (row: SubRow) => boolean = () => true;

    @Input() rowText: (row: SubRow, field: EruptFieldModel) => string = () => "";

    // what the cell holds, for a cell whose text alone would not look like its control (a switch)
    @Input() rowValue: (row: SubRow, field: EruptFieldModel) => any = () => null;

    // rows that show their buttons; as a rule the ones with controls
    @Input() rowOperable: (row: SubRow) => boolean = row => this.rowReady(row);

    // rows that came near the viewport or left it again, as many as moved at once
    @Output() rowsSeen = new EventEmitter<{ row: SubRow, near: boolean }[]>();

    // A row without its controls (rowReady) is about to be worked in: the pointer is on it, or the
    // row beside it has the focus. A host that mounts rows by need mounts it now.
    @Output() rowWanted = new EventEmitter<SubRow>();

    private observer: IntersectionObserver;

    private watched = new Map<Element, SubRow>();

    // the fields a title sorts the rows by; the host reads its rows anew in the order asked for
    @Input() sortable: (field: EruptFieldModel) => boolean = () => false;

    // the order asked for by a title: field -> asc | desc, empty when it was given up
    @Output() sort = new EventEmitter<Record<string, string>>();

    // a cell whose value is not the stored one, for a host that saves its rows one by one
    @Input() cellChanged: (row: SubRow, field: EruptFieldModel) => boolean = () => false;

    // a mark of the host on a cell
    @Input() cellClass: (row: SubRow, field: EruptFieldModel) => string = () => null;

    // a mark of the host on a row (a draft, a row being saved)
    @Input() rowClass: (row: SubRow) => string = () => null;

    // rows dragged into another order by their number cell; the host says what a drop means
    @Input() drag: STDragOptions = null;

    // a cell that only shows its value was clicked: the host opens whatever edits the row
    @Output() rowEdit = new EventEmitter<SubRow>();

    // Enter in the last row on screen; the payload is the column to carry on in
    @Output() enterLast = new EventEmitter<number>();

    // the row in focus
    active: SubRow = null;

    private readonly tokens = inject(DA_SERVICE_TOKEN);
    private readonly images = inject(NzImageService);
    private readonly msg = inject(NzMessageService);
    private readonly i18n = inject(I18NService);
    private readonly dataHandler = inject(DataHandlerService);
    readonly uploadUrl = RestPath.file + "/upload/";

    constructor(private host: ElementRef<HTMLElement>, private zone: NgZone, private app: ApplicationRef) {
        inject(NzIconService).addIcon(...Object.values(TYPE_ICONS));
    }

    ngOnInit() {
        this.store = this.widthKey ? localColumnStore(COLUMNS + this.widthKey) : null;
    }

    // The host changes its rows in place as well as by handing over new ones, and the width of
    // the operations follows what is drawn: both are compared here, and the table is told only
    // of what changed.
    ngDoCheck() {
        const rows = this.rows ?? [];
        if (rows.length !== this.laid.length || rows.some((row, i) => row !== this.laid[i])) {
            this.laid = [...rows];
            this.lines = rows.map(row => ({ref: new RowRef(row)}));
        }
        const shape = [this.selectable, this.operationWidth,
            ...this.columnFields.map(field => field.fieldName + (this.sortable(field) ? "+" : ""))].join("|");
        if (shape !== this.shape) {
            this.shape = shape;
            this.columns = this.layColumns();
        }
        if (this.rangeEdit) {
            this.track();
            this.boxed = this.box();
        }
    }

    // The number and the operations stay in sight. The last field
    // has no width of its own: it takes whatever room is left, until its user gives it one.
    private layColumns(): STColumn[] {
        const cells = this.columnFields;
        return [
            {
                title: {render: this.indexHead}, render: this.indexCell, width: this.indexWidth,
                className: "row-grid-index", fixed: "left", resizable: false
            },
            ...cells.map((field, i): STColumn => ({
                key: field.fieldName,
                index: field.fieldName,
                title: {text: field.eruptFieldJson.edit.title, render: this.head},
                render: this.cell,
                width: i === cells.length - 1 ? undefined : Math.max(this.ownWidth(field), this.titleWidth(field)),
                className: this.stub(field) ? "row-grid-view row-grid-stub-cell" : this.viewOnly(field) ? "row-grid-view" : "row-grid-cell",
                // the host sorts, not the table: the rows on screen are a page of them
                sort: this.sortable(field) ? {compare: null, reName: {ascend: "asc", descend: "desc"}} : undefined
            })),
            {
                title: {render: this.operationHead}, render: this.operationCell, width: this.operationWidth,
                // a phone has no room to keep it in sight: it scrolls with the row, the cells take the screen
                className: "row-grid-operation", fixed: "right", resizable: false
            }
        ];
    }

    // the columns are sized by the edges of their titles
    readonly resizable: STResizable = {disabled: false, minWidth: 60, maxWidth: 1200};

    onChange(event: STChange) {
        if (event.type === "sort") {
            this.sort.emit(event.sort.map);
        }
    }

    // the field a column of the table stands for
    fieldOf(col: STColumn): EruptFieldModel {
        return this.columnFields.find(field => field.fieldName === col.key);
    }

    private get columnFields(): EruptFieldModel[] {
        return this.fields.columns ?? this.fields.cells;
    }

    // a column whose field no cell edits: it only says whether the row holds something there,
    // and opens the row's dialog
    stub(field: EruptFieldModel): boolean {
        return !this.fields.cells.includes(field);
    }

    stubCount(row: SubRow, field: EruptFieldModel): number {
        return filledCount(row.build, field);
    }

    // a sub table tells how many rows it holds; anything else only whether it is filled
    stubCounts(field: EruptFieldModel): boolean {
        return [EditType.TAB_TABLE_ADD, EditType.TAB_TABLE_REFER, EditType.TAB_TREE, EditType.MULTI_FORM, EditType.CHECKBOX, EditType.TRANSFER]
            .includes(field.eruptFieldJson.edit.type);
    }

    // the row of the grid something happened in
    private rowAt(event: Event): { tr: HTMLElement, index: number } {
        const tr = (event.target as HTMLElement).closest<HTMLElement>("tr[data-index]");
        return tr ? {tr, index: +tr.dataset["index"]} : null;
    }

    // The row worked in. It and the rows beside it get their controls, so the keys that leave a
    // row (Enter, Tab, the arrows of a list) land on a control; a click on a cell still showing
    // text goes on to the control that takes its place.
    activate(event: Event) {
        const at = this.rowAt(event);
        if (!at || !this.rows[at.index]) {
            return;
        }
        this.active = this.rows[at.index];
        const cell = (event.target as HTMLElement).closest("td");
        const pending = event.type === "click" && cell?.classList.contains("row-grid-pending");
        [at.index, at.index - 1, at.index + 1].map(i => this.rows[i])
            .filter(row => row && !this.rowReady(row)).forEach(row => this.rowWanted.emit(row));
        if (pending) {
            this.focus(at.index, Array.from(at.tr.children).indexOf(cell));
        }
    }

    // The pointer is followed outside the zone: it crosses many elements on its way, and the page
    // is only checked when it comes to a row that has no controls yet.
    ngAfterViewInit() {
        if (this.rangeEdit) {
            this.listen();
        }
        this.zone.runOutsideAngular(() => this.watchText());
        if (!this.rowWanted.observed) {
            return;
        }
        this.zone.runOutsideAngular(() => this.host.nativeElement.addEventListener("pointerover", event => {
            const row = this.rows[this.rowAt(event)?.index];
            if (row && !this.rowReady(row)) {
                this.zone.run(() => this.rowWanted.emit(row));
            }
        }));
    }

    ngOnDestroy() {
        this.observer?.disconnect();
        this.unlisten.forEach(off => off());
        this.frame?.remove();
        this.shrink();
    }

    // #region A text control in focus grows past its cell to show what it holds: a line of text to the
    // right, over the cells beside it; a textarea into the lines of its text, over the rows below.
    // It is its cell's own again once it is left.

    private grown: { td: HTMLElement, shell: HTMLElement, control: HTMLInputElement, chrome: number } = null;

    private static ruler: CanvasRenderingContext2D;

    private watchText() {
        const host = this.host.nativeElement;
        const on = (target: EventTarget, type: string, handler: (event: any) => void, capture = false) => {
            target.addEventListener(type, handler, capture);
            this.unlisten.push(() => target.removeEventListener(type, handler, capture));
        };
        on(host, "focusin", event => {
            const control = event.target as HTMLInputElement;
            control.matches("input.ant-input, textarea") && !control.readOnly && control.closest("td.row-grid-cell") && this.grow(control);
        });
        on(host, "input", event => this.grown?.control === event.target && this.grow(this.grown.control));
        on(host, "focusout", () => this.shrink());
        // what stands around the text (the cross that clears it) is pressed without the text losing the focus
        on(host, "mousedown", event => this.grown?.shell.contains(event.target) && event.target !== this.grown.control && event.preventDefault(), true);
        on(window, "scroll", () => this.grown && this.place(), true);
        on(window, "resize", () => this.grown && this.grow(this.grown.control));
        on(host, "pointerover", event => this.hint(event.target));
    }

    private grow(control: HTMLInputElement) {
        this.grown && this.grown.control !== control && this.shrink();
        const td = control.closest("td"), area = control.tagName === "TEXTAREA";
        const shell = control.closest<HTMLElement>(area ? ".erupt-textarea-shell" : ".ant-input-affix-wrapper") ?? control;
        const cell = td.getBoundingClientRect(), room = document.documentElement.clientWidth - cell.left - 12;
        const style = getComputedStyle(control);
        // what the shell takes besides the text, as it stands in its cell
        const chrome = this.grown?.chrome ?? shell.getBoundingClientRect().width - control.clientWidth + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
        let width = Math.max(cell.width, 360);
        if (!area) {
            const ruler = RowGridComponent.ruler ??= document.createElement("canvas").getContext("2d");
            // (the shorthand reads empty where a part of it is not a plain value)
            ruler.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
            width = ruler.measureText(control.value).width + chrome + 16;
            if (width <= cell.width) {
                // it fits: the cell shows all of it
                this.shrink();
                return;
            }
        }
        this.grown = {td, shell, control, chrome};
        shell.classList.add("row-grid-grown");
        shell.style.width = Math.min(width, room) + "px";
        if (area) {
            shell.style.setProperty("--rg-grown", "1px");
            shell.style.setProperty("--rg-grown", Math.min(Math.max(control.scrollHeight + 2, 64), 240) + "px");
        } else {
            shell.style.height = cell.height + "px";
        }
        this.place();
    }

    // over its cell, wherever that has scrolled to
    private place() {
        const {td, shell} = this.grown, cell = td.getBoundingClientRect();
        const put = (left: number, top: number) => Object.assign(shell.style, {left: left + "px", top: top + "px"});
        put(cell.left, cell.top);
        // inside something transformed (a drawer sliding in) the page's corner is not where it counts from
        const at = shell.getBoundingClientRect();
        (Math.abs(at.left - cell.left) > 1 || Math.abs(at.top - cell.top) > 1) && put(2 * cell.left - at.left, 2 * cell.top - at.top);
    }

    private shrink() {
        if (this.grown) {
            const {shell} = this.grown;
            shell.classList.remove("row-grid-grown");
            ["width", "height", "left", "top", "--rg-grown"].forEach(name => shell.style.removeProperty(name));
            this.grown = null;
        }
    }

    // a cell whose text is cut tells all of it to the pointer
    private hint(target: HTMLElement) {
        const td = target.closest?.<HTMLElement>("td.row-grid-cell");
        if (!td) {
            return;
        }
        const control = td.querySelector<HTMLInputElement>("input.ant-input, textarea");
        const cut = control ? document.activeElement !== control && control.scrollWidth > control.clientWidth + 1
            : td.classList.contains("row-grid-pending") && td.scrollWidth > td.clientWidth + 1;
        const text = cut ? (control ? control.value : td.innerText.trim()) : "";
        text ? td.title !== text && (td.title = text) : td.hasAttribute("title") && td.removeAttribute("title");
    }

    // #endregion

    private settling: boolean = false;

    /**
     * Rows have just got their controls. A control bound by ngModel is handed its value a moment
     * after it is drawn, and one that shows it through a binding of its own (a switch, a rate)
     * only at the next check: left to itself that is a frame later, and the row would first be
     * painted with every switch off. The check is run once the values are in (they are handed
     * over in the turn after this one), before anything is painted; once for all the rows that
     * came together.
     */
    settle() {
        if (this.settling) {
            return;
        }
        this.settling = true;
        Promise.resolve().then(() => Promise.resolve().then(() => {
            this.settling = false;
            this.zone.run(() => this.app.tick());
        }));
    }

    // One observer for all the rows: what moved in a scroll step is told in one go, so the host
    // is checked once however many rows crossed the edge. Nothing is watched for a host that
    // does not ask.
    watch(element: Element, row: SubRow) {
        if (!this.rowsSeen.observed) {
            return;
        }
        if (!this.observer) {
            // The rows are watched against the box they scroll in: a margin only widens the root
            // of an observer, so against the window a box in between would cut it back to nothing
            // and a row would be told of the moment it is on screen. A screen ahead and more, so
            // a row is ready by the time scrolling reaches it.
            const root = this.scroller();
            this.observer = new IntersectionObserver(entries => {
                const moved = entries.filter(entry => this.watched.has(entry.target))
                    .map(entry => ({row: this.watched.get(entry.target), near: entry.isIntersecting}));
                if (moved.length) {
                    this.zone.run(() => this.rowsSeen.emit(moved));
                }
            }, {root, rootMargin: "800px 0px"});
        }
        this.watched.set(element, row);
        this.observer.observe(element);
    }

    // the box the grid scrolls up and down in; null when that is the window
    private scroller(): Element {
        for (let box = this.host.nativeElement.parentElement; box; box = box.parentElement) {
            if (/auto|scroll/.test(getComputedStyle(box).overflowY)) {
                return box;
            }
        }
        return null;
    }

    unwatch(element: Element) {
        this.watched.delete(element);
        this.observer?.unobserve(element);
    }

    isChecked(row: SubRow): boolean {
        return this.checked.has(row);
    }

    get allChecked(): boolean {
        const rows = this.rows.filter(row => this.rowSelectable(row));
        return rows.length > 0 && rows.every(row => this.checked.has(row));
    }

    get someChecked(): boolean {
        return this.checked.size > 0 && !this.allChecked;
    }

    check(row: SubRow, on: boolean) {
        on ? this.checked.add(row) : this.checked.delete(row);
        this.tellSelection();
    }

    checkAll(on: boolean) {
        this.checked.clear();
        if (on) {
            this.rows.filter(row => this.rowSelectable(row)).forEach(row => this.checked.add(row));
        }
        this.tellSelection();
    }

    // the host read its rows anew: what was checked no longer stands for what is on screen
    clearSelection() {
        if (this.checked.size) {
            this.checked.clear();
            this.tellSelection();
        }
    }

    private tellSelection() {
        this.selection.emit(this.rows.filter(row => this.checked.has(row)));
    }

    // the number of a row
    readonly indexWidth: number = 48;

    typeIcon(field: EruptFieldModel): string {
        return typeIconName(field.eruptFieldJson.edit.type);
    }

    // The room the title of a column takes, all of it: its text and the marks around it (the type,
    // required, locked, the hint, the arrows of a column that sorts) within the padding of the title.
    private titleWidth(field: EruptFieldModel): number {
        const edit = field.eruptFieldJson.edit;
        return UiBuildService.measureTitle(edit.title || "") + 22 + 20 + 4
            + (edit.notNull ? 10 : 0) + (edit.readOnly?.edit ? 16 : 0) + (edit.desc ? 20 : 0) + (this.sortable(field) ? 20 : 0);
    }

    // the width a field asks for by its type
    private ownWidth(field: EruptFieldModel): number {
        const edit = field.eruptFieldJson.edit;
        if (this.stub(field)) {
            return 90;
        }
        switch (edit.type) {
            case EditType.BOOLEAN:
                return 110;
            case EditType.NUMBER:
            case EditType.COLOR:
                return 130;
            case EditType.ATTACHMENT:
                return 180;
            case EditType.MULTI_CHOICE:
            case EditType.TAGS:
            case EditType.SLIDER:
            case EditType.TEXTAREA:
                return 220;
            case EditType.DATE:
                return edit.dateType?.type === DateEnum.DATE_TIME ? 200 : 160;
            default:
                return 170;
        }
    }

    // what a row is right now, as the classes of its row in the table
    rowMarks(row: SubRow): string {
        return (this.rowClass(row) || "") + (row === this.active ? " row-grid-active" : "")
            + (this.isChecked(row) ? " row-grid-checked" : "");
    }

    // and a cell with its control mounted
    cellMarks(row: SubRow, field: EruptFieldModel): string {
        return (this.locked(row, field) ? "row-grid-locked" : "") + (this.cellChanged(row, field) ? " row-grid-changed" : "")
            + (this.inRange(row, field) ? " row-grid-in-range" : "") + " " + (this.cellClass(row, field) || "");
    }

    // A yes or no is a small switch, whatever the form draws for it (a switch, two buttons): the
    // grid draws it itself, the same before its row has controls and after, so nothing changes
    // as the pointer comes by.
    isBool(field: EruptFieldModel): boolean {
        return field.eruptFieldJson.edit.type === EditType.BOOLEAN;
    }

    // what the switch shows before the row has controls
    boolOn(row: SubRow, field: EruptFieldModel): boolean {
        const value = this.rowValue(row, field);
        return value === true || value === "true";
    }

    // a colour shows its swatch before the picker is mounted
    isColor(field: EruptFieldModel): boolean {
        return field.eruptFieldJson.edit.type === EditType.COLOR;
    }

    // A multiple choice shows its picks as the tags its list will, before the list is mounted
    isMulti(field: EruptFieldModel): boolean {
        return field.eruptFieldJson.edit.type === EditType.MULTI_CHOICE;
    }

    // the colour of a single choice's value, for the pill it is shown in until the cell is mounted
    choiceColor(row: SubRow, field: EruptFieldModel): string {
        if (field.eruptFieldJson.edit.type !== EditType.CHOICE) {
            return null;
        }
        const value = this.rowValue(row, field);
        const vl = value == null ? null : (this.field(row, field).choiceMap ?? field.choiceMap)?.get(String(value));
        return safeColor(vl?.color);
    }

    chips(row: SubRow, field: EruptFieldModel): { label: string, color?: string, disable?: boolean }[] {
        const value = this.rowValue(row, field);
        if (!Array.isArray(value)) {
            return [];
        }
        const options = this.field(row, field).choiceMap ?? field.choiceMap;
        return value.map(v => options?.get(String(v)) ?? {label: String(v)});
    }

    // the field of the row's own form, which the box reads and sets
    boolEdit(row: SubRow, field: EruptFieldModel) {
        return this.field(row, field).eruptFieldJson.edit;
    }

    // the row's own copy of a field of the model
    field(row: SubRow, field: EruptFieldModel): EruptFieldModel {
        return row.build.eruptModel.eruptFieldModelMap.get(field.fieldName);
    }

    // a cell the user may only read: its row is, or its field in this scene
    locked(row: SubRow, field: EruptFieldModel): boolean {
        const readOnly = this.field(row, field).eruptFieldJson.edit.readOnly;
        return this.rowReadonly(row) || !!(row.pk == null ? readOnly?.add : readOnly?.edit);
    }

    // The field a cell is drawn by: the column's, or the row's own once it differs in kind (an
    // onchange handler gave the row another control for it)
    drawn(row: SubRow, column: EruptFieldModel): EruptFieldModel {
        const own = this.field(row, column);
        return own && own.eruptFieldJson.edit.type !== column.eruptFieldJson.edit.type ? own : column;
    }

    // a control a cell holds
    inCell(field: EruptFieldModel): boolean {
        return GRID_CELL_TYPES.includes(field.eruptFieldJson.edit.type);
    }

    // a control neither held nor shown in a cell: the row's dialog edits it, the cell opens it
    tooLarge(field: EruptFieldModel): boolean {
        return !this.inCell(field) && !this.viewOnly(field);
    }

    // a column that shows its value without editing it
    viewOnly(field: EruptFieldModel): boolean {
        return GRID_VIEW_TYPES.includes(field.eruptFieldJson.edit.type);
    }

    isImage(field: EruptFieldModel): boolean {
        return field.eruptFieldJson.edit.attachmentType?.type === AttachmentEnum.IMAGE;
    }

    // the files a row holds in an attachment field, with the address each opens at
    files(row: SubRow, field: EruptFieldModel): GridFile[] {
        if (!this.rowReady(row)) {
            // not read yet: the stored paths, so the cell looks the same before and after
            const paths = this.rowValue(row, field);
            return typeof paths === "string" && paths ? paths.split(this.separator(field))
                .filter(path => path).map(path => ({name: path.split("/").pop(), url: DataService.previewAttachment(path)})) : [];
        }
        return (this.attachments(row, field))
            .filter(file => file.url || file.response?.data)
            .map(file => ({
                name: (file.name || "").split("/").pop(),
                url: file.url || DataService.previewAttachment(file.response.data),
                file
            }));
    }

    // files on their way up
    uploading(row: SubRow, field: EruptFieldModel): number {
        return this.rowReady(row) ? this.attachments(row, field).filter(file => file.status === "uploading").length : 0;
    }

    // whether files are added and taken out in the cell
    uploadable(row: SubRow, field: EruptFieldModel): boolean {
        return this.rowReady(row) && !this.locked(row, field);
    }

    // Whether the cell takes another file. A full cell only hides its button: the upload stays,
    // since taking it away would cancel the file that just filled it (a field of one file
    // is full the moment the file is picked).
    roomFor(row: SubRow, field: EruptFieldModel): boolean {
        const max = field.eruptFieldJson.edit.attachmentType?.maxLimit || 0;
        return max === 0 || this.attachments(row, field).length < max;
    }

    multiple(field: EruptFieldModel): boolean {
        return field.eruptFieldJson.edit.attachmentType?.maxLimit !== 1;
    }

    accept(field: EruptFieldModel): string[] {
        if (this.isImage(field)) {
            return IMAGE_ACCEPT;
        }
        const types: string[] = field.eruptFieldJson.edit.attachmentType?.fileTypes;
        return types?.length ? types.map(type => "." + type) : null;
    }

    uploadHeaders(row: SubRow): Record<string, string> {
        return {token: this.tokens.get().token, erupt: row.build.eruptModel.eruptName, eruptParent: this.parentEruptName || ""};
    }

    // the upload list of the row's field, made when the record had none
    attachments(row: SubRow, field: EruptFieldModel): NzUploadFile[] {
        const edit = this.field(row, field).eruptFieldJson.edit;
        return edit.$viewValue ??= [];
    }

    // The list is the control; the stored value follows it, which is what a row is compared by.
    // A file the server refused leaves the list again.
    uploaded(row: SubRow, field: EruptFieldModel, {file}: NzUploadChangeParam) {
        const list = this.attachments(row, field);
        if (file.status === "done") {
            if ((<EruptApiModel>file.response)?.status === Status.ERROR) {
                this.msg.error(file.response.message);
                this.drop(list, file);
            } else if (file.response?.data) {
                file.url = DataService.previewAttachment(file.response.data);
            }
        } else if (file.status === "error") {
            this.msg.error(`${file.name} ${this.i18n.fanyi("edit_type.upload_failed")}`);
            this.drop(list, file);
        }
        this.syncValue(row, field);
    }

    removeFile(row: SubRow, field: EruptFieldModel, file: NzUploadFile) {
        this.drop(this.attachments(row, field), file);
        this.syncValue(row, field);
    }

    preview(row: SubRow, field: EruptFieldModel, at: GridFile) {
        if (!this.isImage(field)) {
            window.open(at.url, "_blank");
            return;
        }
        const all = this.files(row, field);
        this.images.preview(all.map(file => ({src: file.url, alt: file.name})), {nzZIndex: 1100})
            .switchTo(Math.max(all.indexOf(all.find(file => file.url === at.url)), 0));
    }

    private drop(list: NzUploadFile[], file: NzUploadFile) {
        const at = list.findIndex(it => it.uid === file.uid);
        if (at >= 0) {
            list.splice(at, 1);
        }
    }

    private syncValue(row: SubRow, field: EruptFieldModel) {
        const edit = this.field(row, field).eruptFieldJson.edit;
        const paths = this.attachments(row, field).filter(file => file.response?.data).map(file => file.response.data);
        edit.$value = paths.length ? paths.join(this.separator(field)) : null;
    }

    private separator(field: EruptFieldModel): string {
        return field.eruptFieldJson.edit.attachmentType?.fileSeparator || "|";
    }

    scene(row: SubRow): Scene {
        return row.pk == null ? Scene.ADD : Scene.EDIT;
    }

    // Enter in a text or number cell moves down a row: keyboard entry never has to leave the
    // table. Selects, pickers and suggestions keep Enter for themselves.
    onEnter(event: Event) {
        const input = event.target as HTMLElement;
        const at = this.rowAt(event);
        if (!at || (event as KeyboardEvent).isComposing
            || !input.matches("input.ant-input, input.ant-input-number-input, textarea")
            || input.closest("erupt-auto-complete")) {
            return;
        }
        event.preventDefault();
        const index = at.index;
        const cell = input.closest("td");
        const col = Array.from(cell.parentElement.children).indexOf(cell);
        if (index < this.rows.length - 1) {
            this.focus(index + 1, col);
        } else {
            this.enterLast.emit(col);
        }
    }

    // focus a cell of a row on screen once it is drawn (the table draws a new row a moment after
    // it is handed one); without a column, the first control of the row
    focus(index: number, col?: number, tries: number = 30) {
        requestAnimationFrame(() => {
            const tr = this.host.nativeElement.querySelector(`tbody > tr[data-index="${index}"]`);
            const scope = (col != null && tr?.children[col]) || tr;
            const control = scope?.querySelector("input:not([disabled]), textarea:not([disabled])") as HTMLElement;
            if (control) {
                control.focus();
            } else if (tries > 0) {
                this.focus(index, col, tries - 1);
            }
        });
    }


    // #region range editing: cells are picked, copied, pasted, cleared and filled as in a
    // spreadsheet, and undone. Only the values of the cells change; the host saves its rows as ever.

    @Input() rangeEdit: boolean = false;

    // how tall a row is, as the density of the page's table sets it; unset: the grid's own
    @HostBinding("style.--row-grid-h.px") @Input() rowHeight: number = null;

    // the host reads the records of rows about to be written into and mounts their controls
    @Input() prepare: (rows: SubRow[]) => Promise<void> = () => Promise.resolve();

    // drafts for a paste running past the last row (none where the host adds no rows), and taking them away
    @Input() addRows: (count: number) => SubRow[] = () => [];
    @Input() dropRows: (rows: SubRow[]) => void = () => undefined;

    // the cell a range starts from and the one it reaches to, drawn while the grid is worked in
    private anchor: GridCell<SubRow> = null;
    private reach: GridCell<SubRow> = null;
    private ranging: boolean = false;
    // a range of several cells: what is tinted
    private boxed: { rows: Set<SubRow>, fields: Set<string> } = null;

    private undoes: GridStep<SubRow>[] = [];
    private redoes: GridStep<SubRow>[] = [];

    // What each row with controls held at the last check, as the controls hold it and as stored. Every
    // change is found by comparing: what the next check finds belongs to `making` when the grid
    // wrote it (a paste), is history replayed (an undo), or else was typed.
    private snaps = new Map<SubRow, { raw: Record<string, string>, stored: Record<string, any> }>();
    private making: GridStep<SubRow> | "replay" = null;

    // what the grid copied last: a paste of the same text takes its values (a reference) as they were
    private clip: GridClip = null;

    // the outline of the range with its fill handle, and of the cells a fill reaches
    private frame: HTMLElement;
    private fillFrame: HTMLElement;
    private unlisten: (() => void)[] = [];

    private get tracked(): string[] {
        return this.fields.cells.filter(field => !this.viewOnly(field)).map(field => field.fieldName);
    }

    private model(name: string): EruptFieldModel {
        return this.fields.cells.find(field => field.fieldName === name);
    }

    // the host read the row anew: its history starts from what it holds now
    forget(row: SubRow) {
        this.snaps.delete(row);
        const keep = (steps: GridStep<SubRow>[]) => steps
            .map(step => ({...step, changes: step.changes.filter(change => change.row !== row)}))
            .filter(step => step.changes.length || step.added?.length);
        this.undoes = keep(this.undoes);
        this.redoes = keep(this.redoes);
    }

    private snapshot(row: SubRow) {
        const stored = this.dataHandler.eruptValueToObject(row.build);
        const snap = {raw: {} as Record<string, string>, stored: {} as Record<string, any>};
        for (const name of this.tracked) {
            snap.raw[name] = JSON.stringify(this.field(row, this.model(name)).eruptFieldJson.edit.$value ?? null);
            snap.stored[name] = stored[name] ?? null;
        }
        return snap;
    }

    private track() {
        const changes: GridChange<SubRow>[] = [];
        for (const row of this.rows) {
            const snap = this.rowReady(row) && this.snaps.get(row);
            if (!snap) {
                this.rowReady(row) && this.snaps.set(row, this.snapshot(row));
                continue;
            }
            const now = this.snapshot(row);
            if (this.tracked.every(name => now.raw[name] === snap.raw[name])) {
                continue;
            }
            this.tracked.filter(name => JSON.stringify(now.stored[name]) !== JSON.stringify(snap.stored[name]))
                .forEach(field => changes.push({row, field, before: snap.stored[field], after: now.stored[field]}));
            this.snaps.set(row, now);
        }
        const making = this.making;
        this.making = null;
        const last = this.undoes[this.undoes.length - 1];
        if (making === "replay") {
            return;
        } else if (making) {
            (changes.length || making.added?.length) && this.push({...making, changes});
        } else if (changes.length === 1 && last?.typed && last.changes.length === 1
            && last.changes[0].row === changes[0].row && last.changes[0].field === changes[0].field) {
            // the keystrokes in one cell are one step
            last.changes[0].after = changes[0].after;
            this.redoes = [];
        } else if (changes.length) {
            this.push({changes, typed: true});
        }
    }

    private push(step: GridStep<SubRow>) {
        this.undoes = [...this.undoes.slice(-99), step];
        this.redoes = [];
    }

    // a value into a cell, the way a loaded record puts it there (a list or an object as the cell's own copy)
    private write(row: SubRow, name: string, value: any) {
        this.snaps.has(row) || this.snaps.set(row, this.snapshot(row));
        const field = this.field(row, this.model(name));
        value == null ? field.eruptFieldJson.edit.$value = null
            : this.dataHandler.objectToEruptFieldValue(field, {[name]: typeof value === "object" ? JSON.parse(JSON.stringify(value)) : value});
    }

    // values into the cells the user may change, as one step of the history
    private apply(writes: { row: SubRow, field: string, value: any }[], added?: SubRow[]) {
        writes.filter(({row, field}) => !this.locked(row, this.model(field)) && this.tracked.includes(field))
            .forEach(({row, field, value}) => this.write(row, field, value));
        this.making = {changes: [], added};
    }

    async undo(redo: boolean = false) {
        let step = (redo ? this.redoes : this.undoes).pop();
        if (!step) {
            return;
        }
        if (redo && step.added?.length) {
            // the rows the step added went with its undo: new ones take their place
            const again = this.addRows(step.added.length);
            step = {...step, added: again, changes: step.changes.map(change => ({...change, row: again[step.added.indexOf(change.row)] ?? change.row}))};
        }
        const changes = step.changes.filter(change => change.row && this.rows.includes(change.row));
        await this.prepare([...new Set(changes.map(change => change.row))]);
        (redo ? changes : [...changes].reverse()).forEach(change => this.write(change.row, change.field, redo ? change.after : change.before));
        this.making = "replay";
        if (!redo && step.added?.length) {
            this.dropRows(step.added);
        }
        (redo ? this.undoes : this.redoes).push(step);
        // the cells changed become the range, so an undo shows what it undid
        const cols = this.columnOrder();
        const rows = changes.map(change => this.rows.indexOf(change.row)).filter(i => i >= 0);
        const at = changes.map(change => cols.indexOf(change.field)).filter(i => i >= 0);
        if (rows.length && at.length) {
            this.pick({row: this.rows[Math.min(...rows)], field: cols[Math.min(...at)]}, {row: this.rows[Math.max(...rows)], field: cols[Math.max(...at)]});
        }
    }

    // the fields of the columns as they are laid out (a user moves and hides columns)
    private columnOrder(): string[] {
        const tr = this.host.nativeElement.querySelector("tbody > tr[data-index]");
        const names = tr ? Array.from(tr.querySelectorAll<HTMLElement>("i.rg-at")).map(mark => mark.dataset["f"]) : [];
        return names.length ? names : this.fields.cells.map(field => field.fieldName);
    }

    // the range as the rows and the fields it spans, with where they start among all
    private bounds(): GridBounds<SubRow> {
        const cols = this.columnOrder();
        const r = [this.rows.indexOf(this.anchor?.row), this.rows.indexOf(this.reach?.row)];
        const c = [cols.indexOf(this.anchor?.field), cols.indexOf(this.reach?.field)];
        if ([...r, ...c].some(i => i < 0)) {
            return null;
        }
        const r0 = Math.min(...r), c0 = Math.min(...c);
        return {r0, c0, cols, rows: this.rows.slice(r0, Math.max(...r) + 1), fields: cols.slice(c0, Math.max(...c) + 1)};
    }

    private pick(anchor: GridCell<SubRow>, reach: GridCell<SubRow> = anchor, grab: boolean = true) {
        this.anchor = anchor;
        this.reach = reach;
        if (grab) {
            // the range takes the keys: the control in focus lets go of them, and no text stays selected
            this.host.nativeElement.focus({preventScroll: true});
            window.getSelection()?.removeAllRanges();
        }
        this.ranging = true;
    }

    // the cell an element of the grid is in, and the cell of the table a cell is drawn in
    private cellAt(element: Element): GridCell<SubRow> {
        const td = element?.closest?.("td");
        const mark = td?.querySelector<HTMLElement>("i.rg-at");
        const row = this.rows[+td?.closest<HTMLElement>("tr[data-index]")?.dataset["index"]];
        return row && mark?.closest("td") === td && this.host.nativeElement.contains(td) ? {row, field: mark.dataset["f"]} : null;
    }

    private tdOf(cell: GridCell<SubRow>): HTMLElement {
        return this.host.nativeElement.querySelector(`tbody > tr[data-index="${this.rows.indexOf(cell.row)}"] i.rg-at[data-f="${CSS.escape(cell.field)}"]`)
            ?.closest("td");
    }

    private listen() {
        const host = this.host.nativeElement;
        host.tabIndex = -1;
        const on = (type: string, handler: (event: any) => void, capture = false) => {
            host.addEventListener(type, handler, capture);
            this.unlisten.push(() => host.removeEventListener(type, handler, capture));
        };
        this.zone.runOutsideAngular(() => {
            on("mousedown", event => this.press(event), true);
            on("keydown", event => this.key(event));
            on("copy", event => this.copy(event, false));
            on("cut", event => this.copy(event, true));
            on("paste", event => this.paste(event));
            // a control taking the focus makes its cell the range; the focus leaving the grid (not
            // for a panel a control opened) hides it
            on("focusin", event => {
                const cell = this.cellAt(event.target);
                cell && (cell.row !== this.anchor?.row || cell.field !== this.anchor?.field) && this.zone.run(() => this.pick(cell, cell, false));
            });
            on("focusout", event => {
                const next = event.relatedTarget as HTMLElement;
                !host.contains(next) && !next?.closest(".cdk-overlay-container") && this.zone.run(() => this.ranging = false);
            });
        });
    }

    // the pointer followed until it is let go
    private follow(move: (event: MouseEvent) => void, up: () => void) {
        const end = () => {
            document.removeEventListener("mousemove", move);
            document.removeEventListener("mouseup", end);
            this.host.nativeElement.classList.remove("row-grid-ranging");
            up();
        };
        this.host.nativeElement.classList.add("row-grid-ranging");
        document.addEventListener("mousemove", move);
        document.addEventListener("mouseup", end);
    }

    // A press picks a cell, a drag on from it the cells it crosses; Shift reaches from the range's first
    private press(event: MouseEvent) {
        const cell = event.button === 0 && this.cellAt(event.target as Element);
        if (!cell) {
            return;
        }
        if (event.shiftKey && this.anchor) {
            event.preventDefault();
            this.zone.run(() => this.pick(this.anchor, cell));
            return;
        }
        this.zone.run(() => this.pick(cell, cell, false));
        this.follow(m => {
            const over = this.cellAt(m.target as Element);
            if (over && (over.row !== this.reach.row || over.field !== this.reach.field)) {
                m.preventDefault();
                this.zone.run(() => this.pick(cell, over));
            }
        }, () => undefined);
    }

    private key(event: KeyboardEvent) {
        const mod = event.ctrlKey || event.metaKey, key = event.key.toLowerCase(), target = event.target as HTMLElement;
        const onGrid = target === this.host.nativeElement;
        const moves: Record<string, number[]> = {arrowup: [-1, 0], arrowdown: [1, 0], arrowleft: [0, -1], arrowright: [0, 1]};
        let act: () => void;
        if (mod && (key === "z" || key === "y")) {
            // text typed into a control keeps its own undo
            const typing = target.matches("textarea, input:not([type=checkbox]):not([type=radio])") && !target.closest(".ant-select, .ant-picker");
            act = !onGrid && typing ? null : () => this.undo(key === "y" || event.shiftKey);
        } else if (!onGrid || !this.anchor) {
            act = null;
        } else if (mod && key === "a") {
            act = () => this.pick({row: this.rows[0], field: this.columnOrder()[0]},
                {row: this.rows[this.rows.length - 1], field: this.columnOrder().slice(-1)[0]});
        } else if (key === "escape") {
            act = () => this.reach = this.anchor;
        } else if (key === "delete" || key === "backspace") {
            act = () => this.clear();
        } else if (key === "enter" || key === "f2") {
            act = () => this.editCell();
        } else if (moves[key]) {
            act = () => this.move(moves[key][0], moves[key][1], event.shiftKey);
        }
        if (act) {
            event.preventDefault();
            this.zone.run(act);
        }
    }

    // the arrows move the range by a cell, with Shift the cell it reaches to
    private move(dr: number, dc: number, extend: boolean) {
        const cols = this.columnOrder(), from = extend ? this.reach : this.anchor;
        const clamp = (i: number, length: number) => Math.min(Math.max(i, 0), length - 1);
        const cell = {row: this.rows[clamp(this.rows.indexOf(from.row) + dr, this.rows.length)], field: cols[clamp(cols.indexOf(from.field) + dc, cols.length)]};
        this.pick(extend ? this.anchor : cell, cell);
        this.tdOf(cell)?.scrollIntoView({block: "nearest", inline: "nearest"});
    }

    // Enter on the range: the control of its first cell takes the keys
    private editCell() {
        const td = this.tdOf(this.anchor);
        this.reach = this.anchor;
        if (td) {
            this.rowReady(this.anchor.row) || this.rowWanted.emit(this.anchor.row);
            this.focus(this.rows.indexOf(this.anchor.row), Array.from(td.parentElement.children).indexOf(td));
        }
    }

    private async clear() {
        const b = this.bounds();
        if (b) {
            await this.prepare(b.rows);
            this.apply(b.rows.flatMap(row => b.fields.map(field => ({row, field, value: null}))));
        }
    }

    // the range as text a spreadsheet takes (within a control, copying is the control's own)
    private copy(event: ClipboardEvent, cut: boolean) {
        const b = event.target === this.host.nativeElement && this.bounds();
        if (!b || !event.clipboardData) {
            return;
        }
        const values = b.rows.map(row => {
            const stored = this.rowReady(row) ? this.dataHandler.eruptValueToObject(row.build) : null;
            return b.fields.map(name => stored ? stored[name] ?? null : undefined);
        });
        const text = toTsv(b.rows.map((row, i) => b.fields.map((name, j) => values[i][j] === undefined
            ? this.rowText(row, this.model(name)) ?? "" : storedToText(values[i][j], this.field(row, this.model(name)), this.model(name)))));
        event.clipboardData.setData("text/plain", text);
        event.preventDefault();
        this.clip = {text, values};
        cut && this.zone.run(() => this.clear());
    }

    // A paste on the range, or of several cells into a control, from the range's first cell on.
    // One value on a range of many fills them all; rows past the last are added.
    private paste(event: ClipboardEvent) {
        const text = event.clipboardData?.getData("text/plain") ?? "";
        const cell = event.target === this.host.nativeElement ? this.anchor : isBlock(text) && this.cellAt(event.target as Element);
        if (cell) {
            event.preventDefault();
            this.zone.run(() => this.pasteText(text, cell === this.anchor ? this.bounds() : (this.pick(cell), this.bounds())));
        }
    }

    private async pasteText(text: string, b: GridBounds<SubRow>) {
        const cells = parseTsv(text), single = cells.length === 1 && cells[0].length === 1;
        const own = this.clip?.text === text.replace(/\r\n?/g, "\n") ? this.clip.values : null;
        const height = single ? b.rows.length : cells.length;
        const fields = single ? b.fields : b.cols.slice(b.c0, b.c0 + Math.max(...cells.map(line => line.length)));
        const added = this.addRows(Math.max(b.r0 + height - this.rows.length, 0));
        const rows = this.rows.slice(b.r0, b.r0 + height);
        await this.prepare(rows);
        let skipped = 0;
        const writes = rows.flatMap((row, i) => fields.map((field, j) => {
            const [y, x] = single ? [0, 0] : [i, j];
            const value = own?.[y]?.[x] !== undefined ? own[y][x]
                : cells[y]?.[x] === undefined ? undefined : textToStored(cells[y][x], this.field(row, this.model(field)), this.model(field));
            skipped += value === undefined && cells[y]?.[x] !== undefined && this.tracked.includes(field) ? 1 : 0;
            return {row, field, value};
        })).filter(write => write.value !== undefined);
        this.apply(writes, added.length ? added : undefined);
        rows.length && this.pick({row: rows[0], field: fields[0]}, {row: rows[rows.length - 1], field: fields[fields.length - 1]});
        skipped && this.msg.warning(this.i18n.fanyi("row_grid.paste_skipped") + skipped);
    }

    // The fill handle dragged down or up: the cells it reaches continue the range's own
    private startFill(event: MouseEvent) {
        event.preventDefault();
        event.stopPropagation();
        const b = this.bounds(), r1 = b && b.r0 + b.rows.length - 1;
        let to: number = null;
        b && this.follow(m => {
            const r = this.rows.indexOf(this.cellAt(document.elementFromPoint(m.clientX, m.clientY))?.row);
            to = r > r1 || r >= 0 && r < b.r0 ? r : null;
            this.outline(true, to == null ? null : {...b, rows: this.rows.slice(Math.min(to, b.r0), Math.max(to, r1) + 1)});
        }, () => {
            this.outline(true, null);
            to != null && this.zone.run(() => this.fill(b, to));
        });
    }

    private async fill(b: GridBounds<SubRow>, to: number) {
        const up = to < b.r0;
        // the nearest first
        const targets = up ? this.rows.slice(to, b.r0).reverse() : this.rows.slice(b.r0 + b.rows.length, to + 1);
        await this.prepare([...b.rows, ...targets]);
        const source = b.rows.map(row => this.dataHandler.eruptValueToObject(row.build));
        this.apply(b.fields.flatMap(field => {
            const values = fillValues(source.map(stored => stored[field] ?? null), targets.length, up);
            return targets.map((row, k) => ({row, field, value: values[k]}));
        }));
        const all = up ? [targets[targets.length - 1], b.rows[b.rows.length - 1]] : [b.rows[0], targets[targets.length - 1]];
        this.pick({row: all[0], field: b.fields[0]}, {row: all[1], field: b.fields[b.fields.length - 1]});
    }

    ngAfterViewChecked() {
        this.rangeEdit && this.outline(false, this.ranging ? this.bounds() : null);
    }

    // An outline around cells, drawn in the box the table's body scrolls in: it scrolls with them
    // and slides under the columns pinned to the sides
    private outline(fill: boolean, b: GridBounds<SubRow>) {
        const first = b && this.tdOf({row: b.rows[0], field: b.fields[0]});
        const last = b && this.tdOf({row: b.rows[b.rows.length - 1], field: b.fields[b.fields.length - 1]});
        const box = first?.closest<HTMLElement>(".ant-table-body, .ant-table-content");
        if (!this.frame && box) {
            this.frame = Object.assign(document.createElement("div"), {className: "row-grid-range", innerHTML: `<div class="row-grid-fill"></div>`});
            this.fillFrame = Object.assign(document.createElement("div"), {className: "row-grid-range row-grid-fill-range"});
            this.zone.runOutsideAngular(() => this.frame.firstChild.addEventListener("mousedown", (e: MouseEvent) => this.startFill(e)));
        }
        const frame = fill ? this.fillFrame : this.frame;
        if (!frame || !last || !box) {
            frame && (frame.style.display = "none");
            return;
        }
        if (frame.parentElement !== box) {
            box.appendChild(frame);
            getComputedStyle(box).position === "static" && (box.style.position = "relative");
        }
        const a = first.getBoundingClientRect(), z = last.getBoundingClientRect(), at = box.getBoundingClientRect();
        Object.assign(frame.style, {
            display: "block", width: z.right - a.left + "px", height: z.bottom - a.top + "px",
            left: a.left - at.left + box.scrollLeft + "px", top: a.top - at.top + box.scrollTop + "px"
        });
    }

    inRange(row: SubRow, field: EruptFieldModel): boolean {
        return !!this.boxed && this.boxed.rows.has(row) && this.boxed.fields.has(field.fieldName);
    }

    private box() {
        const b = this.ranging && this.bounds();
        return b && (b.rows.length > 1 || b.fields.length > 1) ? {rows: new Set(b.rows), fields: new Set(b.fields)} : null;
    }

    // #endregion
}
