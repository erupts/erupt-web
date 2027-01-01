import {
    AttachmentEnum,
    BoolEnum,
    ChoiceEnum,
    DateEnum,
    EditType,
    HtmlEditTypeEnum,
    MultiChoiceEnum,
    PickerMode,
    TabEnum,
    ViewType
} from "./erupt.enum";
import {QueryExpression} from "./erupt.vo";
import {KeyValueDiffer} from "@angular/core";
import {Subject} from "rxjs";


export interface EruptFieldModel {
    fieldName: string;
    fieldReturnName: string;
    eruptFieldJson: EruptField;
    choiceMap?: Map<String, VL>;
    choiceLabelMap?: Map<String, VL>;
    componentValue?: any;
    value?: any;
}


//field detail
export interface EruptField {
    views?: View[];
    edit?: Edit;
}

export interface Tpl {
    path: string;
    enable: boolean;
    width: string;
    height: string;
    openWay: OpenWay;
    embedType: PageEmbedType
    drawerPlacement: DrawerPlacement;
}

export enum PageEmbedType {
    IFRAME = "IFRAME",
    MICRO_FRONTEND = "MICRO_FRONTEND"
}

export enum OpenWay {
    MODAL = "MODAL",
    DRAWER = "DRAWER",
    ROUTER = "ROUTER"
}

export enum DrawerPlacement {
    LEFT = "LEFT",
    RIGHT = "RIGHT",
    TOP = "TOP",
    BOTTOM = "BOTTOM"
}

export enum FormCtrl {
    HIDE = "HIDE",
    SHOW = "SHOW",
    NOTNULL = "NOTNULL",
    READONLY = "READONLY",
}

export enum Statistic {
    NONE = "NONE",
    COUNT = "COUNT",
    DISTINCT_COUNT = "DISTINCT_COUNT",
    SUM = "SUM",
    AVG = "AVG",
    MAX = "MAX",
    MIN = "MIN"
}

export interface View {
    className: string;
    column: string;
    title: string;
    width: string;
    desc: string;
    show: boolean;
    type: ViewType;
    template: string;
    sortable: boolean;
    // adjacent columns sharing a group render under one merged header cell
    group: string;
    // aggregate shown in the table footer and in group headers
    statistic: Statistic;
    tpl: Tpl;
    //extra
    eruptFieldModel?: EruptFieldModel;
}

export interface Edit {
    title: string;
    notNull: boolean;
    desc: string;
    type: EditType;
    show: boolean;
    // whether the inline AI writing assistant is offered on this field; absent means yes
    ai?: boolean;
    dynamic: { dependField: string, condition: string, noMatch: FormCtrl, match: FormCtrl };
    onchange: string;
    readOnly: Readonly;
    // the forms the user's field permissions leave the field out of
    hideIn?: { add: boolean, edit: boolean };
    // the forms the user's field permissions require the field in; model: its own notNull, kept while a form overrides it
    requireIn?: { add: boolean, edit: boolean, model?: boolean };
    // whether this field may be edited directly in the table, when the model allows it
    cellEdit?: boolean;
    // columns of the form the field spans (1 to 3; absent from an older node: 1)
    colSpan?: number;
    placeHolder: string;
    search: Search;
    tabType?: TabType;
    inputType?: InputType;
    textareaType?: TextareaType;
    numberType?: NumberType;
    referenceTreeType?: ReferenceTreeType;
    referenceTableType?: ReferenceTableType;
    attachmentType?: AttachmentType;
    autoCompleteType?: AutoCompleteType;
    htmlEditorType?: HtmlEditorType;
    rateType?: RateType;
    boolType?: BoolType;
    choiceType?: ChoiceType;
    multiChoiceType?: MultiChoiceType;
    tagsType?: TagsType;
    dateType?: DateType;
    sliderType?: SliderType;
    codeEditType?: CodeEditType;
    mapType?: MapType;
    colorType?: ColorType;
    keyValueType?: KeyValueType;
    groupType?: GroupType;
    calloutType?: CalloutType;
    buttonType?: ButtonType;
    $tabTreeViewData?: any;

