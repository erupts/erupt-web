import {Edit, EruptFieldModel, VL} from "../model/erupt-field.model";
import {EruptModel, Tree} from "../model/erupt.model";
import {BoolEnum, DateEnum, EditType} from "../model/erupt.enum";
import {deepCopy} from "@delon/util";
import {Injectable} from "@angular/core";
import {forkJoin, Observable, of} from "rxjs";
import {catchError, map} from "rxjs/operators";
import {EruptBuildModel} from "../model/erupt-build.model";
import {DataService} from "@shared/service/data.service";
import {DatePipe} from "@angular/common";
import {parseDate, WEEK_DATE_FNS, WEEK_DATE_PIPE} from "@shared/util/date.util";
import {QueryCondition, QueryExpression} from "../model/erupt.vo";
import {isNotNull} from "@shared/util/erupt.util";
import {NzUploadFile} from "ng-zorro-antd/upload";
import {NzTreeNodeOptions} from "ng-zorro-antd/core/tree";
import {I18NService} from "@core";
import {SubRow} from "../util/sub-row.util";

// Collection types a TAGS field may be bound to besides an array (String[] reports as "String[]")
const PLURAL_TYPES = ['List', 'Set', 'Collection', 'ArrayList', 'LinkedList', 'HashSet', 'LinkedHashSet', 'TreeSet'];

// A TAGS field bound to String[] / List<String> / Set<String> travels as a JSON array, not a joined string
export function isPluralField(field: EruptFieldModel): boolean {
    const type = field.fieldReturnName;
    return !!type && (type.endsWith('[]') || PLURAL_TYPES.includes(type));
}

// Tags out of a stored value: an array as is, else split by the separator, or a JSON array when it is "[]"
export function parseTags(raw: any, sep: string): string[] {
    if (raw === null || raw === undefined || raw === '') return [];
    if (Array.isArray(raw)) return raw.map(String);
    const text = String(raw);
    if (sep === '[]') {
        try {
            const parsed = JSON.parse(text);
            return Array.isArray(parsed) ? parsed.map(String) : [text];
        } catch {
            return [text];
        }
    }
    return text.split(sep);
}

@Injectable()
export class DataHandlerService {

    private datePipe: DatePipe;

    constructor(private i18n: I18NService) {
        this.datePipe = i18n.datePipe;
    }


    // BoolTypeProxy on the server has already resolved AUTO (notNull → SWITCH, else RADIO),
    // so the schema only ever carries one of the two concrete widgets
    isBoolSwitch(edit: Edit): boolean {
        return edit.boolType?.type === BoolEnum.SWITCH;
    }

    initErupt(em: EruptBuildModel) {
        this.buildErupt(em.eruptModel);
        em.eruptModel.eruptJson.power = em.power;
        if (em.tabErupts) {
            for (let key in em.tabErupts) {
                if ("eruptName" in em.tabErupts[key].eruptModel) {
                    this.initErupt(em.tabErupts[key]);
                }
            }
        }
        if (em.combineErupts) {
            for (let key in em.combineErupts) {
                this.buildErupt(em.combineErupts[key]);
            }
        }
        if (em.referenceErupts) {
            for (let key in em.referenceErupts) {
                this.buildErupt(em.referenceErupts[key]);
            }
        }
    }

    buildErupt(eruptModel: EruptModel) {
        eruptModel.tableColumns = [];
        eruptModel.eruptFieldModelMap = new Map<String, EruptFieldModel>();
        eruptModel.eruptFieldModels.forEach(field => {
            if (!field.eruptFieldJson.edit) {
                return;
            }
            if (field.componentValue) {
                field.choiceMap = new Map<String, VL>();
                field.choiceLabelMap = new Map<String, VL>()
                for (let vl of field.componentValue) {
                    field.choiceMap.set(vl.value, vl);
                    field.choiceLabelMap.set(vl.label, vl)
                }
            }
            field.eruptFieldJson.edit.$value = field.value;
            eruptModel.eruptFieldModelMap.set(field.fieldName, field);
            switch (field.eruptFieldJson.edit.type) {
                case EditType.INPUT:
                    const inputType = field.eruptFieldJson.edit.inputType;
                    if (inputType.prefix.length > 0) {
                        inputType.prefixValue = inputType.prefix[0].value;
                    }
                    if (inputType.suffix.length > 0) {
                        inputType.suffixValue = inputType.suffix[0].value;
                    }
                    break;
                case EditType.SLIDER:
                    const markPoints = field.eruptFieldJson.edit.sliderType.markPoints;
                    const marks = field.eruptFieldJson.edit.sliderType.marks = {};
                    if (markPoints.length > 0) {
                        markPoints.forEach(m => {
                            marks[m] = "";
                        });
                    }
                    break;
            }
            //generate columns
            field.eruptFieldJson.views.forEach(view => {
                if (view.column) {
                    //fix defect where sub-class property values could not be correctly retrieved when displayed in the table
                    view.column = field.fieldName + "_" + view.column.replace(/\./g, "_");
                } else {
                    view.column = field.fieldName;
                }
                const deepField = <EruptFieldModel>deepCopy(field);
                deepField.eruptFieldJson.views = null;
                view.eruptFieldModel = deepField;
                eruptModel.tableColumns.push(view);
            });
        });
    }

