import {EruptFieldModel} from "../../model/erupt-field.model";
import {DateEnum, EditType} from "../../model/erupt.enum";
import {
    CalendarMode,
    CardLayout,
    CoverEffect,
    EruptModel,
    FieldVisibility,
    TimelineMode,
    Vis,
    VisType
} from "../../model/erupt.model";

// A layout a user draws over a table instead of the model declaring it with @Vis: the type and the
// settings of its view, as the @Vis JSON holds them ({type: "BOARD", boardView: {groupField: "status"}}).
// The server (VisLayout) checks the same settings and the fields they name; this is its mirror.
export interface VisLayout {
    type: VisType;

    [view: string]: any;
}

// what a field setting accepts
enum Accept {
    GROUP, DATE, NUMBER, BOOLEAN, COLOR, IMAGE, LOCATION
}

export enum SettingKind {
    FIELD = "FIELD", SWITCH = "SWITCH", COUNT = "COUNT", OPTION = "OPTION"
}

export interface LayoutSetting {
    key: string;
    kind: SettingKind;
    // the default the view annotation holds
    value: any;
    // a field the view cannot do without
    required?: boolean;
    // a field the view writes back (a board's column, a calendar's date): one the form lets the user change
    written?: boolean;
    accept?: Accept;
    options?: string[];
}

export interface LayoutType {
    type: VisType;
    // the member of @Vis holding its settings
    view?: string;
    settings: LayoutSetting[];
}

const field = (key: string, accept: Accept, extra: Partial<LayoutSetting> = {}): LayoutSetting =>
    ({key, kind: SettingKind.FIELD, value: "", accept, ...extra});
const toggle = (key: string, value: boolean): LayoutSetting => ({key, kind: SettingKind.SWITCH, value});
const option = (key: string, options: Record<string, string>): LayoutSetting =>
    ({key, kind: SettingKind.OPTION, value: Object.values(options)[0], options: Object.values(options)});

export const LAYOUT_TYPES: LayoutType[] = [
    {type: VisType.TABLE, view: "tableView", settings: [field("groupField", Accept.GROUP), toggle("collapsed", false)]},
    {
        type: VisType.CARD, view: "cardView", settings: [
            field("coverField", Accept.IMAGE),
            {...option("coverEffect", CoverEffect), value: CoverEffect.CLIP},
            option("layout", CardLayout)
        ]
    },
    {
        type: VisType.BOARD, view: "boardView", settings: [
            field("groupField", Accept.GROUP, {required: true, written: true}),
            field("swimlaneField", Accept.GROUP, {written: true}),
            field("sumField", Accept.NUMBER),
            {key: "wipLimit", kind: SettingKind.COUNT, value: 0}
        ]
    },
    {
        type: VisType.CALENDAR, view: "calendarView", settings: [
            field("dateField", Accept.DATE, {required: true, written: true}),
            field("endDateField", Accept.DATE, {written: true}),
            field("colorField", Accept.COLOR),
            option("mode", CalendarMode)
        ]
    },
    {
        type: VisType.GANTT, view: "ganttView", settings: [
            field("startDateField", Accept.DATE, {required: true, written: true}),
            field("endDateField", Accept.DATE, {required: true, written: true}),
            field("groupField", Accept.GROUP),
            field("progressField", Accept.NUMBER),
            field("colorField", Accept.COLOR),
            field("milestoneField", Accept.BOOLEAN)
        ]
    },
    {
        type: VisType.TIMELINE, view: "timelineView", settings: [
            field("dateField", Accept.DATE, {required: true}),
            field("colorField", Accept.COLOR),
            toggle("descending", true),
            option("mode", TimelineMode)
        ]
    },
    {
        type: VisType.MAP, view: "mapView", settings: [
            field("locationField", Accept.LOCATION),
            field("lngField", Accept.NUMBER),
            field("latField", Accept.NUMBER),
            field("colorField", Accept.COLOR),
            toggle("cluster", true)
        ]
    },
    {type: VisType.SHEET, settings: []}
];

export function layoutType(type: VisType): LayoutType | undefined {
    return LAYOUT_TYPES.find(it => it.type === type);
}

