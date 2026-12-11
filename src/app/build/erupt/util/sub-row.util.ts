import {EruptBuildModel} from "../model/erupt-build.model";
import {EruptModel} from "../model/erupt.model";
import {EruptFieldModel, VL} from "../model/erupt-field.model";
import {ChoiceEnum, EditType, MultiChoiceEnum} from "../model/erupt.enum";
import {IconDefinition} from "@ant-design/icons-angular";
import {
    AlignLeftOutline,
    ApartmentOutline,
    BgColorsOutline,
    BlockOutline,
    BuildOutline,
    CalendarOutline,
    CheckSquareOutline,
    ClusterOutline,
    CodeOutline,
    DownSquareOutline,
    EnvironmentOutline,
    FileMarkdownOutline,
    FileTextOutline,
    FontSizeOutline,
    GroupOutline,
    KeyOutline,
    LinkOutline,
    LockOutline,
    NumberOutline,
    PaperClipOutline,
    PoweroffOutline,
    ProfileOutline,
    SearchOutline,
    SignatureOutline,
    SlidersOutline,
    SmileOutline,
    StarOutline,
    SwapOutline,
    TableOutline,
    TagsOutline,
    UnorderedListOutline
} from "@ant-design/icons-angular/icons";

/**
 * One editable row of a one-to-many field (MULTI_FORM block, TAB_TABLE_ADD grid row). Every row
 * owns a build model, so its editors, linkage rules and reference pickers never share state with
 * another row.
 */
export interface SubRow {
    build: EruptBuildModel;
    pk: any;
    // the stored row this one was built from, and what the row serialized to right after loading:
    // an untouched row is submitted as the stored row itself, so loading alone never makes a form dirty
    origin?: any;
    base?: string;
}

// Edit types the grid edits in a cell: single-line controls that fit a column
export const GRID_CELL_TYPES: EditType[] = [
    EditType.INPUT, EditType.NUMBER, EditType.CHOICE, EditType.BOOLEAN, EditType.DATE,
    EditType.REFERENCE_TABLE, EditType.REFERENCE_TREE, EditType.AUTO_COMPLETE,
    EditType.MULTI_CHOICE, EditType.TAGS, EditType.PASSWORD, EditType.COLOR, EditType.ICON,
    EditType.RATE, EditType.SLIDER,
    // a cell shows a textarea as one line of text; the row's dialog keeps the full editor
    EditType.TEXTAREA
];

// Edit types the grid shows in a column without editing them there: the value is worth seeing next
// to the rest of the row, the control is too large for a cell, so the row's dialog edits it
export const GRID_VIEW_TYPES: EditType[] = [EditType.ATTACHMENT];

// Layout-only types: nothing to edit, so the grid leaves them out
const GRID_LAYOUT_TYPES: EditType[] = [
    EditType.DIVIDE, EditType.GROUP, EditType.CALLOUT, EditType.EMPTY, EditType.HIDDEN
];

// Types the field renderer of the edit form does not draw on its own (they need the form around
// them): a sub model holding one keeps the modal form
const GRID_UNSUPPORTED_TYPES: EditType[] = [
    EditType.TAB_TABLE_ADD, EditType.TAB_TABLE_REFER, EditType.TAB_TREE, EditType.COMBINE, EditType.TPL
];

export interface GridFields {
    // the columns, in field order: edited in the cell, or only shown there (GRID_VIEW_TYPES)
    cells: EruptFieldModel[];
    // too large for a cell: edited in the row's dialog, which shows the whole form
    rest: EruptFieldModel[];
    // every field with a column, in field order: the cells, and the rest the form shows, drawn as
    // a mark that opens the row's dialog (none: the cells only)
    columns?: EruptFieldModel[];
}

/**
 * Splits the fields of a model into the ones a grid row edits in place and the ones left to the
 * row's dialog. A field only a whole form can draw makes the model unfit for a grid whose dialog
 * is drawn from the same fields (null); with `strict` off it is left to the dialog like the rest,
 * for a grid whose rows open the full edit form.
 */