    dataTreeToZorroTree(nodes: Tree[], expandLevel: number, leafOnly: boolean = false): NzTreeNodeOptions[] {
        const tempNodes: NzTreeNodeOptions[] = [];
        nodes.forEach(node => {
            const hasChildren = !!node.children?.length;
            let option: any = {
                key: node.id,
                title: node.label,
                data: node.data,
                expanded: node.level <= expandLevel,
                isLeaf: !hasChildren
            };
            if (hasChildren) {
                // leaf-only mode: a parent stays visible for navigation but cannot be picked
                if (leafOnly) {
                    option.selectable = false;
                    option.disableCheckbox = true;
                }
                option.children = this.dataTreeToZorroTree(node.children, expandLevel, leafOnly);
            }
            tempNodes.push(option);
        });
        return tempNodes;
    }

    countNodes(nodes: Tree[]): number {
        return nodes.reduce((sum, n) => sum + 1 + this.countNodes(n.children ?? []), 0);
    }

    eruptObjectToCondition(obj: Object): QueryCondition[] {
        let queryCondition: QueryCondition[] = [];
        for (let key in obj) {
            let val = obj[key];
            if (typeof val == "string") {
                val = val.trim();
            }
            queryCondition.push({
                key: key,
                value: val
            });
        }
        return queryCondition;
    }

    // Values for a new record, taken from the equals conditions of fields marked @Search(fillAdd = true)
    searchFillValues(searchErupt: EruptModel): object {
        if (!searchErupt) return {};
        const fillFields = new Set(searchErupt.eruptFieldModels
            .filter(f => f.eruptFieldJson.edit?.search?.fillAdd)
            .map(f => f.fieldName));
        const values = {};
        for (const c of this.buildSearchConditions(searchErupt)) {
            if (fillFields.has(c.key) && c.expression === QueryExpression.EQ) values[c.key] = c.value;
        }
        return values;
    }

    /**
     * What the search form holds, as plain data a URL can carry: per field its value (v), display
     * value (vv), range bounds (l, r) and operator (o). Null when nothing is filled in.
     */
    searchState(eruptModel: EruptModel): { [field: string]: any } | null {
        const filled = (v: any) => v != null && v !== '' && !(Array.isArray(v) && !v.length);
        const state: { [field: string]: any } = {};
        for (const field of eruptModel.eruptFieldModels) {
            const edit = field.eruptFieldJson.edit;
            if (!edit?.search?.value) continue;
            const one: any = {};
            if (filled(edit.$value)) one.v = this.slimReference(edit, edit.$value);
            if (filled(edit.$viewValue) && typeof edit.$viewValue !== 'object') one.vv = edit.$viewValue;
            if (edit.$l_val != null) one.l = edit.$l_val;
            if (edit.$r_val != null) one.r = edit.$r_val;
            const noValue = edit.$operator === QueryExpression.NULL || edit.$operator === QueryExpression.NOT_NULL;
            if (!Object.keys(one).length && !noValue) continue;
            // the operator travels with the value: the reader's own default may differ
            if (edit.$operator) one.o = edit.$operator;
            state[field.fieldName] = one;
        }
        return Object.keys(state).length ? state : null;
    }

    // A picked reference is the whole row; the search only needs its id and label
    private slimReference(edit: Edit, value: any): any {
        const keys = edit.type === EditType.REFERENCE_TABLE ? [edit.referenceTableType.id, edit.referenceTableType.label]
            : edit.type === EditType.REFERENCE_TREE ? ['id', 'label'] : null;
        if (!keys) return value;
        const slim = (v: any) => v && typeof v === 'object' ? Object.fromEntries(keys.map(k => [k, v[k]])) : v;
        return Array.isArray(value) ? value.map(slim) : slim(value);
    }

