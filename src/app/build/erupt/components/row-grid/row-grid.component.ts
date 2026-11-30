import {Component, ElementRef, EventEmitter, Input, NgZone, OnDestroy, Output, TemplateRef} from "@angular/core";
import {EruptFieldModel} from "../../model/erupt-field.model";
import {AttachmentEnum, DateEnum, EditType, Scene} from "../../model/erupt.enum";
import {DataService} from "@shared/service/data.service";
import {GRID_VIEW_TYPES, GridFields, SubRow} from "../../util/sub-row.util";

/**
 * The table of an editable grid: one row per {@link SubRow}, a cell per field. Every row runs a
 * headless edit form over its own build model and the cells stamp that form's field renderer, so
 * a cell is the very control the edit form would show, with the row's linkage rules, change
 * handlers and reference dependencies intact. What the rows are and where they are saved is the
 * host's business: the sub-table grid (TabGridComponent) submits them with their parent record,
 * the sheet view (SheetComponent) saves each one as a record of its own.
 */
@Component({
    standalone: false,
    selector: "erupt-row-grid",
    templateUrl: "./row-grid.component.html",
    styleUrls: ["./row-grid.component.less"]
})
export class RowGridComponent implements OnDestroy {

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

    // rows that came near the viewport or left it again, as many as moved at once
    @Output() rowsSeen = new EventEmitter<{ row: SubRow, near: boolean }[]>();

    private observer: IntersectionObserver;

    private watched = new Map<Element, SubRow>();

    // a mark of the host on a row (a draft, a row being saved)
    @Input() rowClass: (row: SubRow) => string = () => null;

    // a cell that only shows its value was clicked: the host opens whatever edits the row
    @Output() rowEdit = new EventEmitter<SubRow>();

    // Enter in the last row on screen; the payload is the column to carry on in
    @Output() enterLast = new EventEmitter<number>();

    // the row in focus
    active: SubRow = null;

    constructor(private host: ElementRef<HTMLElement>, private zone: NgZone) {
    }

    ngOnDestroy() {
        this.observer?.disconnect();
    }

    // One observer for all the rows: what moved in a scroll step is told in one go, so the host
    // is checked once however many rows crossed the edge. Nothing is watched for a host that
    // does not ask.
    watch(element: Element, row: SubRow) {
        if (!this.rowsSeen.observed) {
            return;
        }
        // a screen ahead, so a row is ready by the time scrolling reaches it
        this.observer ??= new IntersectionObserver(entries => {
            const moved = entries.filter(entry => this.watched.has(entry.target))
                .map(entry => ({row: this.watched.get(entry.target), near: entry.isIntersecting}));
            if (moved.length) {
                this.zone.run(() => this.rowsSeen.emit(moved));
            }
        }, {rootMargin: "400px"});
        this.watched.set(element, row);
        this.observer.observe(element);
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

    get tableWidth(): number {
        return this.fields.cells.reduce((sum, field) => sum + this.width(field), 0);
    }

    width(field: EruptFieldModel): number {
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

    // the row's own copy of a field of the model
    field(row: SubRow, field: EruptFieldModel): EruptFieldModel {
        return row.build.eruptModel.eruptFieldModelMap.get(field.fieldName);
    }

    // a column that shows its value without editing it
    viewOnly(field: EruptFieldModel): boolean {
        return GRID_VIEW_TYPES.includes(field.eruptFieldJson.edit.type);
    }

    isImage(field: EruptFieldModel): boolean {
        return field.eruptFieldJson.edit.attachmentType?.type === AttachmentEnum.IMAGE;
    }

    // the files a row holds in an attachment field, with the address each opens at
    files(row: SubRow, field: EruptFieldModel): { name: string, url: string }[] {
        return (this.field(row, field).eruptFieldJson.edit.$viewValue || [])
            .filter(file => file.url || file.response?.data)
            .map(file => ({
                name: (file.name || "").split("/").pop(),
                url: file.url || DataService.previewAttachment(file.response.data)
            }));
    }

    scene(row: SubRow): Scene {
        return row.pk == null ? Scene.ADD : Scene.EDIT;
    }

    // Enter in a text or number cell moves down a row: keyboard entry never has to leave the
    // table. Selects, pickers and suggestions keep Enter for themselves.
    onEnter(event: Event, index: number) {
        const input = event.target as HTMLElement;
        if ((event as KeyboardEvent).isComposing
            || !input.matches("input.ant-input, input.ant-input-number-input, textarea")
            || input.closest("erupt-auto-complete")) {
            return;
        }
        event.preventDefault();
        const cell = input.closest("td");
        const col = Array.from(cell.parentElement.children).indexOf(cell);
        if (index < this.rows.length - 1) {
            this.focus(index + 1, col);
        } else {
            this.enterLast.emit(col);
        }
    }

    // focus a cell of a row on screen once it is drawn; without a column, the first control of the row
    focus(index: number, col?: number) {
        setTimeout(() => {
            const tr = this.host.nativeElement.querySelectorAll("tbody > tr")[index];
            const scope = (col != null && tr?.children[col]) || tr;
            (scope?.querySelector("input:not([disabled]), textarea:not([disabled])") as HTMLElement)?.focus();
        });
    }

}
