import {Component, DoCheck, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, ViewChild} from "@angular/core";
import {STColumnButton} from "@delon/abc/st";
import {DataService} from "@shared/service/data.service";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {EruptFieldModel} from "../../model/erupt-field.model";
import {FieldVisibility, Power, Vis} from "../../model/erupt.model";
import {TableStyle} from "../../model/erupt.vo";
import {DataHandlerService} from "../../service/data-handler.service";
import {RowGridComponent} from "../../components/row-grid/row-grid.component";
import {buildTemplate, cloneBuild, GridFields, gridFields, SubRow} from "../../util/sub-row.util";

// One record under edit. A row without a pk is a draft: typed in, not created yet.
interface SheetRow extends SubRow {
    // the row of the list this record came with (row power, the handle the page knows it by)
    item?: any;
    // the record has arrived and the controls are mounted; until then the row shows the text of the list
    loaded: boolean;
    // the record is being read
    loading?: boolean;
    // the row is near the viewport: only then are its controls mounted
    near?: boolean;
    // what the controls of the cells held when they were last looked at: a cheap sign of a change
    seen?: string;
    // the cells differ from what is stored (`base`)
    dirty: boolean;
    saving: boolean;
}

/**
 * The records of a model as an editable sheet: every cell is the control of the edit form, and a
 * row is saved with its save button, as the whole record the edit dialog would submit, so
 * validation, DataProxy hooks and approval flows apply unchanged. A new row is a draft until it
 * is saved. Fields too large for a cell are left to the page's edit dialog.
 *
 * Rows are mounted by sight: a record is read, and its controls mounted, while its row is near
 * the viewport; away from it the row shows the text the list delivered, unless it holds changes
 * not saved yet. So a page of hundreds of rows costs one list query, and every check of the page
 * only the rows on screen.
 */
@Component({
    standalone: false,
    selector: "vis-sheet",
    templateUrl: "./sheet.component.html",
    styleUrls: ["./sheet.component.less"]
})
export class SheetComponent implements OnInit, OnChanges, DoCheck {

    @Input() eruptBuildModel: EruptBuildModel;

    // the page of the list the sheet lays out; each record is read by its pk
    @Input() data: any[] = [];

    @Input() vis: Vis;

    // create and save a record the way the page's own dialogs do (flow, link tree, drill);
    // true once it went through, after which the page reads the list again
    @Input() add: (data: any) => Promise<boolean>;

    @Input() update: (data: any) => Promise<boolean>;

    // the buttons of the table's operation column, drawn here as they are there
    @Input() buttons: STColumnButton[] = [];

    // pk of the record to open in the page's edit dialog
    @Output() onEdit = new EventEmitter<any>();

    // the list rows of the checked records, for the page's actions on several rows (delete, batch edit, export)
    @Output() onSelectionChange = new EventEmitter<any[]>();

    // the page's own add dialog is wanted: a required field has no cell to be typed into
    @Output() onAdd = new EventEmitter<void>();

    @ViewChild("grid", {static: true}) grid: RowGridComponent;

    fields: GridFields = {cells: [], rest: []};

    rows: SheetRow[] = [];

    savingAll: boolean = false;

    // bound into the grid, which calls them bare
    readonly rowReadonly = (row: SheetRow) => row.saving || !this.editable(row);

    readonly rowReady = (row: SheetRow) => row.pk == null || row.loaded && (row.near || row.dirty || row.saving);

    // a draft is no record yet: nothing the page could act on
    readonly rowSelectable = (row: SheetRow) => row.pk != null;

    // what the list shows for the cell, where it is plain enough to print
    readonly rowText = (row: SheetRow, field: EruptFieldModel) => {
        const value = row.item?.[field.fieldName];
        return value == null || typeof value === "object" ? "" : String(value);
    };

    readonly rowClass = (row: SheetRow) => row.pk == null ? "sheet-draft" : row.dirty ? "sheet-dirty" : null;

    private template: string;

    // initial values of the next draft, serialized
    private initValue: string;

    constructor(private dataService: DataService,
                private dataHandler: DataHandlerService) {
    }

    private get eruptName(): string {
        return this.eruptBuildModel.eruptModel.eruptName;
    }

    private get pkCol(): string {
        return this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
    }

    private get power(): Power {
        return this.eruptBuildModel.eruptModel.eruptJson.power;
    }

