import {Component, DoCheck, Inject, Input, OnDestroy, OnInit, Optional, ViewChild} from "@angular/core";
import {Subscription} from "rxjs";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {EruptFieldModel, VL} from "../../model/erupt-field.model";
import {EditType, Scene} from "../../model/erupt.enum";
import {DataService} from "@shared/service/data.service";
import {DataHandlerService} from "../../service/data-handler.service";
import {colRules} from "@shared/model/util.model";
import {EditTypeComponent} from "../edit-type/edit-type.component";
import {RowGridComponent} from "../row-grid/row-grid.component";
import {I18NService} from "@core";
import {NzModalService} from "ng-zorro-antd/modal";
import {SubRowColumns} from "../../util/sub-row-columns";
import {buildTemplate, cloneBuild, filledCount, GridFields, gridFields, offer, PARENT_FIELD, rowLabel, stripPk, SubRow, trailTitle} from "../../util/sub-row.util";

/**
 * TAB_TABLE_ADD as an editable grid: rows are typed straight into the table (RowGridComponent)
 * instead of one modal per row, and submitted with the parent record. Fields whose control does
 * not fit a cell are edited in the row's dialog, which shows the whole form of the row.
 */
@Component({
    standalone: false,
    selector: "erupt-tab-grid",
    templateUrl: "./tab-grid.component.html",
    styleUrls: ["./tab-grid.component.less"]
})
export class TabGridComponent implements OnInit, DoCheck, OnDestroy {

    @Input() eruptBuildModel: EruptBuildModel;

    @Input() tabErupt: {
        eruptBuildModel: EruptBuildModel;
        eruptFieldModel: EruptFieldModel;
    };

    // menu-bound ancestor erupt: set when this grid is nested inside another sub-form
    @Input() eruptParentName: string;

    // the records the parent form is nested in; none for the top form, whose own record starts it
    @Input() trail: string[];

    @ViewChild("grid", {static: true}) grid: RowGridComponent;

    readonly pageSize: number = 20;

    fields: GridFields = {cells: [], rest: []};

    rows: SubRow[] = [];

    pageIndex: number = 1;

    adding: boolean = false;

    // the rows checked in the grid, on the page on screen
    selected: SubRow[] = [];

    // rows a paste ran past the end of the page with: the page keeps them on screen until it is turned
    private extra: number = 0;

    private template: string;

    // initial values of the next new row, serialized
    private initValue: string;

    private builtFrom: any;

    // the options of the row fields that follow a field of the form the rows sit in, by field:
    // asked once for all the rows, each time the form's field changes
    private followed: Record<string, VL[]> = {};

    private follows: Subscription[] = [];

    constructor(private dataService: DataService,
                private dataHandlerService: DataHandlerService,
                private i18n: I18NService,
                @Inject(NzModalService) private modal: NzModalService,
                @Optional() private columns: SubRowColumns) {
    }

    get edit() {
        return this.tabErupt.eruptFieldModel.eruptFieldJson.edit;
    }

    get pagedRows(): SubRow[] {
        return this.rows.slice(this.pageOffset, this.pageOffset + this.pageSize + this.extra);
    }

    get pageOffset(): number {
        return (this.pageIndex - 1) * this.pageSize;
    }

    // the widths a user gives the columns are kept per sub-model, under the model it belongs to
    get widthKey(): string {
        return this.eruptBuildModel.eruptModel.eruptName + "." + this.tabErupt.eruptBuildModel.eruptModel.eruptName;
    }

    get anchorEruptName(): string {
        return this.eruptParentName || this.eruptBuildModel.eruptModel.eruptName;
    }

    private get pkCol(): string {
        return this.tabErupt.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
    }

    ngOnInit() {
        this.template = buildTemplate(this.tabErupt.eruptBuildModel);
        this.fields = gridFields(this.tabErupt.eruptBuildModel.eruptModel, false);
        this.syncFromValue();
        this.loadInitValue();
        this.followForm();
    }

    ngOnDestroy() {
        this.follows.forEach(it => it.unsubscribe());
    }

