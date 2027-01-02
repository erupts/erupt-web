import {EruptModel} from "../model/erupt.model";
import {EditType} from "../model/erupt.enum";

// The key of a row that a view groups by. A row holds of a reference no more than the columns shown of it, by name
// (owner_name), be it owner or owner.name the view is set to
export const groupKey = (model: EruptModel, field: string): string => {
    const {edit, views} = model.eruptFieldModelMap?.get(field)?.eruptFieldJson ?? {};
    if (![EditType.REFERENCE_TABLE, EditType.REFERENCE_TREE].includes(edit?.type)) return field.replace(/\./g, "_");
    const label = (edit.type === EditType.REFERENCE_TABLE ? edit.referenceTableType : edit.referenceTreeType)?.label.replace(/\./g, "_");
    return (views?.find(it => it.column === `${field}_${label}`) ?? views?.[0])?.column ?? field;
};