    // As wide as the buttons a row can show: save and reset, then the table's own. An icon takes
    // 14px, a label its text, and 17px of divider sits between two buttons.
    get operationWidth(): number {
        const widths = [14, 14, ...this.buttons.map(button =>
            button.icon ? 14 : 14 * String(typeof button.text === "string" ? button.text : "").replace(/<[^>]*>/g, "").trim().length + 12)];
        return 22 + widths.reduce((sum, width) => sum + width, 0) + 17 * (widths.length - 1);
    }

    // whether a button of the table applies to the row; like the table, it reads the row of the list
    enabled(button: STColumnButton, row: SheetRow): boolean {
        return !button.iif || !!button.iif(row.item, button, null);
    }

    hidden(button: STColumnButton, row: SheetRow): boolean {
        return button.iifBehavior !== "disabled" && !this.enabled(button, row);
    }

    // a button states its icon, label and class outright or per row
    icon(button: STColumnButton, row: SheetRow): { type: string, theme?: any, twoToneColor?: string } {
        const icon = typeof button.icon === "function" ? button.icon(row.item, button) : button.icon;
        return typeof icon === "string" ? {type: icon} : <any>icon;
    }

    text(button: STColumnButton, row: SheetRow): string {
        return (typeof button.text === "function" ? button.text(row.item, button) : button.text) || "";
    }

    className(button: STColumnButton, row: SheetRow): string {
        return (typeof button.className === "function" ? (<Function>button.className)(row.item, button) : button.className) || "";
    }

    // the question a button asks before it acts (delete)
    pop(button: STColumnButton): string {
        return typeof button.pop === "string" ? button.pop : null;
    }

    press(button: STColumnButton, row: SheetRow) {
        if (this.enabled(button, row)) {
            (<Function>button.click)(row.item, null, null);
        }
    }

    get canAdd(): boolean {
        return this.power.add;
    }

    // a draft can only be finished in the sheet when every required field has a cell
    private get inlineAdd(): boolean {
        return !!this.add && !this.fields.rest.some(f => f.eruptFieldJson.edit.notNull);
    }

    ngOnInit() {
        this.template = buildTemplate(this.eruptBuildModel);
        const fields = gridFields(this.eruptBuildModel.eruptModel, false);
        this.fields = {cells: fields.cells.filter(f => this.listed(f)), rest: fields.rest};
        this.sync();
        if (this.canAdd && this.inlineAdd) {
            this.loadInitValue();
        }
    }

    ngOnChanges(changes: SimpleChanges) {
        if (changes["data"] && this.template) {
            this.sync();
        }
    }

    // Marks the rows whose cells no longer hold what is stored. The controls are compared as they
    // are on every check, which is cheap; only a row that moved is converted to what it would store,
    // since a control may reshape its value without changing it.
    ngDoCheck() {
        for (const row of this.rows) {
            // a row without controls cannot have changed
            if (row.saving || !this.rowReady(row)) {
                continue;
            }
            const seen = this.raw(row);
            if (seen !== row.seen) {
                row.seen = seen;
                row.dirty = this.stored(row) !== row.base;
            }
        }
    }

    editable(row: SheetRow): boolean {
        return row.pk == null || this.power.edit && row.item?.[TableStyle.power]?.edit !== false;
    }

    // a draft is created, a record is saved whole, as the edit dialog would submit it
    // resolves to whether the row is stored now
    save(row: SheetRow): Promise<boolean> {
        if (row.saving || !row.dirty) {
            return Promise.resolve(false);
        }
        const data = this.dataHandler.eruptValueToObject(row.build);
        row.saving = true;
        return (row.pk == null ? this.add(data) : this.update(data)).then(ok => ok, () => false).then(ok => {
            row.saving = false;
            if (!ok) {
                return false;
            }
            if (row.pk == null) {
                // the page reads the list again, and the record comes back as a row of its own
                this.discard(row);
            } else {
                // the page reads the list again, which reads this row again too
                row.dirty = false;
            }
            return true;
        });
    }

    // the rows holding changes not saved yet, drafts included: what the page's bottom bar sums up
    get unsaved(): SheetRow[] {
        return this.rows.filter(row => row.dirty);
    }