    /** Fills the search form from {@link searchState}; fields the model does not search are ignored. */
    applySearchState(eruptModel: EruptModel, state: { [field: string]: any }): boolean {
        let applied = false;
        // a date went into the URL as an ISO string, the pickers hold Date objects
        const date = (v: any) => typeof v === 'string' && !isNaN(Date.parse(v)) ? new Date(v) : v;
        for (const field of eruptModel.eruptFieldModels) {
            const edit = field.eruptFieldJson.edit;
            const one = state?.[field.fieldName];
            if (!edit?.search?.value || !one || typeof one !== 'object') continue;
            const revive = (v: any) => edit.type !== EditType.DATE ? v : Array.isArray(v) ? v.map(date) : date(v);
            if (one.v !== undefined) edit.$value = revive(one.v);
            if (one.vv !== undefined) edit.$viewValue = one.vv;
            if (one.l !== undefined) edit.$l_val = revive(one.l);
            if (one.r !== undefined) edit.$r_val = revive(one.r);
            if (one.o && Object.values(QueryExpression).includes(one.o)) edit.$operator = one.o;
            applied = true;
        }
        return applied;
    }

    buildSearchConditions(eruptModel: EruptModel): QueryCondition[] {
        const conditions: QueryCondition[] = [];
        for (const field of eruptModel.eruptFieldModels) {
            const edit = field.eruptFieldJson.edit;
            if (!edit?.search?.value) continue;
            const expression = edit.$operator ?? undefined;
            if (expression === QueryExpression.NULL || expression === QueryExpression.NOT_NULL) {
                conditions.push({key: field.fieldName, value: null, expression});
                continue;
            }
            if (expression === QueryExpression.RANGE && edit.type === EditType.NUMBER) {
                if (edit.$l_val != null || edit.$r_val != null) {
                    conditions.push({key: field.fieldName, value: [edit.$l_val ?? null, edit.$r_val ?? null], expression});
                }
                continue;
            }
            // TIME has no range picker, its range bounds come from two time pickers ($l_val / $r_val)
            if (expression === QueryExpression.RANGE && edit.type === EditType.DATE && edit.dateType?.type === DateEnum.TIME) {
                if (edit.$l_val != null || edit.$r_val != null) {
                    conditions.push({
                        key: field.fieldName,
                        value: [
                            edit.$l_val ? this.datePipe.transform(edit.$l_val, "HH:mm:ss") : null,
                            edit.$r_val ? this.datePipe.transform(edit.$r_val, "HH:mm:ss") : null
                        ],
                        expression
                    });
                }
                continue;
            }
            if (expression === QueryExpression.IN || expression === QueryExpression.NOT_IN) {
                if (edit.$value?.length) {
                    let value: any[] = edit.$value;
                    // reference values are picked as {id, label} objects; normalize keys to the configured id/label fields
                    if (edit.type === EditType.REFERENCE_TABLE) {
                        value = value.map(v => ({
                            [edit.referenceTableType.id]: v[edit.referenceTableType.id],
                            [edit.referenceTableType.label]: v[edit.referenceTableType.label]
                        }));
                    } else if (edit.type === EditType.REFERENCE_TREE) {
                        value = value.map(v => ({
                            [edit.referenceTreeType.id]: v.id,
                            [edit.referenceTreeType.label]: v.label
                        }));
                    }
                    conditions.push({key: field.fieldName, value, expression});
                }
                continue;
            }
            let value: any;
            switch (edit.type) {
                case EditType.INPUT:
                    if (edit.$value) {
                        const inputType = edit.inputType;
                        value = (inputType?.prefixValue ?? '') + edit.$value + (inputType?.suffixValue ?? '');
                    }
                    break;
                case EditType.PASSWORD:
                    value = edit.$value;
                    break;
                case EditType.DATE:
                    if (edit.$value) {
                        if (Array.isArray(edit.$value) && edit.$value[0]) {
                            value = edit.dateType.type === DateEnum.DATE_TIME ? [
                                this.datePipe.transform(edit.$value[0], "yyyy-MM-dd'T'HH:mm:ss.SSS"),
                                this.datePipe.transform(edit.$value[1], "yyyy-MM-dd'T'HH:mm:ss.SSS")
                            ] : [
                                this.datePipe.transform(edit.$value[0], "yyyy-MM-dd'T'00:00:00.000"),
                                this.datePipe.transform(edit.$value[1], "yyyy-MM-dd'T'23:59:59.999")
                            ];
                        } else if (!Array.isArray(edit.$value)) {
                            value = this.dateFormat(edit.$value, edit);
                        }
                    }
                    break;
                case EditType.REFERENCE_TABLE:
                    if (edit.$value) {
                        value = {
                            [edit.referenceTableType.id]: edit.$value[edit.referenceTableType.id],
                            [edit.referenceTableType.label]: edit.$value[edit.referenceTableType.label]
                        };
                    }
                    break;
                case EditType.REFERENCE_TREE:
                    if (edit.$value) {
                        value = {
                            [edit.referenceTreeType.id]: edit.$value.id,
                            [edit.referenceTreeType.label]: edit.$value.label
                        };
                    }
                    break;
                case EditType.TAGS:
                    if (edit.$value?.length) {
                        value = edit.tagsType.joinSeparator === '[]'
                            ? JSON.stringify(edit.$value)
                            : (<string[]>edit.$value).join(edit.tagsType.joinSeparator);
                    }
                    break;
                default:
                    if (edit.$value != null) {
                        value = edit.$value;
                    }
                    break;
            }
            if (value == null) continue;
            if (typeof value === 'string') {
                value = value.trim();
                if (!value) continue;
            }
            conditions.push({key: field.fieldName, value, expression});
        }
        return conditions;
    }

