import {AfterViewChecked, Component, DoCheck, ElementRef, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, TemplateRef, ViewChild} from "@angular/core";
import {STColumnButton, STDragOptions, titleTextWidth} from "@shared/component/st";
import {I18NService} from "@core";
import {DataService} from "@shared/service/data.service";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {EruptFieldModel} from "../../model/erupt-field.model";
import {DateEnum, EditType, PagingType} from "../../model/erupt.enum";
import {FieldVisibility, Power, Vis} from "../../model/erupt.model";
import {TableStyle} from "../../model/erupt.vo";
import {DataHandlerService} from "../../service/data-handler.service";
import {RowGridComponent} from "../../components/row-grid/row-grid.component";
import {buildTemplate, cloneBuild, GridFields, gridFields, SubRow} from "../../util/sub-row.util";
import {loadTints, SheetTint, tintClasses} from "./sheet-tint";

// One record under edit. A row without a pk is a draft: typed in, not created yet.
interface SheetRow extends SubRow {
    // the row of the list this record came with (row power, the handle the page knows it by)
    item?: any;
    // the record has arrived and the controls are mounted; until then the row shows the text of the list
    loaded: boolean;
    // the record is being read, until this settles
    loading?: Promise<void>;
    // the row is near the viewport: its record is read, so its controls can come at once
    near?: boolean;
    // its controls are mounted: the row is worked in, or about to be (the pointer is on it)
    live?: boolean;
    // a cell of it is drawn with another control than its column declares (an onchange handler
    // goes by the record): only the control shows it right, so it stands while the row is near
    shaped?: boolean;
    // what the controls of the cells held when they were last looked at: a cheap sign of a change
    seen?: string;
    // the cells differ from what is stored (`base`)
    dirty: boolean;
    // the fields whose cells do
    changed?: Set<string>;
    // the row of the list with the changes of the cells laid over it, while there are any
    shown?: any;
    // the last save did not go through, and nothing was changed since
    failed?: boolean;
    saving: boolean;
}

/**
 * The records of a model as an editable sheet: every cell is the control of the edit form, and a
 * row is saved with its save button, as the whole record the edit dialog would submit, so
 * validation, DataProxy hooks and approval flows apply unchanged. A new row is a draft until it
 * is saved. Fields too large for a cell are left to the page's edit dialog.
 *
 * Rows are mounted by need. A row shows the text the list delivered, which in a sheet looks like
 * its controls at rest; its record is read while it is near the viewport, and its controls take
 * the place of the text once the pointer is on it or the row beside it is worked in. They stay
 * until the row scrolls away, unless it holds changes not saved yet. Building the controls is
 * what a row costs, so a page of hundreds of rows appears and scrolls as plain text does.
 */
@Component({
    standalone: false,
    selector: "vis-sheet",
    templateUrl: "./sheet.component.html",
    styleUrls: ["./sheet.component.less"]
})
export class SheetComponent implements OnInit, OnChanges, DoCheck, AfterViewChecked {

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

    // the coloring rules as the user just changed them; until then, the ones this browser kept
    @Input() tints: SheetTint[];

    // rows dragged into another order (a model ordered by hand); null where they are not
    @Input() drag: STDragOptions = null;

    // the height the rows scroll in under a header that stays (see the grid)
    @Input() scrollY: string;

    // how tall a row is: the density of the page's table
    @Input() rowHeight: number = null;

    // the page reads its records: bars where the rows will be, or a spinner over the rows there are
    @Input() querying: boolean = false;

    // what the host puts at the end of the head (the gear of the column settings)
    @Input() headTools: TemplateRef<any>;

    // pk of the record to open in the page's edit dialog
    @Output() onEdit = new EventEmitter<any>();

    // the list rows of the checked records, for the page's actions on several rows (delete, batch edit, export)
    @Output() onSelectionChange = new EventEmitter<any[]>();

    // a column title asks for an order: field -> asc | desc, empty when it was given up
    @Output() onSort = new EventEmitter<Record<string, string>>();

    // the page's own add dialog is wanted: a required field has no cell to be typed into
    @Output() onAdd = new EventEmitter<void>();

    @ViewChild("grid", {static: true}) grid: RowGridComponent;

    fields: GridFields = {cells: [], rest: []};

    rows: SheetRow[] = [];

    savingAll: boolean = false;

