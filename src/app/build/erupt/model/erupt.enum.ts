import {WindowModel} from "@shared/model/window.model";

export class RestPath {
    public static erupt: string = WindowModel.domain + "erupt-api";
    public static eruptApp: string = RestPath.erupt + "/erupt-app";
    public static domainInfo: string = RestPath.erupt + "/tenant/domain-info";
    public static tpl: string = RestPath.erupt + "/tpl";
    public static build: string = RestPath.erupt + "/build";
    public static data: string = RestPath.erupt + "/data";
    public static component: string = RestPath.erupt + "/comp";
    public static dataModify: string = RestPath.data + "/modify";
    public static comp: string = RestPath.erupt + "/comp";
    public static excel: string = RestPath.erupt + "/excel";
    public static file: string = RestPath.erupt + "/file";
    public static eruptAttachment: string = WindowModel.domain + "erupt-attachment";
    public static bi: string = RestPath.erupt + "/bi";
    public static formView: string = RestPath.erupt + "/data/form-view";
    public static comment: string = RestPath.erupt + "/comment";
    public static feedback: string = RestPath.erupt + "/feedback";
    public static revision: string = RestPath.erupt + "/revision";
    public static share: string = RestPath.erupt + "/share";
    public static tableView: string = RestPath.erupt + "/table-view";
    public static widget: string = RestPath.erupt + "/widget";
}

export enum EditType {
    INPUT = "INPUT",                           //input field
    PASSWORD = "PASSWORD",
    NUMBER = "NUMBER",
    COLOR = "COLOR",
    ICON = "ICON",                             //Font Awesome icon picker
    KEY_VALUE = "KEY_VALUE",                   //key-value pairs stored as a JSON object
    TEXTAREA = "TEXTAREA",                     //large text area
    CHOICE = "CHOICE",                         //single selection
    MULTI_CHOICE = "MULTI_CHOICE",             //multiple selection
    TAGS = "TAGS",                             //tag selection
    DATE = "DATE",                             //date
    COMBINE = "COMBINE",                       //table merge
    REFERENCE_TABLE = "REFERENCE_TABLE",       //reference
    REFERENCE_TREE = "REFERENCE_TREE",         //reference
    BOOLEAN = "BOOLEAN",                       //boolean
    ATTACHMENT = "ATTACHMENT",                 //attachment
    AUTO_COMPLETE = "AUTO_COMPLETE",           //auto complete
    TAB_TREE = "TAB_TREE",
    TAB_TABLE_ADD = "TAB_TABLE_ADD",
    MULTI_FORM = "MULTI_FORM",                 //multi form blocks (one-to-many)
    TAB_TABLE_REFER = "TAB_TABLE_REFER",
    DIVIDE = "DIVIDE",                         //divider
    CALLOUT = "CALLOUT",                       //static descriptive content callout
    BUTTON = "BUTTON",                         //button that passes all form values to backend handler
    HIDDEN = "HIDDEN",                         //hidden field: stored but never rendered in the form
    SLIDER = "SLIDER",                         //numeric slider
    RATE = "RATE",
    CHECKBOX = "CHECKBOX",
    TRANSFER = "TRANSFER",
    EMPTY = "EMPTY",
    TPL = "TPL",
    MARKDOWN = "MARKDOWN",
    HTML_EDITOR = "HTML_EDITOR",
    MAP = "MAP",
    CODE_EDITOR = "CODE_EDITOR",
    SIGNATURE = "SIGNATURE",
    GROUP = "GROUP",
}

export enum Scene {
    ADD = "add",
    EDIT = "edit",
    VIEW = "view"
}

export enum TabEnum {
    TABLE = "TABLE",
    TREE = "TREE",
    LIST_SELECT = "LIST_SELECT",
}

export enum HtmlEditTypeEnum {
    CKEDITOR = "CKEDITOR",
    UEDITOR = "UEDITOR",
}

export enum ViewType {
    TEXT = "TEXT",
    COLOR = "COLOR",
    ICON = "ICON",
    KEY_VALUE = "KEY_VALUE",
    SAFE_TEXT = "SAFE_TEXT",
    LINK = "LINK",
    TAB_VIEW = "TAB_VIEW",
    LINK_DIALOG = "LINK_DIALOG",
    IMAGE = "IMAGE",
    AVATAR = "AVATAR",
    IMAGE_BASE64 = "IMAGE_BASE64",
    SWF = "SWF",
    DOWNLOAD = "DOWNLOAD",
    ATTACHMENT_DIALOG = "ATTACHMENT_DIALOG",
    ATTACHMENT = "ATTACHMENT",
    MOBILE_HTML = "MOBILE_HTML",
    QR_CODE = "QR_CODE",
    MAP = "MAP",
    CODE = "CODE",
    HTML = "HTML",
    DATE = "DATE",
    DATE_TIME = "DATE_TIME",
    BOOLEAN = "BOOLEAN",
    NUMBER = "NUMBER",
    PROGRESS = "PROGRESS",
    MARKDOWN = "MARKDOWN",
    PASSWORD = "PASSWORD",
    HIDDEN = "HIDDEN",
}

export enum DateEnum {
    DATE = "DATE",
    TIME = "TIME",
    DATE_TIME = "DATE_TIME",
    WEEK = "WEEK",
    MONTH = "MONTH",
    QUARTER = "QUARTER",
    YEAR = "YEAR"
}

export enum PickerMode {
    ALL = "ALL",
    FUTURE = "FUTURE",  //only future dates are selectable
    HISTORY = "HISTORY"  //only past dates are selectable
}

export enum AttachmentEnum {
    IMAGE = "IMAGE",
    BASE = "BASE",
}

export enum ChoiceEnum {
    RADIO = "RADIO",
    SELECT = "SELECT",
}

// Mirrors BoolType.Type in erupt-annotation. AUTO exists for the designer, which edits the
// annotation itself; the server resolves it before the schema reaches the form
export enum BoolEnum {
    AUTO = "AUTO",
    RADIO = "RADIO",
    SWITCH = "SWITCH",
}

export enum MultiChoiceEnum {
    SELECT = "SELECT",
    CHECKBOX = "CHECKBOX",
    TRANSFER = "TRANSFER"
}

export enum SelectMode {
    checkbox = "checkbox",
    radio = "radio"
}

export enum OperationMode {
    SINGLE = "SINGLE", MULTI = "MULTI", BUTTON = "BUTTON", MULTI_ONLY = "MULTI_ONLY"
}

export enum OperationType {
    ERUPT = "ERUPT", TPL = "TPL",
}

export enum OperationIfExprBehavior {
    HIDE = "HIDE", DISABLE = "DISABLE",
}


export enum FormSize {
    DEFAULT = "DEFAULT",
    FULL_LINE = "FULL_LINE"
}

export enum PagingType {
    //backend pagination
    BACKEND = "BACKEND",
    //frontend pagination
    FRONT = "FRONT",
    //no pagination
    NONE = "NONE"
}

export enum SortType {
    ASC = "ASC",
    DESC = "DESC",
}

export enum TableSize {
    SMALL = "small",
    MIDDLE = "middle",
    DEFAULT = "default",
}// class-level annotations the server lists under eruptModel.tags (meta-annotated @EruptTag), by simple name
export enum EruptTagEnum {
    FLOW = "EruptFlow",
    EXTENSIBLE = "EruptExtensible",
    // built in the designer (erupt-designer)
    DESIGNED = "EruptDesigned"
}