    private getDefaultSearchOperator(edit: Edit): QueryExpression | null {
        // The backend always resolves @Search.operator to a concrete value; the switch below is a fallback.
        if (edit.search?.operator) {
            return edit.search.operator;
        }
        switch (edit.type) {
            case EditType.INPUT:
            case EditType.PASSWORD:
            case EditType.TEXTAREA:
            case EditType.HTML_EDITOR:
            case EditType.CODE_EDITOR:
            case EditType.AUTO_COMPLETE:
                return QueryExpression.EQ;
            case EditType.NUMBER:
            case EditType.REFERENCE_TABLE:
            case EditType.REFERENCE_TREE:
            case EditType.CHOICE:
                return QueryExpression.EQ;
            case EditType.DATE:
                return QueryExpression.RANGE;
            default:
                return null;
        }
    }

    initSearchOperators(eruptModel: EruptModel): void {
        for (const field of eruptModel.eruptFieldModels) {
            const edit = field.eruptFieldJson.edit;
            if (!edit || !edit.search?.value) continue;
            if (!edit.$operator) {
                edit.$operator = this.getDefaultSearchOperator(edit);
            }
        }
    }

    resetSearchOperators(eruptModel: EruptModel): void {
        for (const field of eruptModel.eruptFieldModels) {
            const edit = field.eruptFieldJson.edit;
            if (!edit || !edit.search?.value) continue;
            edit.$operator = this.getDefaultSearchOperator(edit);
        }
    }

    dateFormat(date, edit: Edit): string {
        let format = null;
        switch (edit.dateType.type) {
            case DateEnum.DATE:
                format = "yyyy-MM-dd";
                break;
            case DateEnum.DATE_TIME:
                format = "yyyy-MM-dd'T'HH:mm:ss.SSS";
                break;
            case DateEnum.MONTH:
                format = "yyyy-MM";
                break;
            case DateEnum.WEEK:
                format = WEEK_DATE_PIPE;
                break;
            case DateEnum.YEAR:
                format = "yyyy";
                break;
            case DateEnum.TIME:
                format = "HH:mm:ss";
                break;
        }
        return this.datePipe.transform(date, format);
    }

