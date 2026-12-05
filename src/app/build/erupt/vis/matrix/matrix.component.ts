import {Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, TemplateRef, ViewChild} from '@angular/core';
import {forkJoin, Observable, of} from "rxjs";
import {map} from "rxjs/operators";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {Vis} from "../../model/erupt.model";
import {EditType} from "../../model/erupt.enum";
import {Edit, EruptFieldModel, VL} from "../../model/erupt-field.model";
import {QueryCondition, QueryExpression} from "../../model/erupt.vo";
import {DataService} from "@shared/service/data.service";
import {Status} from "../../model/erupt-api.model";
import {NzMessageService} from "ng-zorro-antd/message";
import {NzModalService} from "ng-zorro-antd/modal";
import {I18NService} from "@core";

// one value of an axis field: what a record stores, and what the header shows
export interface MatrixAxis {
    key: any;
    label: string;
}

// what a cell is edited with: a tick (the record exists or not), a pick among options, typed text
enum CellKind {
    TICK = "TICK", PICK = "PICK", TYPE = "TYPE"
}

// the records at the crossing of a row and a column; one, once the search pins every other field
export interface MatrixCell {
    records: any[];
    label: string;
    color?: string;
    // a change of the cell on its way to the server: shown at once, not to be touched until the rows are read again
    pending?: boolean;
}

// a whole row or column, as its header's menu acts on it
interface MatrixLine {
    axis: MatrixAxis;
    row: boolean;
}

/**
 * The records pivoted into a grid (Vis.Type.MATRIX): a row per option of one field, a column per
 * option of another, a cell showing a third field of the record at their crossing. Filling an
 * empty cell adds the record, changing it saves that one field, clearing it deletes the record.
 * <p>
 * A cell names one record only while the search (or the link tree) pins every other field the
 * form requires; until then the view asks for them rather than show cells that are several.
 */
@Component({
    standalone: false,
    selector: 'vis-matrix',
    templateUrl: './matrix.component.html',
    styleUrls: ['./matrix.component.less']
})
export class MatrixComponent implements OnChanges {

    @Input() eruptBuildModel: EruptBuildModel;
    @Input() data: any[] = [];
    @Input() vis: Vis;
    // the search the rows were read with
    @Input() conditions: QueryCondition[] = [];
    // adds a record the way the page does (tree node, drill, approval flow); resolves to whether it went
    // through. Quiet: no message and no reading of the rows, which a run of cells does once at its end
    @Input() add: (data: any, quiet?: boolean) => Promise<boolean>;
    // a record was changed or deleted: the page reads its rows again
    @Output() changed = new EventEmitter<void>();

    rows: MatrixAxis[] = [];
    columns: MatrixAxis[] = [];
    // titles of the fields the search has yet to pin
    missing: string[] = [];
    corner = "";
    kind = CellKind.PICK;

    // rows and columns changed places
    flipped = false;

    // the header whose menu is open, and what it can set its cells to
    line: MatrixLine | null = null;
    lineChoices: VL[] = [];

    // the cell just cleared, which the message offers to bring back
    private cleared: { row: MatrixAxis, column: MatrixAxis, value: any } | null = null;
    private clearedMessage: string;
    @ViewChild("undoTpl") private undoTpl: TemplateRef<void>;

    // the cell whose menu or input is open, and what it offers
    active: { row: MatrixAxis, column: MatrixAxis, cell: MatrixCell } | null = null;
    choices: VL[] = [];
    typing: { row: MatrixAxis, column: MatrixAxis, text: string } | null = null;

    private cells = new Map<string, MatrixCell>();
    // changes shown ahead of the server, by cell; null stands for a cell emptied. Done ones go with the next rows
    private ahead = new Map<string, { cell: MatrixCell | null, done: boolean }>();
    private scope: { [field: string]: any } = {};
    // options by field and the form values they were read for
    private optionCache = new Map<string, VL[]>();
    // a build started later wins over one still loading its options
    private round = 0;

    protected readonly CellKind = CellKind;