    // bound into the grid, which calls them bare
    readonly rowReadonly = (row: SheetRow) => row.saving || !this.editable(row);

    readonly rowReady = (row: SheetRow) => row.pk == null || row.loaded && (row.live || row.dirty || row.saving || row.shaped && !!row.near);

    // the buttons of a row need no record: they show for every row near the viewport
    readonly rowOperable = (row: SheetRow) => !!row.near || this.rowReady(row);

    // a draft is no record yet: nothing the page could act on
    readonly rowSelectable = (row: SheetRow) => row.pk != null;

    // What the cell holds: of the record once it is read (the list leaves out what it has no column for)
    readonly rowValue = (row: SheetRow, field: EruptFieldModel) => row.loaded
        ? row.build.eruptModel.eruptFieldModelMap.get(field.fieldName)?.eruptFieldJson.edit.$value
        : row.item?.[field.fieldName];

    // What the list shows for the cell, where it is plain enough to print. A row shows this until
    // it is worked in, so a date is cut to what its control would show (the list sends ISO text).
    readonly rowText = (row: SheetRow, field: EruptFieldModel) => {
        // the record once it is read: the list may show a value dressed by the model (a DataProxy)
        const stored = row.loaded ? this.rowValue(row, field) : undefined;
        let value = stored != null && typeof stored !== "object" ? stored : row.item?.[field.fieldName];
        if (value == null || typeof value === "object") {
            // a reference is in the list as the column shown of it (its name), under that column's key
            value = row.item?.[field.eruptFieldJson.views?.[0]?.column];
        }
        if (value == null || typeof value === "object") {
            return "";
        }
        const edit = field.eruptFieldJson.edit;
        // the list sends what is stored: a switch and a choice show what that stands for
        if (edit.type === EditType.BOOLEAN && edit.boolType) {
            return value === true || value === "true" ? edit.boolType.trueText : edit.boolType.falseText;
        }
        if (edit.type === EditType.CHOICE) {
            return field.choiceMap?.get(value + "")?.label ?? String(value);
        }
        if (edit.type === EditType.DATE && typeof value === "string") {
            const length = ({[DateEnum.DATE]: 10, [DateEnum.DATE_TIME]: 19} as Record<string, number>)[edit.dateType?.type];
            return length ? value.replace("T", " ").slice(0, length) : value;
        }
        return String(value);
    };

    // a draft is new as a whole: only a record tells which of its cells moved
    readonly cellChanged = (row: SheetRow, field: EruptFieldModel) =>
        row.pk != null && row.dirty && !!row.changed?.has(field.fieldName);

    readonly rowClass = (row: SheetRow) =>
        (row.pk == null ? "sheet-draft" : row.dirty ? "sheet-dirty" : "") + (row.failed ? " sheet-failed" : "")
        + " " + tintClasses(this.rules, row.shown ?? row.item);

    // a rule goes by what the row shows: what is stored, under what is being typed into it
    readonly cellClass = (row: SheetRow, field: EruptFieldModel) =>
        tintClasses(this.rules, row.shown ?? row.item, field.fieldName);

    private keptTints: SheetTint[];

    private get rules(): SheetTint[] {
        return this.tints ?? (this.keptTints ??= loadTints(this.eruptName));
    }


    // the columns the table itself sorts by, where the server does the sorting
    readonly sortable = (field: EruptFieldModel) => this.sorted.has(field.fieldName);

    private sorted = new Set<string>();

    private template: string;

    // initial values of the next draft, serialized
    private initValue: string;

    // the widest row of buttons on screen, as drawn
    private opsWidth: number = 0;

    // the buttons are about to be measured
    private measuring: boolean = false;