    // One row after the other, since each may ask something first (an approval flow to pick); the
    // first row that does not go through stops the rest, so its message is the one on screen.
    async saveAll() {
        if (this.savingAll) {
            return;
        }
        this.savingAll = true;
        try {
            for (const row of this.unsaved) {
                if (!await this.save(row)) {
                    break;
                }
            }
        } finally {
            this.savingAll = false;
        }
    }

    // every record back to what is stored; a draft is stored nowhere, so it goes
    revertAll() {
        this.unsaved.forEach(row => row.pk == null ? this.discard(row) : this.revert(row));
    }

    // back to what is stored
    revert(row: SheetRow) {
        row.dirty = false;
        this.load(row);
    }

    addRow(col?: number) {
        if (!this.inlineAdd) {
            this.onAdd.emit();
            return;
        }
        if (!this.initValue) {
            this.loadInitValue(() => this.addRow(col));
            return;
        }
        const build = cloneBuild(this.template);
        this.dataHandler.objectToEruptValue(JSON.parse(this.initValue), build);
        const row: SheetRow = {build, pk: null, loaded: true, dirty: false, saving: false};
        row.base = this.stored(row);
        this.rows.push(row);
        this.grid.focus(this.rows.length - 1, col);
        this.loadInitValue();
    }

    enterLast(col: number) {
        if (this.canAdd && this.inlineAdd) {
            this.addRow(col);
        }
    }

    select(rows: SheetRow[]) {
        this.onSelectionChange.emit(rows.map(row => row.item));
    }

    discard(row: SheetRow) {
        this.rows = this.rows.filter(r => r !== row);
    }

    // the columns a view lists or leaves out, as its other views do
    private listed(field: EruptFieldModel): boolean {
        if (!this.vis?.fields?.length) {
            return true;
        }
        const named = this.vis.fields.includes(field.fieldName);
        return this.vis.fieldVisibility === FieldVisibility.INCLUDE ? named : !named;
    }

    /**
     * Lines the rows up with the page of the list. A record already on screen keeps its row, so
     * a reload never takes a control away from under the cursor, and a row with changes not saved
     * yet keeps them; the other rows already read are read again, and the rest wait to be seen.
     * Drafts stay at the end.
     */
    private sync() {
        // the page dropped its selection with the list it read anew
        this.grid.clearSelection();
        const known = new Map<any, SheetRow>();
        this.rows.filter(row => row.pk != null).forEach(row => known.set(row.pk, row));
        const drafts = this.rows.filter(row => row.pk == null);
        this.rows = (this.data || []).map(item => {
            const pk = item[this.pkCol];
            const row = known.get(pk) || {build: cloneBuild(this.template), pk, loaded: false, dirty: false, saving: false};
            row.item = item;
            if (row.loaded && !row.dirty) {
                this.load(row);
            }
            return row;
        }).concat(drafts);
    }

    // rows came near the viewport or left it: a row coming near has its record read (once) and
    // its controls take the place of the text, a row leaving gives them up again
    seen(moved: { row: SheetRow, near: boolean }[]) {
        for (const {row, near} of moved) {
            row.near = near;
            if (near && !row.loaded && !row.loading && row.pk != null) {
                this.load(row);
            }
        }
    }

    // reads a record and lays it over its row
    private load(row: SheetRow) {
        row.loading = true;
        this.dataService.queryEruptDataById(this.eruptName, row.pk).subscribe(data => {
            row.loading = false;
            if (!data || row.dirty) {
                return;
            }
            this.dataHandler.objectToEruptValue(data, row.build);
            row.loaded = true;
            row.seen = this.raw(row);
            row.base = this.stored(row);
        });
    }

    // what the controls of the cells hold right now
    private raw(row: SheetRow): string {
        return JSON.stringify(this.fields.cells.map(f =>
            row.build.eruptModel.eruptFieldModelMap.get(f.fieldName).eruptFieldJson.edit.$value ?? null));
    }

    // what the cells would store
    private stored(row: SheetRow): string {
        const values = this.dataHandler.eruptValueToObject(row.build);
        return JSON.stringify(this.fields.cells.map(f => values[f.fieldName] ?? null));
    }

    private loadInitValue(then?: () => void) {
        this.dataService.getInitValue(this.eruptName).subscribe(data => {
            this.initValue = JSON.stringify(data || {});
            then?.();
        });
    }

}