    constructor(private dataService: DataService, private msg: NzMessageService,
                private modal: NzModalService, private i18n: I18NService) {
    }

    ngOnChanges(changes: SimpleChanges) {
        if (changes['data']) {
            for (const [key, change] of this.ahead) if (change.done) this.ahead.delete(key);
        }
        if (changes['data'] || changes['vis'] || changes['conditions']) this.build();
    }

    private get rowField(): string {
        return this.flipped ? this.vis.matrixView.columnField : this.vis.matrixView.rowField;
    }

    private get columnField(): string {
        return this.flipped ? this.vis.matrixView.rowField : this.vis.matrixView.columnField;
    }

    flip() {
        this.flipped = !this.flipped;
        this.build();
    }

    get canAdd(): boolean {
        return !!this.add && !!this.eruptBuildModel.power.add;
    }

    get canEdit(): boolean {
        return !!this.eruptBuildModel.power.edit && this.field(this.valueField)?.eruptFieldJson.edit?.readOnly?.edit !== true;
    }

    get canDelete(): boolean {
        return !!this.eruptBuildModel.power.delete;
    }

    private get eruptName(): string {
        return this.eruptBuildModel.eruptModel.eruptName;
    }

    private get valueField(): string {
        return this.vis.matrixView.valueField;
    }

    private field(name: string): EruptFieldModel | undefined {
        return name ? this.eruptBuildModel.eruptModel.eruptFieldModelMap?.get(name as unknown as String) : undefined;
    }

    private title(field: EruptFieldModel): string {
        return field.eruptFieldJson.edit?.title || field.eruptFieldJson.views?.[0]?.title || field.fieldName;
    }

    private build() {
        if (!this.eruptBuildModel || !this.vis?.matrixView) return;
        const {rowField, columnField, valueField} = this;
        const round = ++this.round;
        this.active = this.typing = null;
        this.scope = this.pinned();
        const axes = [rowField, columnField, valueField];
        this.missing = this.eruptBuildModel.eruptModel.eruptFieldModels
            .filter(it => it.eruptFieldJson.edit?.notNull && !axes.includes(it.fieldName) && this.scope[it.fieldName] == null)
            .map(it => this.title(it));
        if (this.missing.length) {
            this.rows = this.columns = [];
            return;
        }
        const valueEdit = this.field(valueField)?.eruptFieldJson.edit;
        this.kind = !valueField ? CellKind.TICK
            : valueEdit?.type === EditType.CHOICE || valueEdit?.type === EditType.BOOLEAN ? CellKind.PICK : CellKind.TYPE;
        this.corner = this.title(this.field(rowField));
        forkJoin([this.options(rowField, this.scope), this.options(columnField, this.scope)]).subscribe(([rows, columns]) => {
            if (round !== this.round) return;
            this.rows = this.axis(rowField, rows);
            this.columns = this.axis(columnField, columns);
            // the options a column's cells pick among, read ahead so a menu opens filled
            const prefetch = this.kind === CellKind.PICK ? this.columns.map(column => this.options(valueField, this.form(this.rows[0], column))) : [];
            (prefetch.length ? forkJoin(prefetch) : of([])).subscribe(() => {
                if (round === this.round) this.layout();
            });
        });
    }

    // what the search and the selected tree node fix a field to, in the shape a form submits
    private pinned(): { [field: string]: any } {
        const pinned: { [field: string]: any } = {};
        for (const condition of this.conditions || []) {
            let value = condition.value;
            if (Array.isArray(value)) {
                if ((condition.expression && condition.expression !== QueryExpression.IN) || value.length !== 1) continue;
                value = value[0];
            } else if (condition.expression && condition.expression !== QueryExpression.EQ) {
                continue;
            }
            if (value != null && value !== "") pinned[condition.key] = value;
        }
        const linkTree = this.eruptBuildModel.eruptModel.eruptJson.linkTree;
        // the selected node, which the page holds as the one key of a list
        const node = Array.isArray(linkTree?.value) ? linkTree.value[0] : linkTree?.value;
        if (linkTree?.field && node != null && node !== "") {
            const edit = this.field(linkTree.field)?.eruptFieldJson.edit;
            pinned[linkTree.field] = {[edit?.referenceTreeType?.id ?? edit?.referenceTableType?.id ?? "id"]: node};
        }
        return pinned;
    }