// the server reads a field shown in the table or searched by
function readable(model: EruptFieldModel): boolean {
    const json = model.eruptFieldJson;
    return !!json.views?.length || !!json.edit?.search?.value;
}

function writable(model: EruptFieldModel): boolean {
    const edit = model.eruptFieldJson.edit;
    return !!edit?.title && !edit.readOnly?.edit;
}

// edits typed in as text, which hold a number or a string by the field's Java type
const TEXT_TYPES = [EditType.INPUT, EditType.TEXTAREA, EditType.AUTO_COMPLETE, EditType.TAGS, EditType.CODE_EDITOR,
    EditType.MARKDOWN, EditType.HTML_EDITOR, EditType.COLOR, EditType.ICON];

const NUMBER_TYPES = ["int", "Integer", "long", "Long", "short", "Short", "byte", "Byte", "float", "Float",
    "double", "Double", "BigDecimal", "BigInteger"];

function accepts(model: EruptFieldModel, accept: Accept): boolean {
    const type = model.eruptFieldJson.edit?.type;
    switch (accept) {
        case Accept.GROUP:
            return [EditType.CHOICE, EditType.BOOLEAN, EditType.REFERENCE_TABLE, EditType.REFERENCE_TREE].includes(type);
        case Accept.DATE:
            return type === EditType.DATE && [DateEnum.DATE, DateEnum.DATE_TIME].includes(model.eruptFieldJson.edit.dateType?.type);
        case Accept.NUMBER:
            return [EditType.NUMBER, EditType.SLIDER, EditType.RATE].includes(type) || (TEXT_TYPES.includes(type) && NUMBER_TYPES.includes(model.fieldReturnName));
        case Accept.BOOLEAN:
            return type === EditType.BOOLEAN;
        case Accept.COLOR:
            return type === EditType.COLOR || (TEXT_TYPES.includes(type) && model.fieldReturnName === "String");
        case Accept.IMAGE:
            return type === EditType.ATTACHMENT;
        case Accept.LOCATION:
            return type === EditType.MAP;
    }
}

// the fields a setting may name
export function settingFields(eruptModel: EruptModel, setting: LayoutSetting): { name: string, title: string }[] {
    return eruptModel.eruptFieldModels
        .filter(model => readable(model) && accepts(model, setting.accept) && (!setting.written || writable(model)))
        .map(model => ({
            name: model.fieldName,
            title: model.eruptFieldJson.views?.[0]?.title || model.eruptFieldJson.edit?.title || model.fieldName
        }));
}

// a layout with every setting the view cannot do without
export function layoutComplete(layout: VisLayout | null): boolean {
    if (!layout) return true;
    const type = layoutType(layout.type);
    return !!type && type.settings.every(s => !s.required || !!layout[type.view]?.[s.key]);
}

// a fresh layout of a type, its settings at their defaults
export function newLayout(type: VisType): VisLayout {
    const def = layoutType(type);
    const layout: VisLayout = {type};
    if (def?.view) layout[def.view] = Object.fromEntries(def.settings.map(s => [s.key, s.value]));
    return layout;
}

// the view the page renders for a layout: settings it leaves out keep their defaults
export function layoutVis(layout: VisLayout, code: string, title: string, eruptModel: EruptModel): Vis {
    const def = layoutType(layout.type);
    const vis: any = {code, title, desc: "", fields: [], fieldVisibility: FieldVisibility.EXCLUDE, type: layout.type};
    // a gantt's grid stands beside the chart: the model's first column names the row, the bars carry the dates
    if (layout.type === VisType.GANTT) {
        const first = eruptModel.eruptFieldModels.find(model => model.eruptFieldJson.views?.length);
        if (first) {
            vis.fieldVisibility = FieldVisibility.INCLUDE;
            vis.fields = [first.eruptFieldJson.views[0].column];
        }
    }
    if (def?.view) {
        vis[def.view] = {...Object.fromEntries(def.settings.map(s => [s.key, s.value])), ...(layout[def.view] || {})};
    }
    return vis as Vis;
}