    //serialize the eruptModel content into the JSON format required by the backend
    eruptValueToObject(eruptBuildModel: EruptBuildModel): object {
        const eruptData: any = {};
        eruptBuildModel.eruptModel.eruptFieldModels.forEach(field => {
            const edit = field.eruptFieldJson.edit;
            if (edit) {
                switch (edit.type) {
                    case EditType.INPUT:
                        if (edit.$value || edit.$value === 0) {
                            const inputType = edit.inputType;
                            if (inputType.prefixValue || inputType.suffixValue) {
                                eruptData[field.fieldName] = (inputType.prefixValue || "") + edit.$value + (inputType.suffixValue || "");
                            } else {
                                eruptData[field.fieldName] = edit.$value;
                            }
                        }
                        break;
                    case EditType.PASSWORD:
                        if (edit.$value) {
                            eruptData[field.fieldName] = edit.$value;
                        }
                        break;
                    case EditType.CHOICE:
                        if (edit.$value || edit.$value === 0) {
                            eruptData[field.fieldName] = edit.$value;
                        }
                        break;
                    case EditType.TAGS:
                        if (edit.$value || edit.$value === 0) {
                            let val = isPluralField(field) ? edit.$value
                                : edit.tagsType.joinSeparator === '[]'
                                    ? JSON.stringify(edit.$value)
                                    : (<string[]>edit.$value).join(edit.tagsType.joinSeparator);
                            if (val) {
                                eruptData[field.fieldName] = val;
                            }
                        }
                        break;
                    case EditType.REFERENCE_TREE:
                        if (edit.$value) {
                            eruptData[field.fieldName] = {
                                [edit.referenceTreeType.id]: edit.$value.id,
                                [edit.referenceTreeType.label]: edit.$value.label
                            };
                        } else {
                            edit.$value = null;
                        }
                        break;
                    case EditType.REFERENCE_TABLE:
                        if (edit.$value) {
                            eruptData[field.fieldName] = {
                                [edit.referenceTableType.id]: edit.$value[edit.referenceTableType.id],
                                [edit.referenceTableType.label]: edit.$value[edit.referenceTableType.label]
                            };
                        } else {
                            edit.$value = null;
                        }
                        break;
                    case EditType.CHECKBOX:
                    case EditType.TRANSFER:
                        if (edit.$value) {
                            let ids = [];
                            (<any[]>edit.$value).forEach(val => {
                                const obj = {};
                                obj["id"] = val;
                                ids.push(obj);
                            });
                            eruptData[field.fieldName] = ids;
                        }
                        break;
                    case EditType.TAB_TREE:
                        if (edit.$value) {
                            if (!eruptBuildModel.tabErupts) {
                                return;
                            }
                            let ids = [];
                            (<any[]>edit.$value).forEach(val => {
                                const obj = {};
                                obj[eruptBuildModel.tabErupts[field.fieldName].eruptModel.eruptJson.primaryKeyCol] = val;
                                ids.push(obj);
                            });
                            eruptData[field.fieldName] = ids;
                        }
                        break;
                    case EditType.TAB_TABLE_REFER:
                        if (edit.$value) {
                            if (!eruptBuildModel.tabErupts) {
                                return;
                            }
                            let ids = [];
                            (<any[]>edit.$value).forEach(val => {
                                const obj = {};
                                let pkc = eruptBuildModel.tabErupts[field.fieldName].eruptModel.eruptJson.primaryKeyCol;
                                obj[pkc] = val[pkc];
                                ids.push(obj);
                            });
                            eruptData[field.fieldName] = ids;
                        }
                        break;
                    case EditType.TAB_TABLE_ADD:
                    case EditType.MULTI_FORM:
                        // rows under edit live in $tempValue, each with a build model of its own;
                        // $value is the row list loaded at init
                        if (edit.$tempValue) {
                            if (!eruptBuildModel.tabErupts) {
                                return;
                            }
                            let pkCol = eruptBuildModel.tabErupts[field.fieldName].eruptModel.eruptJson.primaryKeyCol;
                            eruptData[field.fieldName] = (<SubRow[]>edit.$tempValue).map(row => this.subRowToObject(row, pkCol));
                        } else if (edit.$value) {
                            if (edit.type == EditType.TAB_TABLE_ADD && typeof edit.$value === "object") {
                                if (!eruptBuildModel.tabErupts) {
                                    return;
                                }
                                let pk = eruptBuildModel.tabErupts[field.fieldName].eruptModel.eruptJson.primaryKeyCol;
                                // Strip temp negative ids on copies: rows in $value must keep their ids,
                                // otherwise later row edits match every id-less row and overwrite them all
                                eruptData[field.fieldName] = (<any[]>edit.$value).map(val => val[pk] < 0 ? {...val, [pk]: null} : val);
                            } else {
                                eruptData[field.fieldName] = edit.$value;
                            }
                        }
                        break;
                    case EditType.ATTACHMENT:
                        if (edit.$viewValue) {
                            const $value: string[] = [];
                            (<NzUploadFile[]>edit.$viewValue).forEach(val => {
                                $value.push(val.response.data);
                            });
                            eruptData[field.fieldName] = $value.join(edit.attachmentType.fileSeparator);
                        }
                        break;
                    case EditType.BOOLEAN:
                        eruptData[field.fieldName] = edit.$value;
                        break;
                    case EditType.DATE:
                        if (edit.$value) {
                            if (Array.isArray(edit.$value)) {
                                if (!edit.$value[0]) {
                                    edit.$value = null;
                                    break;
                                }
                                eruptData[field.fieldName] = [
                                    this.dateFormat(edit.$value[0], edit),
                                    this.dateFormat(edit.$value[1], edit)
                                ];
                            } else {
                                eruptData[field.fieldName] = this.dateFormat(edit.$value, edit);
                            }
                        }
                        break;
                    default:
                        if (edit.$value || edit.$value === 0) {
                            eruptData[field.fieldName] = edit.$value;
                        }
                        break;
                }
            }
        });
        // a field drawn with another control than it is declared with (retype) still stores text
        eruptBuildModel.eruptModel.eruptFieldModels.forEach(field => {
            const edit = field.eruptFieldJson.edit, value = eruptData[field.fieldName];
            if (edit?.$baseType && edit.$baseType !== edit.type && isNotNull(value) && typeof value !== "string") {
                eruptData[field.fieldName] = typeof value === "object" ? JSON.stringify(value) : String(value);
            }
        });
        if (eruptBuildModel.combineErupts) {
            for (let key in eruptBuildModel.combineErupts) {
                eruptData[key] = this.eruptValueToObject({
                    eruptModel: eruptBuildModel.combineErupts[key]
                });
            }
        }
        return eruptData;
    }