    // the form a cell stands for: the pinned fields and the two of its axes
    private form(row: MatrixAxis | undefined, column: MatrixAxis | undefined): { [field: string]: any } {
        return {...this.scope, [this.rowField]: row?.key, [this.columnField]: column?.key};
    }

    /**
     * Every option a field offers for a form: a choice's items, or what its handler returns for
     * the field it depends on. Null for a field that lists nothing: its axis is the values stored.
     */
    private options(name: string, form: { [field: string]: any }): Observable<VL[] | null> {
        const edit: Edit | undefined = this.field(name)?.eruptFieldJson.edit;
        if (edit?.type === EditType.BOOLEAN) {
            return of([{value: <any>true, label: edit.boolType?.trueText ?? "true"}, {value: <any>false, label: edit.boolType?.falseText ?? "false"}]);
        }
        if (edit?.type !== EditType.CHOICE) return of(null);
        const depend = edit.choiceType?.dependField;
        if (!depend && edit.choiceType?.items?.length) return of(edit.choiceType.items);
        const key = name + "|" + (depend ? JSON.stringify(form[depend] ?? null) : "");
        const cached = this.optionCache.get(key);
        if (cached) return of(cached);
        const fetch = depend ? this.dataService.findChoiceItemFilter(this.eruptName, name, form) : this.dataService.findChoiceItem(this.eruptName, name);
        return fetch.pipe(map(vls => {
            this.optionCache.set(key, vls || []);
            return vls || [];
        }));
    }

    // the options in their order, then whatever the records hold beyond them, so no record is left out
    private axis(name: string, options: VL[] | null): MatrixAxis[] {
        const axis: MatrixAxis[] = (options || []).map(it => ({key: it.value, label: it.label}));
        for (const record of this.data || []) {
            const value = record[name];
            if (value == null || value === "") continue;
            if (!axis.some(it => this.hit(it, value))) axis.push({key: value, label: String(value)});
        }
        return axis;
    }

    // a record carries the stored value; a source that resolves the label is read as well
    private hit(axis: MatrixAxis, value: any): boolean {
        return value == axis.key || value == axis.label;
    }

    private layout() {
        const {rowField, columnField, valueField} = this;
        this.cells = new Map();
        for (const record of this.data || []) {
            const row = this.rows.find(it => this.hit(it, record[rowField]));
            const column = this.columns.find(it => this.hit(it, record[columnField]));
            if (!row || !column) continue;
            const key = this.cellKey(row, column);
            const cell = this.cells.get(key) ?? {records: [], label: ""};
            cell.records.push(record);
            if (valueField) Object.assign(cell, this.face(row, column, record[valueField]));
            this.cells.set(key, cell);
        }
    }

    // how a value reads in a cell: the label and color of the option it is, or the value itself
    private face(row: MatrixAxis, column: MatrixAxis, value: any): { label: string, color?: string } {
        const choice = this.offers(row, column)?.find(it => it.value == value || it.label == value)
            ?? this.field(this.valueField)?.eruptFieldJson.edit?.choiceType?.items?.find(it => it.value == value || it.label == value);
        return {label: choice?.label ?? (value == null ? "" : String(value)), color: choice?.color};
    }

    // the options a cell picks among, once read; undefined until then or for a value that is typed
    private offers(row: MatrixAxis, column: MatrixAxis): VL[] | undefined {
        const edit = this.field(this.valueField)?.eruptFieldJson.edit;
        if (edit?.type !== EditType.CHOICE) return undefined;
        if (!edit.choiceType?.dependField && edit.choiceType?.items?.length) return edit.choiceType.items;
        return this.optionCache.get(this.choiceKey(row, column));
    }

