import {AfterViewInit, ApplicationRef, Component, DoCheck, ElementRef, EventEmitter, inject, Input, NgZone, OnDestroy, OnInit, Output, TemplateRef, ViewChild} from "@angular/core";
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
import {GRID_VIEW_TYPES, GridFields, SubRow} from "../../util/sub-row.util";
import {EditTypeComponent} from "../edit-type/edit-type.component";
import {EruptApiModel, Status} from "../../model/erupt-api.model";

// a file shown in an attachment cell
export interface GridFile {
    name: string;
    url: string;
    // the entry of the upload list it stands for, once the row is read
    file?: NzUploadFile;
}

const IMAGE_ACCEPT = [".bmp", ".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".avif", ".svg"];

// what a field holds, told by an icon ahead of its column title
const TYPE_ICONS: Partial<Record<EditType, string>> = {
    [EditType.INPUT]: "fa-font",
    [EditType.TEXTAREA]: "fa-align-left",
    [EditType.PASSWORD]: "fa-lock",
    [EditType.NUMBER]: "fa-hashtag",
    [EditType.SLIDER]: "fa-sliders",
    [EditType.RATE]: "fa-star-o",
    [EditType.CHOICE]: "fa-chevron-circle-down",
    [EditType.MULTI_CHOICE]: "fa-list-ul",
    [EditType.TAGS]: "fa-tags",
    [EditType.BOOLEAN]: "fa-check-square-o",
    [EditType.DATE]: "fa-calendar-o",
    [EditType.REFERENCE_TABLE]: "fa-link",
    [EditType.REFERENCE_TREE]: "fa-sitemap",
    [EditType.AUTO_COMPLETE]: "fa-search",
    [EditType.ATTACHMENT]: "fa-paperclip",
    [EditType.COLOR]: "fa-paint-brush",
    [EditType.ICON]: "fa-smile-o"
};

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
export class RowGridComponent implements OnInit, AfterViewInit, DoCheck, OnDestroy {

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

    readonly scroll = {x: ST_FIT};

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
    readonly uploadUrl = RestPath.file + "/upload/";

    constructor(private host: ElementRef<HTMLElement>, private zone: NgZone, private app: ApplicationRef) {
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
            ...this.fields.cells.map(field => field.fieldName + (this.sortable(field) ? "+" : ""))].join("|");
        if (shape !== this.shape) {
            this.shape = shape;
            this.columns = this.layColumns();
        }
    }

    // The number and the operations stay in sight. The last field
    // has no width of its own: it takes whatever room is left, until its user gives it one.
    private layColumns(): STColumn[] {
        const cells = this.fields.cells;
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
                className: this.viewOnly(field) ? "row-grid-view" : "row-grid-cell",
                // the host sorts, not the table: the rows on screen are a page of them
                sort: this.sortable(field) ? {compare: null, reName: {ascend: "asc", descend: "desc"}} : undefined
            })),
            {
                title: {render: this.operationHead}, render: this.operationCell, width: this.operationWidth,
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
        return this.fields.cells.find(field => field.fieldName === col.key);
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
    }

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
        return TYPE_ICONS[field.eruptFieldJson.edit.type] ?? "fa-font";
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
            + " " + (this.cellClass(row, field) || "");
    }

    // A yes or no is a box to tick, whatever the form draws for it (a switch, two buttons): the
    // grid draws it itself, the same before its row has controls and after, so nothing changes
    // as the pointer comes by.
    isBool(field: EruptFieldModel): boolean {
        return field.eruptFieldJson.edit.type === EditType.BOOLEAN;
    }

    // what the box shows before the row has controls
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

}