    private followForm() {
        const sub = this.tabErupt.eruptBuildModel.eruptModel;
        for (const field of sub.eruptFieldModels) {
            const edit = field.eruptFieldJson.edit;
            const depend = (edit.choiceType || edit.multiChoiceType)?.dependField;
            if (!depend?.startsWith(PARENT_FIELD)) continue;
            const source = this.eruptBuildModel.eruptModel.eruptFieldModelMap.get(depend.substring(PARENT_FIELD.length));
            // the value the form's field first holds is the record's, not a change: the rows keep theirs
            let depended: string = null;
            const follow = source?.eruptFieldJson.edit.$valueSubject?.subscribe(val => {
                const key = val == null || val === "" ? null : JSON.stringify(val);
                const changed = depended != null && key !== depended;
                depended = key ?? depended;
                const form = {erupt: this.eruptBuildModel.eruptModel.eruptName, data: this.dataHandlerService.eruptValueToObject(this.eruptBuildModel)};
                this.dataService.findChoiceItemFilter(sub.eruptName, field.fieldName, {$parent: form}, this.anchorEruptName).subscribe(options => {
                    this.followed[field.fieldName] = options;
                    this.rows.forEach(row => offer(row.build.eruptModel.eruptFieldModelMap.get(field.fieldName), options, changed));
                });
            });
            follow && this.follows.push(follow);
        }
    }

    // a row's build, with the options the form has its fields take
    private build(): EruptBuildModel {
        const build = cloneBuild(this.template);
        for (const name in this.followed) {
            offer(build.eruptModel.eruptFieldModelMap.get(name), this.followed[name]);
        }
        return build;
    }

    // rebuild the rows when $value is replaced after init (the record loads, a handler fills the form)
    ngDoCheck() {
        if (this.edit.$value !== this.builtFrom) {
            this.syncFromValue();
        }
    }

    // the row open in a column beside the form
    readonly openMark = (row: SubRow) => this.columns?.isOpen(row) ? "row-grid-open" : null;

    // whether a row holds anything in the fields no cell shows, which only its dialog can tell
    restFilled(row: SubRow): boolean {
        return this.fields.rest.some(f => filledCount(row.build, f) > 0);
    }

    /**
     * The whole form of a row, for the fields no cell holds: in a column beside the form when
     * the record form keeps columns, else in a dialog. It works on a copy of the row, so
     * cancelling leaves the row as it was and the row's own form keeps running.
     */
    editRow(row: SubRow) {
        const build = this.build();
        this.dataHandlerService.objectToEruptValue(this.dataHandlerService.eruptValueToObject(row.build), build, row.origin ?? null);
        const index = this.rows.indexOf(row);
        // the top record by its label (its own dialog names the model), a row by its field and label: "O-1 › Lines L1"
        const trail = [...(this.trail || [rowLabel(this.eruptBuildModel)]), this.edit.title + " " + rowLabel(build, index)];
        const mode = row.pk == null ? Scene.ADD : Scene.EDIT;
        const apply = () => this.dataHandlerService.objectToEruptValue(this.dataHandlerService.eruptValueToObject(build), row.build, row.origin ?? null);
        if (this.columns) {
            // the form this grid sits in: the record form has no trail, column n - 1 one of n + 1 records
            this.columns.open(this.trail ? this.trail.length - 1 : 0,
                {row, build, mode, parentEruptName: this.anchorEruptName, trail, apply});
            return;
        }
        const ref = this.modal.create({
            nzWrapClassName: "modal-lg",
            nzDraggable: true,
            nzStyle: {top: "20px"},
            nzMaskClosable: false,
            nzKeyboard: false,
            nzTitle: this.i18n.fanyi("global.editor") + ": " + trailTitle(trail),
            nzContent: EditTypeComponent,
            nzOnOk: () => {
                if (!ref.getContentComponent().eruptEditValidate()) {
                    return false;
                }
                apply();
                return true;
            }
        });
        Object.assign(ref.getContentComponent(), {
            col: colRules[3],
            eruptBuildModel: build,
            mode: mode,
            parentEruptName: this.anchorEruptName,
            trail: trail
        });
    }

