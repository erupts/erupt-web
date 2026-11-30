import {buildTemplate, cloneBuild, gridFields, stripPk} from "./sub-row.util";
import {EditType} from "../model/erupt.enum";
import {EruptBuildModel} from "../model/erupt-build.model";

function field(fieldName: string, edit: any): any {
    return {fieldName, eruptFieldJson: {edit: edit && {title: fieldName, show: true, ...edit}}};
}

function build(fields: any[], tabErupts?: { [key: string]: EruptBuildModel }): EruptBuildModel {
    const eruptModel: any = {eruptJson: {primaryKeyCol: "id"}, eruptFieldModels: fields, eruptFieldModelMap: new Map()};
    fields.forEach(f => eruptModel.eruptFieldModelMap.set(f.fieldName, f));
    return {eruptModel, tabErupts};
}

describe("sub-row util", () => {

    describe("gridFields", () => {
        it("puts single-line controls in cells and leaves the rest to the dialog", () => {
            const fields = gridFields(build([
                field("name", {type: EditType.INPUT}),
                field("amount", {type: EditType.NUMBER}),
                field("remark", {type: EditType.TEXTAREA}),
                field("content", {type: EditType.HTML_EDITOR}),
                field("files", {type: EditType.ATTACHMENT}),
                field("unit", {type: EditType.CHOICE})
            ]).eruptModel);
            // an attachment keeps a column too, shown there and edited in the dialog
            expect(fields.cells.map(f => f.fieldName)).toEqual(["name", "amount", "remark", "files", "unit"]);
            expect(fields.rest.map(f => f.fieldName)).toEqual(["content"]);
        });

        it("leaves out layout fields, untitled fields and fields hidden for good", () => {
            const fields = gridFields(build([
                field("id", null),
                field("untitled", {type: EditType.INPUT, title: ""}),
                field("divide", {type: EditType.DIVIDE}),
                field("secret", {type: EditType.HIDDEN}),
                field("off", {type: EditType.INPUT, show: false}),
                field("ruled", {type: EditType.INPUT, show: false, dynamic: {dependField: "name"}})
            ]).eruptModel);
            expect(fields.cells.map(f => f.fieldName)).toEqual(["ruled"]);
            expect(fields.rest).toEqual([]);
        });

        it("refuses a model holding a field only a whole form can draw, unless told to leave it to the dialog", () => {
            const model = build([
                field("name", {type: EditType.INPUT}),
                field("children", {type: EditType.TAB_TABLE_ADD})
            ]).eruptModel;
            expect(gridFields(model)).toBeNull();
            const loose = gridFields(model, false);
            expect(loose.cells.map(f => f.fieldName)).toEqual(["name"]);
            expect(loose.rest.map(f => f.fieldName)).toEqual(["children"]);
        });
    });

    describe("cloneBuild", () => {
        it("gives every clone its own fields, without runtime state, and restores the maps", () => {
            const source = build([
                {...field("unit", {type: EditType.CHOICE, $value: "kg", $valueSubject: {}}), componentValue: [{value: "kg", label: "Kilo"}]}
            ]);
            const template = buildTemplate(source);
            const a = cloneBuild(template);
            const b = cloneBuild(template);
            const unit = a.eruptModel.eruptFieldModelMap.get("unit");
            expect(unit).toBe(a.eruptModel.eruptFieldModels[0]);
            expect(unit).not.toBe(b.eruptModel.eruptFieldModelMap.get("unit"));
            expect(unit.eruptFieldJson.edit.$value).toBeUndefined();
            expect((<any>unit.eruptFieldJson.edit).$valueSubject).toBeUndefined();
            expect(unit.choiceMap.get("kg").label).toBe("Kilo");
        });
    });

    describe("stripPk", () => {
        it("drops the pk of a row and of its added children, keeping referenced ones", () => {
            const child = build([field("name", {type: EditType.INPUT})]);
            const parent = build([
                field("items", {type: EditType.TAB_TABLE_ADD}),
                field("tags", {type: EditType.TAB_TABLE_REFER})
            ], {items: child, tags: child});
            const data = {id: 1, items: [{id: 2, name: "a"}], tags: [{id: 3}]};
            stripPk(data, parent);
            expect(data).toEqual({items: [{name: "a"}], tags: [{id: 3}]});
        });
    });

});