    /**
     * A record just read (or a form opened on values of its own) has not been through the onchange
     * handlers yet: what they make of the form by its values (a hint, the control of a field that
     * follows another) is asked for once, and nothing of the record is filled in or emptied by it.
     * Whoever holds the form asks (`ask`); a form that changed hands meanwhile is told so by
     * `still`, and is left as it is. Emits once every handler has answered.
     */
    settle(build: EruptBuildModel, ask: (field: string, form: any) => Observable<{ data?: { editExpr?: Record<string, string> } }>,
           still: () => boolean = () => true): Observable<void> {
        const form = this.eruptValueToObject(build);
        const asks = build.eruptModel.eruptFieldModels.filter(model => {
            const edit = model.eruptFieldJson.edit;
            return edit?.onchange && edit.onchange != "OnChange" && isNotNull(form[model.fieldName]) && form[model.fieldName] !== "";
        }).map(model => ask(model.fieldName, form).pipe(catchError(() => of(null))));
        return asks.length ? forkJoin(asks).pipe(map(answers => {
            if (still()) answers.forEach(res => this.applyEditExpr(build.eruptModel, res?.data?.editExpr, form));
        })) : of(undefined);
    }

    /**
     * What an onchange handler makes of the fields' @Edit (editExpr: field -> statements over
     * `edit`). A field given another control loses the value of the old one; `record`, the values
     * the form was read with, is shown in the new control instead (settle).
     */
    applyEditExpr(eruptModel: EruptModel, editExpr: Record<string, string>, record?: any) {
        for (const k of Object.keys(editExpr || {})) {
            const field = eruptModel.eruptFieldModelMap.get(k);
            if (field) {
                const edit = field.eruptFieldJson.edit, type = edit.type;
                new Function("edit", editExpr[k])(edit);
                if (edit.type !== type) this.retype(field, type, record?.[k]);
            }
        }
    }

    // a field of the form is drawn with another control than the model declares (retype)
    retyped(build: EruptBuildModel): boolean {
        return build.eruptModel.eruptFieldModels.some(({eruptFieldJson: {edit}}) => !!edit?.$baseType && edit.$baseType !== edit.type);
    }

    /**
     * The field has just been given another control (an onchange handler changed its edit.type
     * from `from`). The value it held was the old control's: it is emptied, unless `stored` hands
     * the text the record came with, which is then shown in the new control (a switch reads
     * "true", a number its digits, a key/value editor its JSON).
     */
    retype(field: EruptFieldModel, from: EditType, stored?: any) {
        const edit = field.eruptFieldJson.edit;
        edit.$baseType ??= from;
        this.emptyEruptFieldValue(field);
        if (!isNotNull(stored) || stored === "") return;
        let value = stored;
        if (typeof stored === "string") {
            switch (edit.type) {
                case EditType.BOOLEAN:
                    value = stored === "true";
                    break;
                case EditType.NUMBER:
                case EditType.SLIDER:
                case EditType.RATE:
                    value = isNaN(+stored) ? null : +stored;
                    break;
                case EditType.KEY_VALUE:
                    try {
                        value = JSON.parse(stored);
                    } catch {
                        value = null;
                    }
                    break;
            }
        }
        this.objectToEruptFieldValue(field, {[field.fieldName]: value});
    }

    eruptValueToTableValue(eruptBuildModel: EruptBuildModel) {
        const eruptData: any = {};
        eruptBuildModel.eruptModel.eruptFieldModels.forEach(field => {
            const edit = field.eruptFieldJson.edit;
            switch (edit.type) {
                case EditType.REFERENCE_TREE:
                    eruptData[field.fieldName + "_" + edit.referenceTreeType.id] = edit.$value?.id;
                    eruptData[field.fieldName + "_" + edit.referenceTreeType.label] = edit.$value?.label;
                    break;
                case EditType.REFERENCE_TABLE:
                    eruptData[field.fieldName + "_" + edit.referenceTableType.id] = edit.$value?.[edit.referenceTableType.id];
                    eruptData[field.fieldName + "_" + edit.referenceTableType.label] = edit.$value?.[edit.referenceTableType.label];
                    break;
                default:
                    eruptData[field.fieldName] = edit.$value;
            }
        });
        return eruptData;
    }

    eruptObjectToTableValue(eruptBuildModel: EruptBuildModel, obj: object): any {
        const eruptData: any = {};
        eruptBuildModel.eruptModel.eruptFieldModels.forEach(field => {
            if (obj[field.fieldName] != undefined) {
                const edit = field.eruptFieldJson.edit;
                switch (edit.type) {
                    case EditType.REFERENCE_TREE:
                        eruptData[field.fieldName + "_" + edit.referenceTreeType.id] = obj[field.fieldName][edit.referenceTreeType.id];
                        eruptData[field.fieldName + "_" + edit.referenceTreeType.label] = obj[field.fieldName][edit.referenceTreeType.label];
                        obj[field.fieldName] = null;
                        break;
                    case EditType.REFERENCE_TABLE:
                        eruptData[field.fieldName + "_" + edit.referenceTableType.id] = obj[field.fieldName][edit.referenceTableType.id];
                        eruptData[field.fieldName + "_" + edit.referenceTableType.label] = obj[field.fieldName][edit.referenceTableType.label];
                        obj[field.fieldName] = null;
                        break;
                    default:
                        eruptData[field.fieldName] = obj[field.fieldName];
                }
            }
        });
        return eruptData;
    }