    // A new row appears at once, from the initial values fetched ahead: keys typed right after
    // Enter must land in it. The values are then fetched again, since the server may hand out
    // different ones each time (a sequence number, the current time).
    addRow(focusCol?: number) {
        if (this.initValue) {
            this.insert(JSON.parse(this.initValue), this.rows.length);
            this.show(this.rows.length - 1, focusCol);
            this.loadInitValue();
        } else if (!this.adding) {
            this.adding = true;
            this.loadInitValue(() => {
                this.adding = false;
                this.addRow(focusCol);
            });
        }
    }

    // Enter in the last row on screen: on to the next page, or a new row after the very last
    enterLast(col: number) {
        const next = this.pageOffset + this.pagedRows.length;
        if (next < this.rows.length) {
            this.show(next, col);
        } else {
            this.addRow(col);
        }
    }

    copyRow(index: number) {
        const data = this.dataHandlerService.eruptValueToObject(this.rows[index].build);
        stripPk(data, this.tabErupt.eruptBuildModel);
        this.insert(data, index + 1, null);
        this.show(index + 1);
    }

    removeRow(index: number) {
        this.rows.splice(index, 1);
        this.pageIndex = Math.min(this.pageIndex, Math.max(1, Math.ceil(this.rows.length / this.pageSize)));
    }

    removeSelected() {
        const gone = new Set(this.selected);
        this.rows = this.rows.filter(row => !gone.has(row));
        this.extra = Math.max(0, this.extra - gone.size);
        this.edit.$tempValue = this.rows;
        this.grid.clearSelection();
        this.pageIndex = Math.min(this.pageIndex, Math.max(1, Math.ceil(this.rows.length / this.pageSize)));
    }

    turn(page: number) {
        this.pageIndex = page;
        this.extra = 0;
        this.grid.clearSelection();
    }

    /**
     * A paste or a fill that runs past the last row on screen: the rows after it are taken in
     * first, then new rows are made from the initial values. The grid writes into them at once,
     * so it is handed the longer page before this returns. Only the rows made are returned:
     * those are what an undo takes away again.
     */
    readonly addRows = (count: number): SubRow[] => {
        const end = this.pageOffset + this.pagedRows.length, after = this.rows.length - end;
        const made: SubRow[] = [];
        for (let i = after; i < count && this.initValue; i++) {
            this.insert(JSON.parse(this.initValue), this.rows.length);
            made.push(this.rows[this.rows.length - 1]);
        }
        this.extra += Math.min(count, after + made.length);
        this.grid.rows = this.pagedRows;
        return made;
    };

    readonly dropRows = (rows: SubRow[]) => {
        const gone = new Set(rows);
        this.rows = this.rows.filter(row => !gone.has(row));
        this.extra = Math.max(0, this.extra - gone.size);
        this.edit.$tempValue = this.rows;
        this.grid.rows = this.pagedRows;
    };

    private loadInitValue(then?: () => void) {
        this.dataService.getInitValue(this.tabErupt.eruptBuildModel.eruptModel.eruptName, this.anchorEruptName).subscribe({
            next: data => {
                this.initValue = JSON.stringify(data || {});
                then?.();
            },
            error: () => this.adding = false
        });
    }

    private insert(data: any, index: number, stored: any = data) {
        const build = this.build();
        this.dataHandlerService.objectToEruptValue(data, build, stored);
        this.rows.splice(index, 0, {build: build, pk: null});
    }

    // turn to the page of a row and focus it
    private show(index: number, col?: number) {
        this.pageIndex = Math.floor(index / this.pageSize) + 1;
        this.grid.focus(index - this.pageOffset, col);
    }

    private syncFromValue() {
        if (!this.edit.$value) {
            this.edit.$value = [];
        }
        this.builtFrom = this.edit.$value;
        this.pageIndex = 1;
        this.extra = 0;
        this.rows = (<any[]>this.edit.$value).map(origin => {
            const build = this.build();
            this.dataHandlerService.objectToEruptValue(origin, build);
            const row: SubRow = {build: build, pk: origin[this.pkCol], origin: origin};
            row.base = JSON.stringify(this.dataHandlerService.subRowToObject({build: build, pk: row.pk}, this.pkCol));
            return row;
        });
        this.edit.$tempValue = this.rows;
    }

}
