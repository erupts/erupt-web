import {Edit, EruptFieldModel, NumberType} from "../model/erupt-field.model";
import {EruptBuildModel} from "../model/erupt-build.model";
import {EditType} from "../model/erupt.enum";

// what @NumberType holds when a bound is not declared: no limit, a long column may rightly exceed it
const UNDECLARED = 2147483647;

// the limits a number box keeps to: the declared ones, else what a js number holds exactly
export function numberLimits({min, max}: NumberType): { min: number, max: number } {
    return {
        min: min == null || min === -UNDECLARED ? Number.MIN_SAFE_INTEGER : min,
        max: max == null || max === UNDECLARED ? Number.MAX_SAFE_INTEGER : max
    };
}

export interface RefusedNumber {
    // the field of the form asked about: the number itself, or the sub-table holding it
    field: EruptFieldModel;
    // the number, and the 1-based row it sits in when the field is a sub-table
    number: EruptFieldModel;
    row?: number;
}

// Why a number cannot be stored: an i18n key and its arguments. The stored value itself passes, as it
// does on the server: a limit tightened later must not block editing the rest of an old record.
export function numberRefusal(edit: Edit): { key: string, args: number[] } | null {
    if (edit.type !== EditType.NUMBER || edit.$value == null || !edit.numberType) {
        return null;
    }
    const value = +edit.$value;
    if (edit.$stored != null && value === +edit.$stored) {
        return null;
    }
    const {min, max} = numberLimits(edit.numberType), precision = edit.numberType.precision;
    if (value < min || value > max) {
        if (min !== Number.MIN_SAFE_INTEGER && max !== Number.MAX_SAFE_INTEGER) {
            return {key: "edit_type.number_range", args: [min, max]};
        }
        return value < min ? {key: "edit_type.number_min", args: [min]} : {key: "edit_type.number_max", args: [max]};
    }
    if (precision >= 0 && !fitsPrecision(value, precision)) {
        return precision === 0 ? {key: "edit_type.number_integer", args: []} : {key: "edit_type.number_precision", args: [precision]};
    }
    return null;
}

export function fitsPrecision(value: number, precision: number): boolean {
    return +value.toFixed(precision) === value;
}

// the first number of a form that cannot be stored, looked for in what it nests as well
export function refusedNumber(build: EruptBuildModel, among: (field: EruptFieldModel) => boolean = () => true): RefusedNumber | null {
    for (const field of build.eruptModel.eruptFieldModels) {
        const edit = field.eruptFieldJson.edit;
        if (!edit?.show || !edit.title || !among(field)) {
            continue;
        }
        if (numberRefusal(edit)) {
            return {field, number: field};
        }
        if (edit.type === EditType.COMBINE && build.combineErupts?.[field.fieldName]) {
            const inner = refusedNumber({eruptModel: build.combineErupts[field.fieldName]} as EruptBuildModel);
            if (inner) {
                return inner;
            }
        }
        if ((edit.type === EditType.TAB_TABLE_ADD || edit.type === EditType.MULTI_FORM) && Array.isArray(edit.$tempValue)) {
            for (const [i, row] of edit.$tempValue.entries()) {
                const inner = row.build && refusedNumber(row.build);
                if (inner) {
                    return {field, number: inner.number, row: i + 1};
                }
            }
        }
    }
    return null;
}
