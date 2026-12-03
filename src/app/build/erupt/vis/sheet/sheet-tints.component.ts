import {Component, EventEmitter, Input, OnChanges, Output} from "@angular/core";
import {EruptFieldModel, VL} from "../../model/erupt-field.model";
import {EditType} from "../../model/erupt.enum";
import {EruptModel} from "../../model/erupt.model";
import {loadTints, saveTints, SheetTint, TINT_DATE, TINT_SIGNS, TINT_UNARY, TintColor, TintOp, TintScope} from "./sheet-tint";

/**
 * The button of the page's toolbar that opens the coloring rules of a model, which color its rows
 * in the table and in the sheet alike. A rule takes effect as
 * it is drawn up: there is nothing to confirm, and nothing is stored but in this browser.
 */
@Component({
    standalone: false,
    selector: "sheet-tints",
    templateUrl: "./sheet-tints.component.html",
    styleUrls: ["./sheet-tints.component.less"]
})
export class SheetTintsComponent implements OnChanges {

    @Input() eruptModel: EruptModel;

    @Output() tintsChange = new EventEmitter<SheetTint[]>();

    tints: SheetTint[] = [];

    // what a rule can go by: the columns of the list, by the key a row holds each under
    fields: { key: string, title: string, model: EruptFieldModel }[] = [];

    open: boolean = false;

    private readonly dateOps = Object.values(TintOp);

    private readonly ops = this.dateOps.filter(op => !TINT_DATE.includes(op));

    readonly colors = Object.values(TintColor);

    readonly scopes = Object.values(TintScope);

    readonly signs = TINT_SIGNS;

    ngOnChanges() {
        this.fields = (this.eruptModel.tableColumns || []).map(view => ({
            // a column of a nested path is held under the path with "_" for "."
            key: view.column.replace(/\./g, "_"), title: view.title, model: view.eruptFieldModel
        }));
        this.tints = loadTints(this.eruptModel.eruptName);
    }

    add() {
        this.tints = [...this.tints, {
            field: null, op: TintOp.EQ, value: "", scope: TintScope.ROW,
            // the next color not taken yet, so two rules differ at a glance
            color: this.colors.find(color => !this.tints.some(tint => tint.color === color)) ?? TintColor.RED
        }];
        this.changed();
    }

    remove(tint: SheetTint) {
        this.tints = this.tints.filter(one => one !== tint);
        this.changed();
    }

    // the conditions a field can be put to: a date also against today
    opsOf(tint: SheetTint): TintOp[] {
        return this.dated(tint) ? this.dateOps : this.ops;
    }

    private dated(tint: SheetTint): boolean {
        return this.fields.find(one => one.key === tint.field)?.model?.eruptFieldJson.edit?.type === EditType.DATE;
    }

    // a value of one field means nothing to another, nor does a condition only a date can be put to
    fieldChanged(tint: SheetTint) {
        tint.value = "";
        if (TINT_DATE.includes(tint.op) && !this.dated(tint)) {
            tint.op = TintOp.EQ;
        }
        this.changed();
    }

    // a new list each time: the sheet takes the rules up by it
    changed() {
        saveTints(this.eruptModel.eruptName, this.tints);
        this.tintsChange.emit([...this.tints]);
    }

    unary(tint: SheetTint): boolean {
        return TINT_UNARY.includes(tint.op);
    }

    // What the field can hold, where that is a list: its options, or yes and no. The list sends
    // the stored value, so a rule compares with that and shows the label.
    options(tint: SheetTint): VL[] {
        const field = this.fields.find(one => one.key === tint.field)?.model;
        const edit = field?.eruptFieldJson.edit;
        if (edit?.type === EditType.BOOLEAN) {
            return [{value: "true", label: edit.boolType.trueText}, {value: "false", label: edit.boolType.falseText}];
        }
        return field?.choiceMap?.size ? Array.from(field.choiceMap.values()) : null;
    }

}