export function gridFields(model: EruptModel, strict: boolean = true): GridFields | null {
    const fields: GridFields = {cells: [], rest: [], columns: []};
    for (const field of model.eruptFieldModels) {
        const edit = field.eruptFieldJson.edit;
        if (!edit || !edit.title || GRID_LAYOUT_TYPES.includes(edit.type)) {
            continue;
        }
        if (GRID_UNSUPPORTED_TYPES.includes(edit.type)) {
            if (strict) {
                return null;
            }
            fields.rest.push(field);
            if (edit.show || edit.dynamic) {
                fields.columns.push(field);
            }
            continue;
        }
        // a field hidden for good takes no column; one a dynamic rule may show keeps its place
        if (!edit.show && !edit.dynamic) {
            continue;
        }
        (GRID_CELL_TYPES.includes(edit.type) || GRID_VIEW_TYPES.includes(edit.type) ? fields.cells : fields.rest).push(field);
        // a button holds no value to show
        if (edit.type !== EditType.BUTTON) {
            fields.columns.push(field);
        }
    }
    return fields;
}

// How much a field of a row holds, for a field no cell edits: the rows of a sub table, 1 for any
// other value, 0 for none
export function filledCount(build: EruptBuildModel, field: EruptFieldModel): number {
    const edit = build.eruptModel.eruptFieldModelMap.get(field.fieldName).eruptFieldJson.edit;
    const value = edit.type === EditType.ATTACHMENT ? edit.$viewValue
        : edit.type === EditType.MULTI_FORM || edit.type === EditType.TAB_TABLE_ADD ? (edit.$tempValue || edit.$value)
            : edit.$value;
    return Array.isArray(value) ? value.length : value != null && value !== "" ? 1 : 0;
}

// Snapshot of a build model to clone rows from. Runtime state ($value, $valueSubject, ...) is
// dropped: a row starts empty, and the subjects an edit form hangs on a field cannot be serialized.
export function buildTemplate(build: EruptBuildModel): string {
    return JSON.stringify(build, (key, value) => key.startsWith("$") ? undefined : value);
}

export function cloneBuild(template: string): EruptBuildModel {
    const build: EruptBuildModel = JSON.parse(template);
    rebuild(build);
    fitCells(build.eruptModel);
    return build;
}

// A row of a grid is a line of cells, not a form: a choice is picked from a list, which keeps
// to the line, instead of spread out as a row of buttons or boxes that would wrap it
function fitCells(eruptModel: EruptModel) {
    for (const field of eruptModel.eruptFieldModels) {
        const edit = field.eruptFieldJson.edit;
        if (edit.type === EditType.CHOICE && edit.choiceType) {
            edit.choiceType.type = ChoiceEnum.SELECT;
        } else if (edit.type === EditType.MULTI_CHOICE && edit.multiChoiceType) {
            edit.multiChoiceType.type = MultiChoiceEnum.SELECT;
        }
    }
}

// restore the Map instances lost in the JSON round trip
function rebuild(build: EruptBuildModel) {
    rebuildModel(build.eruptModel);
    for (const key in build.tabErupts || {}) {
        rebuild(build.tabErupts[key]);
    }
    for (const key in build.combineErupts || {}) {
        rebuildModel(build.combineErupts[key]);
    }
    for (const key in build.referenceErupts || {}) {
        rebuildModel(build.referenceErupts[key]);
    }
}

function rebuildModel(eruptModel: EruptModel) {
    eruptModel.eruptFieldModelMap = new Map();
    for (const field of eruptModel.eruptFieldModels) {
        eruptModel.eruptFieldModelMap.set(field.fieldName, field);
        if (field.componentValue) {
            offer(field, field.componentValue);
        }
    }
}

// before the name a choice depends on: a field of the form the row sits in, not of the row (ChoiceType.PARENT)
export const PARENT_FIELD = "$parent.";

// The options a row's field takes, handed to it by the grid for a field that follows the form the
// rows sit in. `clean` drops a value the options no longer offer (the form's field was changed).
export function offer(field: EruptFieldModel, options: VL[], clean: boolean = false) {
    field.componentValue = options;
    field.choiceMap = new Map();
    field.choiceLabelMap = new Map();
    for (const vl of options) {
        field.choiceMap.set(vl.value, vl);
        field.choiceLabelMap.set(vl.label, vl);
    }
    const edit = field.eruptFieldJson.edit;
    if (clean && edit.$value != null && !options.some(vl => vl.value == edit.$value)) {
        edit.$value = null;
    }
}