    private cellKey(row: MatrixAxis, column: MatrixAxis): string {
        return JSON.stringify([row.key, column.key]);
    }

    private choiceKey(row: MatrixAxis, column: MatrixAxis): string {
        const depend = this.field(this.valueField)?.eruptFieldJson.edit?.choiceType?.dependField;
        return this.valueField + "|" + (depend ? JSON.stringify(this.form(row, column)[depend] ?? null) : "");
    }

    // the cell as it reads now: a change on its way to the server comes before what the rows hold
    cell(row: MatrixAxis, column: MatrixAxis): MatrixCell | undefined {
        const key = this.cellKey(row, column);
        const ahead = this.ahead.get(key);
        return ahead ? ahead.cell ?? undefined : this.cells.get(key);
    }

    busy(row: MatrixAxis, column: MatrixAxis): boolean {
        return this.ahead.has(this.cellKey(row, column));
    }

    // a cell of several records (the search does not tell them apart) is shown, not edited;
    // an empty one that no option fits stays empty
    editable(row: MatrixAxis, column: MatrixAxis): boolean {
        if (this.busy(row, column)) return false;
        const cell = this.cell(row, column);
        if (!cell) return this.canAdd && (this.kind !== CellKind.PICK || this.offers(row, column)?.length !== 0);
        return cell.records.length === 1 && (this.kind === CellKind.TICK ? this.canDelete : this.canEdit || this.canDelete);
    }

    // opens the menu of a cell on the options its row and column leave it
    open(row: MatrixAxis, column: MatrixAxis) {
        this.active = {row, column, cell: this.cell(row, column)};
        this.choices = [];
        this.options(this.valueField, this.form(row, column)).subscribe(vls => {
            if (this.active?.row === row && this.active?.column === column) this.choices = vls || [];
        });
    }

    chosen(choice: VL): boolean {
        const record = this.active?.cell?.records[0];
        return !!record && (record[this.valueField] == choice.value || record[this.valueField] == choice.label);
    }

    pick(choice: VL) {
        if (!this.active || this.chosen(choice)) return;
        this.write(this.active.row, this.active.column, choice.value);
    }

    tick(row: MatrixAxis, column: MatrixAxis) {
        if (!this.editable(row, column)) return;
        if (this.cell(row, column)) this.clear(row, column);
        else this.write(row, column, undefined);
    }

    type(row: MatrixAxis, column: MatrixAxis) {
        if (!this.editable(row, column)) return;
        this.typing = {row, column, text: this.cell(row, column)?.label ?? ""};
    }

    typed() {
        const typing = this.typing;
        if (!typing) return;
        this.typing = null;
        const cell = this.cell(typing.row, typing.column);
        const text = typing.text.trim();
        if (text === (cell?.label ?? "")) return;
        if (text === "") {
            if (cell && this.canDelete) this.clear(typing.row, typing.column);
            return;
        }
        this.write(typing.row, typing.column, text);
    }

    // an empty cell becomes a record, a filled one has its value saved
    private write(row: MatrixAxis, column: MatrixAxis, value: any) {
        this.run([this.set(row, column, value)]);
    }

    clear(row: MatrixAxis, column: MatrixAxis) {
        const cell = this.cell(row, column);
        if (!cell || cell.records.length !== 1 || !this.canDelete || this.busy(row, column)) return;
        const value = this.valueField ? cell.records[0][this.valueField] : undefined;
        this.run([this.unset(row, column)]).then(done => {
            if (!done || !this.canAdd) return;
            this.cleared = {row, column, value};
            this.clearedMessage = this.msg.success(this.undoTpl, {nzDuration: 5000}).messageId;
        });
    }

    // brings the cell just cleared back, as a record of the same values
    undo() {
        const cleared = this.cleared;
        this.cleared = null;
        this.msg.remove(this.clearedMessage);
        if (cleared && !this.cell(cleared.row, cleared.column)) this.write(cleared.row, cleared.column, cleared.value);
    }