    $valueDiff?: KeyValueDiffer<any, any>;
    $valueSubject?: Subject<any>
    $value?: any;
    // the type the field is declared with, kept once an onchange handler gave it another control:
    // what the field stores is still what that type stores (see DataHandlerService.retype)
    $baseType?: EditType;
    // a server refusal about this field, shown under it while the value is still the refused one
    $error?: string;
    $errorValue?: any;
    // NUMBER: what the record holds, and whether the user is still typing (no remark on a half-typed number)
    $stored?: any;
    $typing?: boolean;

    $viewValue?: any;
    $tempValue?: any;
    $beforeValue?: any;
    $l_val?: any;
    $r_val?: any;
    $operator?: QueryExpression;
}

interface Readonly {
    add: boolean;
    edit: boolean;
    // whether the API still accepts a value for this field while it is read-only in the form
    allowChange?: boolean;
}

interface HtmlEditorType {
    value: HtmlEditTypeEnum;
}

interface RateType {
    character: string;
    allowHalf: string;
    count: number;
}

interface Search {
    value: boolean;
    notNull: boolean;
    operator?: QueryExpression;
    // Lock the operator: the operator selector is hidden so users cannot change it
    lockOperator?: boolean;
    // Fill the add form with this field's equals condition from the search bar
    fillAdd?: boolean;
}

interface CodeEditType {
    language: string;
    height: number;
    hintHandler?: string[];
}

interface TextareaType {
    length: number;
    minRows: number;
    maxRows: number;
    mentionPrefix: string[];
    mentionFetchHandler: string[];
}

//Edit Type
interface InputType {
    length: number;
    type: string;
    fullSpan: boolean;
    prefix: VL[];
    suffix: VL[];
    prefixValue?: string;
    suffixValue?: string;
}

export interface NumberType {
    min: number;
    max: number;
    precision: number;
    step: number;
    prefix: string;
    suffix: string;
    thousandsSeparator: boolean;
}

interface AutoCompleteType {
    items: any[];
    triggerLength: number;
}

export interface ReferenceTreeType {
    id: string;
    label: string;
    pid: string;
    dependField: string;
    expandLevel: number;
    leafOnly: boolean;
}

export interface ReferenceTableType {
    id: string;
    label: string;
    dependField: string;
}

interface BoolType {
    trueText: string;
    falseText: string;
    type: BoolEnum;
}

interface ChoiceType {
    type: ChoiceEnum;
    dependField: string;
    items: VL[],
    trigger: string;
    fetchHandler: string[];

    onVLChange(value, oldValue): void;
}

interface MultiChoiceType {
    type: MultiChoiceEnum;
    dependField: string;
}

interface TagsType {
    allowExtension: boolean;
    joinSeparator: string;
    maxTagCount: number;
    fetchHandler: string[];
}


export interface TabType {
    type: TabEnum;
}


interface SliderType {
    min: number;
    max: number;
    step: number;
    markPoints: number[];
    dots: boolean;
    marks?: any;
}

interface DateType {
    type: DateEnum;
    pickerMode: PickerMode;
    min: string;
    max: string;
}

interface AttachmentType {
    size: number;
    fileTypes: string[];
    path: String;
    maxLimit: number;
    type: AttachmentEnum;
    fileSeparator: string;
    baseUrl: { value: string };
}

export interface MapType {
    draw: boolean;
    drawMaxLayer: number;
}

export interface ColorType {
    alpha: boolean;
    presets: string[];
    showText: boolean;
}

export interface KeyValueType {
    keyPlaceholder: string;
    valuePlaceholder: string;
    max: number;
    keys: string[];
}

interface GroupType {
    fields: string[];
    collapsed: boolean;
}

export interface CalloutType {
    value: string;
    style: "CARD" | "INFO" | "SUCCESS" | "WARNING" | "ERROR";
}

export interface ButtonType {
    style: "default" | "primary" | "dashed" | "link" | "text";
    danger: boolean;
    icon: string;
    confirm: string;
    fullSpan: boolean;
}

export interface VL {
    value: string;
    label: string;
    color?: string;
    desc?: string;
    disable?: boolean;
    extra?: any;
}