// a copied row must become a brand-new entity, including its one-to-many children
export function stripPk(data: any, build: EruptBuildModel) {
    if (!data) {
        return;
    }
    delete data[build.eruptModel.eruptJson.primaryKeyCol];
    for (const key in build.tabErupts || {}) {
        const field = build.eruptModel.eruptFieldModelMap.get(key);
        // TAB_TABLE_REFER rows only reference existing entities, their pk must survive
        if (field && field.eruptFieldJson.edit.type == EditType.TAB_TABLE_REFER) {
            continue;
        }
        if (Array.isArray(data[key])) {
            for (const row of data[key]) {
                stripPk(row, build.tabErupts[key]);
            }
        }
    }
    // a COMBINE (one-to-one) record is owned by this one: a copy gets a new one too
    for (const key in build.combineErupts || {}) {
        if (data[key]) {
            delete data[key][build.combineErupts[key].eruptJson.primaryKeyCol];
        }
    }
}

// What names a record in a dialog title: its first filled single-line text field, else "#index"
export function rowLabel(build: EruptBuildModel, index?: number): string {
    for (const field of build.eruptModel.eruptFieldModels) {
        const edit = field.eruptFieldJson.edit;
        if (edit && edit.title && edit.show !== false && [EditType.INPUT, EditType.AUTO_COMPLETE, EditType.NUMBER].includes(edit.type)
            && edit.$value != null && edit.$value !== "") {
            return String(edit.$value);
        }
    }
    return index == null ? "" : "#" + (index + 1);
}

// the records a nested dialog sits in, outermost first, e.g. "Order O-1 › Line L1"
export function trailTitle(trail: string[]): string {
    return trail.filter(t => !!t).join(" › ");
}

// the mark of a field by its edit type (an ant icon), alike in a grid head, a sheet cell and a list column
export const TYPE_ICONS: Partial<Record<EditType, IconDefinition>> = {
    [EditType.INPUT]: FontSizeOutline,
    [EditType.TEXTAREA]: AlignLeftOutline,
    [EditType.PASSWORD]: LockOutline,
    [EditType.NUMBER]: NumberOutline,
    [EditType.SLIDER]: SlidersOutline,
    [EditType.RATE]: StarOutline,
    [EditType.CHOICE]: DownSquareOutline,
    [EditType.MULTI_CHOICE]: UnorderedListOutline,
    [EditType.TAGS]: TagsOutline,
    [EditType.BOOLEAN]: PoweroffOutline,
    [EditType.DATE]: CalendarOutline,
    [EditType.REFERENCE_TABLE]: LinkOutline,
    [EditType.REFERENCE_TREE]: ApartmentOutline,
    [EditType.AUTO_COMPLETE]: SearchOutline,
    [EditType.ATTACHMENT]: PaperClipOutline,
    [EditType.COLOR]: BgColorsOutline,
    [EditType.ICON]: SmileOutline,
    // shown as a mark that opens the row's dialog
    [EditType.TAB_TABLE_ADD]: TableOutline,
    [EditType.TAB_TABLE_REFER]: ProfileOutline,
    [EditType.TAB_TREE]: ClusterOutline,
    [EditType.MULTI_FORM]: BlockOutline,
    [EditType.COMBINE]: GroupOutline,
    [EditType.CHECKBOX]: CheckSquareOutline,
    [EditType.TRANSFER]: SwapOutline,
    [EditType.KEY_VALUE]: KeyOutline,
    [EditType.MARKDOWN]: FileMarkdownOutline,
    [EditType.HTML_EDITOR]: FileTextOutline,
    [EditType.CODE_EDITOR]: CodeOutline,
    [EditType.MAP]: EnvironmentOutline,
    [EditType.SIGNATURE]: SignatureOutline,
    [EditType.TPL]: BuildOutline
};

// the name nz-icon knows a type's mark by (the grid registers TYPE_ICONS)
export function typeIconName(type: EditType): string {
    return (TYPE_ICONS[type] ?? FontSizeOutline).name;
}

// the mark as markup, for a cell drawn from a string (a list column), sized and coloured as nz-icon draws it
export function typeIconHtml(type: EditType, fallback: IconDefinition = FontSizeOutline): string {
    const svg = (TYPE_ICONS[type] ?? fallback).icon.replace("<svg ", '<svg width="1em" height="1em" fill="currentColor" aria-hidden="true" ');
    return `<span class="anticon">${svg}</span>`;
}