    constructor(private dataService: DataService,
                private dataHandler: DataHandlerService,
                private i18n: I18NService,
                private host: ElementRef<HTMLElement>) {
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

    // As wide as the widest row of buttons on screen, so the column holds no room nobody uses;
    // never narrower than its title. Until a row is drawn, as wide as the buttons are reckoned.
    get operationWidth(): number {
        return Math.max(30 + Math.max(this.opsWidth, this.reckonedOpsWidth), titleTextWidth(this.i18n.fanyi("table.operation")) + 26);
    }

    // What the buttons of a row should take: the table's own, or save and reset, which take their
    // place in a row that holds changes.
    // An icon takes about 16px, a label its text, and 12px sits between two buttons.
    private get reckonedOpsWidth(): number {
        const widths = this.buttons.map(button =>
            button.icon ? 16 : 14 * String(typeof button.text === "string" ? button.text : "").replace(/<[^>]*>/g, "").trim().length + 12);
        const own = widths.reduce((sum, width) => sum + width, 0) + 12 * Math.max(widths.length - 1, 0);
        return Math.max(own, this.rows.some(row => this.editable(row)) ? 44 : 0);
    }

    // The buttons differ by row and by moment (a reset once a row holds changes, a button a rule
    // hides), so the column is sized from what is drawn. Its width does not change what is drawn,
    // so this settles in one pass.
    // Measured once the check is over, not within it: while a row trades its plain buttons for
    // the working ones, both sets are in the cell for a moment, and the column would take the
    // width of the two for good.
    ngAfterViewChecked() {
        if (this.measuring) {
            return;
        }
        this.measuring = true;
        Promise.resolve().then(() => {
            this.measuring = false;
            const widest = Math.max(0, ...Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>(".sheet-ops"))
                .map(ops => ops.offsetWidth));
            // never narrower again: the column would move under the pointer as rows are saved
            if (widest > this.opsWidth) {
                this.opsWidth = widest;
            }
        });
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
        this.fields = {cells: fields.cells.filter(f => this.listed(f)), rest: fields.rest, columns: fields.columns.filter(f => this.listed(f))};
        const paging = this.eruptBuildModel.eruptModel.eruptJson.layout?.pagingType;
        if (!paging || paging === PagingType.BACKEND) {
            this.sorted = new Set((this.eruptBuildModel.eruptModel.tableColumns || [])
                .filter(view => view.sortable).map(view => view.column));
        }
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
                // something was changed: the row is no longer the one that was refused
                row.failed = false;
                const stored = this.stored(row);
                row.dirty = stored !== row.base;
                row.changed = row.dirty ? this.differing(stored, row.base) : null;
                const values: any[] = row.dirty ? JSON.parse(stored) : null;
                row.shown = values && Object.assign({}, row.item,
                    Object.fromEntries(this.fields.cells.map((field, i) => [field.fieldName, values[i]])));
            }
        }
    }

    // Values the server changed on its own (the order of rows dragged elsewhere), by primary key: a
    // row read already takes them as what is stored, so neither it nor its save goes back on them,
    // whatever else is being edited in it.
    takeStored(field: string, values: Record<string, any>) {
        const at = this.fields.cells.findIndex(cell => cell.fieldName === field);
        this.rows.filter(row => row.loaded && row.pk != null && String(row.pk) in values).forEach(row => {
            const edit = row.build.eruptModel.eruptFieldModelMap.get(field)?.eruptFieldJson.edit;
            if (!edit) {
                return;
            }
            const value = values[String(row.pk)];
            edit.$value = edit.$stored = value;
            if (at >= 0 && row.base) {
                const base: any[] = JSON.parse(row.base);
                base[at] = value;
                row.base = JSON.stringify(base);
            }
        });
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
        if (!this.grid.forms.get(row).numbersValid(undefined, this.rows.indexOf(row) + 1)) {
            row.failed = true;
            return Promise.resolve(false);
        }
        const data = this.dataHandler.eruptValueToObject(row.build);
        row.saving = true;
        return (row.pk == null ? this.add(data) : this.update(data)).then(ok => ok, () => false).then(ok => {
            row.saving = false;
            // the message of a refusal goes by; the row keeps saying it is the one, until it is changed
            row.failed = !ok;
            if (!ok) {
                return false;
            }
            if (row.pk == null) {
                // the page reads the list again, and the record comes back as a row of its own
                this.discard(row);
            } else {
                // the page reads the list again, which reads this row again too
                row.dirty = false;
                row.shown = null;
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
        row.failed = false;
        row.shown = null;
        this.load([row]);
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
        this.grid.forget(row);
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
        const rows = (this.data || []).map(item => {
            const pk = item[this.pkCol];
            const row = known.get(pk) || {build: cloneBuild(this.template), pk, loaded: false, dirty: false, saving: false};
            row.item = item;
            return row;
        });
        this.load(rows.filter(row => row.loaded && !row.dirty));
        this.rows = rows.concat(drafts);
    }

    // rows came near the viewport or left it: a row coming near has its record read (once), so
    // its controls can come the moment they are wanted; a row leaving gives them up again
    seen(moved: { row: SheetRow, near: boolean }[]) {
        moved.forEach(({row, near}) => {
            row.near = near;
            if (!near) {
                row.live = false;
            }
        });
        this.load(moved.filter(({row, near}) => near && !row.loaded && !row.loading && row.pk != null).map(({row}) => row));
    }

    // Rows the grid is about to write into (a paste, a fill, an undo): their controls are mounted
    // once their records are here, so what is written is laid over what is stored
    readonly prepare = (rows: SheetRow[]): Promise<void> => {
        rows.forEach(row => row.live = true);
        const reading = rows.filter(row => row.loading).map(row => row.loading);
        const unread = rows.filter(row => !row.loaded && !row.loading && row.pk != null);
        return Promise.all([...reading, this.load(unread)]).then(() => undefined);
    };

    // drafts for a paste that runs past the last row, where rows are added in the sheet
    readonly addRows = (count: number): SheetRow[] => {
        if (!this.canAdd || !this.inlineAdd || !this.initValue) {
            return [];
        }
        const made: SheetRow[] = [];
        for (let i = 0; i < count; i++) {
            const build = cloneBuild(this.template);
            this.dataHandler.objectToEruptValue(JSON.parse(this.initValue), build);
            const row: SheetRow = {build, pk: null, loaded: true, dirty: false, saving: false};
            row.base = this.stored(row);
            made.push(row);
        }
        // the grid goes on with the same list: the rows are added to it
        this.rows.push(...made);
        return made;
    };

    readonly dropRows = (rows: SheetRow[]) => rows.forEach(row => this.discard(row));

    // a row is about to be worked in: its controls are mounted, as soon as its record is here
    want(row: SheetRow) {
        row.live = true;
        if (!row.loaded && !row.loading && row.pk != null) {
            this.load([row]);
        }
    }

    // Reads records and lays each over its row. The rows that came into sight together are read
    // in one call, so they turn into controls together instead of one request at a time.
    private load(rows: SheetRow[]): Promise<void> {
        if (!rows.length) {
            return Promise.resolve();
        }
        let done: () => void;
        const reading = new Promise<void>(resolve => done = resolve);
        rows.forEach(row => row.loading = reading);
        this.dataService.queryEruptDataByIds(this.eruptName, rows.map(row => row.pk)).subscribe({
            next: list => {
                const records = new Map<string, any>((list || []).map(data => [String(data[this.pkCol]), data]));
                for (const row of rows) {
                    row.loading = null;
                    const data = records.get(String(row.pk));
                    if (!data || row.dirty) {
                        continue;
                    }
                    this.dataHandler.objectToEruptValue(data, row.build);
                    row.loaded = true;
                    row.seen = this.raw(row);
                    row.base = this.stored(row);
                    // what is stored now is where the row's history starts
                    this.grid.forget(row);
                    this.settle(row);
                }
                done();
            },
            // left as text, and read again the next time they come into sight
            error: () => {
                rows.forEach(row => row.loading = null);
                done();
            }
        });
        return reading;
    }

    // what the controls of the cells hold right now
    // The record is asked about once it is read, not when the pointer comes by: a cell whose
    // control follows the record (a value typed as its row's type says) shows right from the start
    private settle(row: SheetRow) {
        row.build.$settled = true;
        this.dataHandler.settle(row.build, (field, form) => this.dataService.onChange(this.eruptName, field, form),
            () => !row.dirty && !row.saving).subscribe(() => {
            row.shaped = this.dataHandler.retyped(row.build);
            if (!row.dirty && !row.saving) {
                // the same record in other controls: not a change
                row.seen = this.raw(row);
                row.base = this.stored(row);
            }
        });
    }

    private raw(row: SheetRow): string {
        return JSON.stringify(this.fields.cells.map(f =>
            row.build.eruptModel.eruptFieldModelMap.get(f.fieldName).eruptFieldJson.edit.$value ?? null));
    }

    // the fields two rows of stored values (`stored`) differ in
    private differing(now: string, base: string): Set<string> {
        const a: any[] = JSON.parse(now), b: any[] = JSON.parse(base || "[]");
        return new Set(this.fields.cells.filter((_, i) => JSON.stringify(a[i]) !== JSON.stringify(b[i] ?? null))
            .map(field => field.fieldName));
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
