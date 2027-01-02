import {EruptModel} from "../model/erupt.model";
import {EditType} from "../model/erupt.enum";
import {groupKey} from "./group-key";

describe("groupKey", () => {
    const field = (type: EditType, ...views: string[]) => ({eruptFieldJson: {edit: {type, referenceTableType: {label: "name"}, referenceTreeType: {label: "name"}}, views: views.map(column => ({column}))}});
    const model = {
        eruptFieldModelMap: new Map<string, unknown>([["status", field(EditType.CHOICE, "status")],
            ["owner", field(EditType.REFERENCE_TABLE, "owner_name")], ["lead", field(EditType.REFERENCE_TREE, "lead_id", "lead_name")], ["dept", field(EditType.REFERENCE_TABLE, "dept_code")], ["org", field(EditType.REFERENCE_TREE)]])
    } as unknown as EruptModel;

    it("reads a reference by the column shown of it", () => {
        expect(groupKey(model, "owner")).toBe("owner_name");
        expect(groupKey(model, "owner.name")).toBe("owner_name");
    });

    it("prefers the column it is labelled by", () => {
        expect(groupKey(model, "lead")).toBe("lead_name");
        expect(groupKey(model, "dept")).toBe("dept_code");
    });

    it("leaves any other field as it is", () => {
        expect(groupKey(model, "status")).toBe("status");
        expect(groupKey(model, "org")).toBe("org");
    });
});