    //convert backend data into a frontend-displayable format
    // stored: the record as the server holds it, when that is not the object itself (null: a new record)
    objectToEruptValue(object: any, eruptBuild: EruptBuildModel, stored: any = object) {
        this.emptyEruptValue(eruptBuild);
        for (let field of eruptBuild.eruptModel.eruptFieldModels) {
            this.objectToEruptFieldValue(field, object);
            if (field.eruptFieldJson.edit) {
                field.eruptFieldJson.edit.$stored = stored?.[field.fieldName];
            }
        }
        if (eruptBuild.combineErupts) {
            for (let key in eruptBuild.combineErupts) {
                if (object[key]) {
                    this.objectToEruptValue(object[key], {eruptModel: eruptBuild.combineErupts[key]}, stored?.[key] ?? null);
                }
            }
        }
    }

    // One field's stored value into the shape its editor holds: a tags string becomes an
    // array, a choice becomes a string, a date string becomes a Date. Shared by loading a
    // record and by an onchange handler populating part of the form, so both agree.
    objectToEruptFieldValue(field: EruptFieldModel, object: any) {
        const edit = field.eruptFieldJson.edit;
        if (edit) {
            switch (edit.type) {
                case EditType.INPUT:
                    const inputType = edit.inputType;
                    //handle prefix and suffix data
                    if (inputType.prefix.length > 0 || inputType.suffix.length > 0) {
                        if (isNotNull(object[field.fieldName])) {
                            let str = String(object[field.fieldName]);
                            for (let pre of inputType.prefix) {
                                if (str.startsWith(pre.value)) {
                                    edit.inputType.prefixValue = pre.value;
                                    str = str.substr(pre.value.length);
                                    break;
                                }
                            }
                            for (let suf of inputType.suffix) {
                                if (str.endsWith(suf.value)) {
                                    edit.inputType.suffixValue = suf.value;
                                    str = str.substr(0, str.length - suf.value.length);
                                    break;
                                }
                            }
                            edit.$value = str;
                        }
                    } else {
                        edit.$value = object[field.fieldName];
                    }
                    break;
                case EditType.PASSWORD:
                    edit.$value = object[field.fieldName];
                    break;
                case EditType.DATE:
                    if (object[field.fieldName]) {
                        switch (edit.dateType.type) {
                            case DateEnum.DATE_TIME:
                            case DateEnum.DATE:
                                edit.$value = object[field.fieldName];
                                break;
                            case DateEnum.TIME:
                                edit.$value = parseDate(object[field.fieldName], "HH:mm:ss");
                                break;
                            case DateEnum.WEEK:
                                edit.$value = parseDate(object[field.fieldName], WEEK_DATE_FNS);
                                break;
                            case DateEnum.MONTH:
                                edit.$value = parseDate(object[field.fieldName], "yyyy-MM");
                                break;
                            case DateEnum.YEAR:
                                edit.$value = parseDate(object[field.fieldName], "yyyy");
                                break;
                        }
                    }
                    break;
                case EditType.REFERENCE_TREE:
                    if (object[field.fieldName]) {
                        edit.$value = {
                            id: object[field.fieldName][edit.referenceTreeType.id],
                            label: object[field.fieldName][edit.referenceTreeType.label]
                        };
                    }
                    break;
                case EditType.REFERENCE_TABLE:
                    if (object[field.fieldName]) {
                        edit.$value = {
                            [edit.referenceTableType.id]: object[field.fieldName][edit.referenceTableType.id],
                            [edit.referenceTableType.label]: object[field.fieldName][edit.referenceTableType.label]
                        };
                    }
                    break;
                case EditType.TAB_TREE:
                    if (!object[field.fieldName]) {
                        edit.$value = [];
                    } else {
                        edit.$value = object[field.fieldName];
                    }
                    break;
                case EditType.ATTACHMENT:
                    edit.$viewValue = [];
                    if (object[field.fieldName]) {
                        (<string>object[field.fieldName]).split(edit.attachmentType.fileSeparator)
                            .forEach(str => {
                                (<NzUploadFile[]>edit.$viewValue).push({
                                    uid: str,
                                    name: str,
                                    size: 1,
                                    type: "",
                                    url: DataService.previewAttachment(str),
                                    response: {
                                        data: str
                                    }
                                });
                            });
                        edit.$value = object[field.fieldName];
                    }
                    break;
                case EditType.CHOICE:
                    edit.$value = isNotNull(object[field.fieldName]) ? object[field.fieldName] + '' : null;
                    break;
                case EditType.TAGS:
                    edit.$value = parseTags(object[field.fieldName], edit.tagsType.joinSeparator);
                    break;
                case EditType.CODE_EDITOR:
                case EditType.HTML_EDITOR:
                    edit.$value = object[field.fieldName] || '';
                    break;
                case EditType.TAB_TABLE_REFER:
                    edit.$value = object[field.fieldName] || [];
                    break;
                case EditType.TAB_TABLE_ADD:
                case EditType.MULTI_FORM:
                    // the rows under edit are rebuilt from the new list
                    edit.$value = object[field.fieldName] || [];
                    edit.$tempValue = null;
                    break;
                case EditType.BOOLEAN:
                    // A switch cannot show null: legacy rows saved before the field became
                    // required load as off and are submitted as false
                    edit.$value = isNotNull(object[field.fieldName]) ? object[field.fieldName]
                        : (this.isBoolSwitch(edit) ? false : null);
                    break;
                case EditType.NUMBER:
                    edit.$value = object[field.fieldName];
                    edit.$typing = false;
                    break;
                default:
                    edit.$value = object[field.fieldName];
                    break;
            }
        }
    }


