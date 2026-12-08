import {Component, DoCheck, Inject, Input, OnInit, ViewChild} from "@angular/core";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {EruptFieldModel} from "../../model/erupt-field.model";
import {EditType, Scene} from "../../model/erupt.enum";
import {DataService} from "@shared/service/data.service";
import {DataHandlerService} from "../../service/data-handler.service";
import {colRules} from "@shared/model/util.model";
import {EditTypeComponent} from "../edit-type/edit-type.component";
import {RowGridComponent} from "../row-grid/row-grid.component";
import {I18NService} from "@core";
import {NzModalService} from "ng-zorro-antd/modal";
import {buildTemplate, cloneBuild, GridFields, gridFields, rowLabel, stripPk, SubRow, trailTitle} from "../../util/sub-row.util";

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
export class TabGridComponent implements OnInit, DoCheck {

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

    private template: string;

    // initial values of the next new row, serialized
    private initValue: string;

    private builtFrom: any;

    constructor(private dataService: DataService,
                private dataHandlerService: DataHandlerService,
                private i18n: I18NService,
                @Inject(NzModalService) private modal: NzModalService) {
    }

    get edit() {
        return this.tabErupt.eruptFieldModel.eruptFieldJson.edit;
    }

    get pagedRows(): SubRow[] {
        return this.rows.slice(this.pageOffset, this.pageOffset + this.pageSize);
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
    }

    // rebuild the rows when $value is replaced after init (the record loads, a handler fills the form)
    ngDoCheck() {
        if (this.edit.$value !== this.builtFrom) {
            this.syncFromValue();
        }
    }

    // whether a row holds anything in the fields no cell shows, which only its dialog can tell
    restFilled(row: SubRow): boolean {
        return this.fields.rest.some(f => {
            const edit = row.build.eruptModel.eruptFieldModelMap.get(f.fieldName).eruptFieldJson.edit;
            const value = edit.type === EditType.ATTACHMENT ? edit.$viewValue
                : edit.type === EditType.MULTI_FORM ? (edit.$tempValue || edit.$value) : edit.$value;
            return Array.isArray(value) ? value.length > 0 : value != null && value !== "";
        });
    }

    /**
     * The whole form of a row in a dialog, for the fields no cell holds. It works on a copy of
     * the row, so cancelling leaves the row as it was and the row's own form keeps running.
     */
    editRow(row: SubRow) {
        const build = cloneBuild(this.template);
        this.dataHandlerService.objectToEruptValue(this.dataHandlerService.eruptValueToObject(row.build), build);
        const index = this.rows.indexOf(row);
        // the top record by its label (its own dialog names the model), a row by its field and label: "O-1 › Lines L1"
        const trail = [...(this.trail || [rowLabel(this.eruptBuildModel)]), this.edit.title + " " + rowLabel(build, index)];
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
                this.dataHandlerService.objectToEruptValue(this.dataHandlerService.eruptValueToObject(build), row.build);
                return true;
            }
        });
        Object.assign(ref.getContentComponent(), {
            col: colRules[3],
            eruptBuildModel: build,
            mode: row.pk == null ? Scene.ADD : Scene.EDIT,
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
        this.insert(data, index + 1);
        this.show(index + 1);
    }

    removeRow(index: number) {
        this.rows.splice(index, 1);
        this.pageIndex = Math.min(this.pageIndex, Math.max(1, Math.ceil(this.rows.length / this.pageSize)));
    }

    private loadInitValue(then?: () => void) {
        this.dataService.getInitValue(this.tabErupt.eruptBuildModel.eruptModel.eruptName, this.anchorEruptName).subscribe({
            next: data => {
                this.initValue = JSON.stringify(data || {});
                then?.();
            },
            error: () => this.adding = false
        });
    }

    private insert(data: any, index: number) {
        const build = cloneBuild(this.template);
        this.dataHandlerService.objectToEruptValue(data, build);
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
        this.rows = (<any[]>this.edit.$value).map(origin => {
            const build = cloneBuild(this.template);
            this.dataHandlerService.objectToEruptValue(origin, build);
            const row: SubRow = {build: build, pk: origin[this.pkCol], origin: origin};
            row.base = JSON.stringify(this.dataHandlerService.subRowToObject({build: build, pk: row.pk}, this.pkCol));
            return row;
        });
        this.edit.$tempValue = this.rows;
    }

}