    // the menu of a row's or a column's header: every option a cell of it takes
    openLine(axis: MatrixAxis, row: boolean) {
        this.line = {axis, row};
        const offers = this.lineCells(this.line).map(([r, c]) => this.offers(r, c) || []);
        this.lineChoices = offers.flat().filter((it, i, all) => all.findIndex(o => o.value == it.value) === i);
    }

    private lineCells(line: MatrixLine): [MatrixAxis, MatrixAxis][] {
        return line.row ? this.columns.map(column => [line.axis, column]) : this.rows.map(row => [row, line.axis]);
    }

    // sets every cell of the line that takes the value; a cell it does not fit is left as it is
    fillLine(value: any) {
        if (!this.line) return;
        const steps = this.lineCells(this.line).filter(([row, column]) => {
            if (!this.editable(row, column)) return false;
            const cell = this.cell(row, column);
            if (cell ? !this.canEdit && this.kind !== CellKind.TICK : !this.canAdd) return false;
            if (this.kind === CellKind.TICK) return !cell;
            const offers = this.offers(row, column);
            if (offers && !offers.some(it => it.value == value && !it.disable)) return false;
            return !cell || cell.records[0][this.valueField] != value;
        }).map(([row, column]) => this.set(row, column, value));
        this.run(steps);
    }

    clearLine() {
        if (!this.line || !this.canDelete) return;
        const targets = this.lineCells(this.line).filter(([row, column]) =>
            !this.busy(row, column) && this.cell(row, column)?.records.length === 1);
        if (!targets.length) return;
        this.modal.confirm({
            nzTitle: this.i18n.fanyi("matrix.clear_line").replace("{0}", this.line.axis.label).replace("{1}", String(targets.length)),
            nzOkDanger: true,
            nzOnOk: () => {
                this.run(targets.map(([row, column]) => this.unset(row, column)));
            }
        });
    }

    // one cell's change: shown at once, and the request that makes it so
    private set(row: MatrixAxis, column: MatrixAxis, value: any): () => Promise<boolean> {
        const key = this.cellKey(row, column);
        const cell = this.cells.get(key);
        const change = {cell: {records: cell?.records ?? [{}], pending: true, ...this.face(row, column, value)}, done: false};
        this.ahead.set(key, change);
        return async () => {
            let ok: boolean;
            if (!cell) {
                const data = this.form(row, column);
                if (this.valueField) data[this.valueField] = value;
                ok = await this.add(data, true).catch(() => false);
            } else {
                ok = await this.sent(this.dataService.updateEruptCell(this.eruptName, this.pk(cell), this.valueField, value));
            }
            this.settle(key, change, ok);
            return ok;
        };
    }

    private unset(row: MatrixAxis, column: MatrixAxis): () => Promise<boolean> {
        const key = this.cellKey(row, column);
        const cell = this.cells.get(key);
        const change = {cell: null, done: false};
        this.ahead.set(key, change);
        return async () => {
            const ok = await this.sent(this.dataService.deleteEruptData(this.eruptName, this.pk(cell)));
            this.settle(key, change, ok);
            return ok;
        };
    }

    private pk(cell: MatrixCell): any {
        return cell.records[0][this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol];
    }

    private sent(request: Observable<{ status?: Status }>): Promise<boolean> {
        return new Promise(resolve => request.subscribe({
            next: res => resolve(res?.status === Status.SUCCESS),
            error: () => resolve(false)
        }));
    }

    // a change that went through stays in view until the rows carrying it arrive; one refused goes back
    private settle(key: string, change: { done: boolean }, ok: boolean) {
        if (ok) change.done = true;
        else if (this.ahead.get(key) === change) this.ahead.delete(key);
    }

    // the changes one after another, then the rows read once; resolves to whether all went through
    private async run(steps: (() => Promise<boolean>)[]): Promise<boolean> {
        if (!steps.length) return false;
        let all = true, any = false;
        for (const step of steps) {
            const ok = await step();
            all = all && ok;
            any = any || ok;
        }
        if (any) this.changed.emit();
        return all;
    }

}