    // What a row under edit submits. A row still equal to what it was loaded as goes out as the
    // stored row itself, so the conversion round trip alone never reads as a change.
    subRowToObject(row: SubRow, pkCol: string): any {
        const obj = this.eruptValueToObject(row.build);
        if (obj[pkCol] == null) {
            obj[pkCol] = row.pk;
        }
        return row.origin && JSON.stringify(obj) === row.base ? row.origin : obj;
    }

    loadEruptDefaultValue(eruptBuildModel: EruptBuildModel) {
        this.emptyEruptValue(eruptBuildModel);
        const obj = {};
        eruptBuildModel.eruptModel.eruptFieldModels.forEach(ef => {
            if (ef.value) {
                obj[ef.fieldName] = ef.value;
            }
        });
        this.objectToEruptValue(obj, {eruptModel: eruptBuildModel.eruptModel});
        for (let key in eruptBuildModel.combineErupts) {
            this.loadEruptDefaultValue({
                eruptModel: eruptBuildModel.combineErupts[key]
            });
        }
    }

    /**
     * Clear every editor. `search` marks the search form: there a boolean is a clearable
     * filter (true / false / no filter), not a switch that has to submit something, so it is
     * left empty instead of being pushed to false.
     */
    emptyEruptValue(eruptBuildModel: EruptBuildModel, search: boolean = false) {
        eruptBuildModel.eruptModel.eruptFieldModels.forEach(ef => {
            // the control another record asked for (retype) is not this one's: back to the declared one
            const edit = ef.eruptFieldJson.edit;
            if (edit?.$baseType) edit.type = edit.$baseType;
            this.emptyEruptFieldValue(ef, search);
        });
        for (let key in eruptBuildModel.combineErupts) {
            this.emptyEruptValue({
                eruptModel: eruptBuildModel.combineErupts[key]
            }, search);
        }
    }

    // one editor cleared, the way its type is empty
    emptyEruptFieldValue(ef: EruptFieldModel, search: boolean = false) {
        {
            if (!ef.eruptFieldJson.edit) {
                return;
            }
            ef.eruptFieldJson.edit.$viewValue = null;
            ef.eruptFieldJson.edit.$tempValue = null;
            ef.eruptFieldJson.edit.$l_val = null;
            ef.eruptFieldJson.edit.$r_val = null;
            ef.eruptFieldJson.edit.$value = null;
            ef.eruptFieldJson.edit.$stored = null;
            switch (ef.eruptFieldJson.edit.type) {
                case EditType.CHOICE:
                    if (ef.componentValue) {
                        ef.componentValue.forEach(v => {
                            v.$viewValue = false;
                        });
                    }
                    break;
                case EditType.INPUT:
                    ef.eruptFieldJson.edit.inputType.prefixValue = null;
                    ef.eruptFieldJson.edit.inputType.suffixValue = null;
                    break;
                case EditType.ATTACHMENT:
                    ef.eruptFieldJson.edit.$viewValue = [];
                    break;
                case EditType.BOOLEAN:
                    // An untouched switch must still submit a value, otherwise notNull rejects the form
                    if (!search && this.isBoolSwitch(ef.eruptFieldJson.edit)) {
                        ef.eruptFieldJson.edit.$value = false;
                    }
                    break;
                case EditType.TAB_TABLE_REFER:
                case EditType.TAB_TABLE_ADD:
                    ef.eruptFieldJson.edit.$value = [];
                    break;
                case EditType.MULTI_FORM:
                    ef.eruptFieldJson.edit.$value = [];
                    ef.eruptFieldJson.edit.$tempValue = null;
                    break;
            }
        }
    }


}
