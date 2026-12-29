import {
    AttachmentEnum,
    BoolEnum,
    ChoiceEnum,
    DateEnum,
    EditType,
    FormSize,
    PagingType,
    PickerMode
} from "../../erupt/model/erupt.enum";
import {I18NService} from "@core";

/**
 * Designer data structure: mirrors the backend @Erupt / @EruptField / @Edit / @View
 * annotation structure (original member names). The backend disguises it as runtime
 * annotation instances via JsonAnnotationProxy.
 */
export interface DesignerForm {
    pkg: string;
    className: string;
    tableName: string;
    erupt: DesignerErupt;
    fields: DesignerField[];
}

export interface DesignerErupt {
    name: string;
    desc?: string;
    orderBy?: string;
    power?: DesignerPower;
    layout?: DesignerLayout;
    vis?: DesignerVis[];    // multi-view config, mirrors @Erupt.vis() / @Vis
}

// multi-view type; values match backend Vis.Type enum constant names
export enum VisType {
    TABLE = "TABLE",
    CARD = "CARD",
    BOARD = "BOARD",
    GANTT = "GANTT",
    CALENDAR = "CALENDAR",
    TPL = "TPL"
}

// field visibility; values match backend Vis.FieldVisibility enum
export enum FieldVisibility {
    INCLUDE = "INCLUDE",
    EXCLUDE = "EXCLUDE"
}

// card cover effect; values match backend CardView.CoverEffect enum
export enum CoverEffect {
    FIT = "FIT",
    CLIP = "CLIP"
}

// card layout; values match backend CardView.Layout enum
export enum CardLayout {
    GRID = "GRID",
    MASONRY = "MASONRY"
}

// mirrors @Vis: frontend-only key field is stripped before sending
export interface DesignerVis {
    key?: string;           // frontend-only unique identifier
    code?: string;
    title: string;
    desc?: string;
    type?: VisType;
    fieldVisibility?: FieldVisibility;
    fields?: string[];
    boardView?: { groupField?: string };
    cardView?: { coverField?: string; coverEffect?: CoverEffect; layout?: CardLayout };
    ganttView?: {
        startDateField?: string;
        endDateField?: string;
        groupField?: string;
        pidField?: string;
        progressField?: string;
        colorField?: string
    };
    calendarView?: { dateField?: string; endDateField?: string; colorField?: string };
}

export interface DesignerLayout {
    formSize?: FormSize;
    formSteps?: boolean;
    pagingType?: PagingType;
    pageSize?: number;
    tableLeftFixed?: number;
    tableRightFixed?: number;
}

export interface DesignerPower {
    add?: boolean;
    edit?: boolean;
    delete?: boolean;
    query?: boolean;
    viewDetails?: boolean;
    export?: boolean;
    importable?: boolean;
    print?: boolean;
    cellEdit?: boolean;
    batchEdit?: boolean;
    sheetEdit?: boolean;
}

export interface DesignerField {
    key: string;            // frontend-only unique identifier
    id?: string;            // stable field identity assigned by the backend on publish; renaming
                            // a field keeps it, which is how the storage layer knows to move the
                            // existing column instead of adding an empty one. Never reuse it.
    fieldName: string;
    linkErupt?: string;     // linked @Erupt class name for reference-type fields
    disabled?: boolean;     // extend mode: switched off, so it leaves the model while its column and data stay
    column?: string;        // extend mode: the existing column a new field takes instead of a new one
    view?: DesignerView;
    edit: DesignerEdit;
}

export interface DesignerView {
    title: string;
    desc?: string;
    width?: string;
    column?: string;
    show?: boolean;
    sortable?: boolean;
    group?: string;
}

export interface DesignerEdit {
    title: string;
    desc?: string;
    notNull?: boolean;
    show?: boolean;
    placeHolder?: string;
    // columns of the form the field spans, 1 to 3 (absent: 1)
    colSpan?: number;
    type: EditType;
    search?: { value?: boolean; };
    readonly?: { add?: boolean; edit?: boolean };
    inputType?: { length?: number; fullSpan?: boolean; regex?: string };
    textareaType?: { length?: number; minRows?: number; maxRows?: number };
    numberType?: { min?: number; max?: number };
    sliderType?: { min?: number; max?: number; step?: number; dots?: boolean };
    rateType?: { count?: number; allowHalf?: boolean };
    dateType?: { type?: DateEnum; pickerMode?: PickerMode };
    boolType?: { trueText?: string; falseText?: string; type?: BoolEnum };
    choiceType?: { type?: ChoiceEnum; vl?: DesignerVL[] };
    keyValueType?: { keyPlaceholder?: string; valuePlaceholder?: string; max?: number; keys?: string[] };
    multiChoiceType?: { vl?: DesignerVL[] };
    tagsType?: { tags?: string[]; joinSeparator?: string; maxTagCount?: number; allowExtension?: boolean };
    autoCompleteType?: { values?: string[]; triggerLength?: number };
    attachmentType?: { type?: AttachmentEnum; maxLimit?: number; size?: number; fileTypes?: string[] };
    codeEditType?: { language?: string; height?: number };
    referenceTreeType?: { id?: string; label?: string; pid?: string };
    referenceTableType?: { id?: string; label?: string };
    checkboxType?: { id?: string; label?: string };
    transferType?: { id?: string; label?: string };
    groupType?: { fields?: string[]; collapsed?: boolean };
    calloutType?: { value?: string; style?: string };
    tplType?: { path?: string; engine?: string; enable?: boolean };
}

export interface DesignerVL {
    value: string;
    label: string;
}

export interface PaletteItem {
    type: EditType;
    label: string;          // i18n key
    icon: string;           // nz-icon type
    edit?: Partial<DesignerEdit>;
    needLink?: boolean;     // whether this type requires a linked @Erupt class
    noView?: boolean;       // no table column generated (e.g. divider)
    disabled?: boolean;
    disabledTip?: string;
}

export interface PaletteGroup {
    title: string;          // i18n key
    items: PaletteItem[];
}

export const PALETTE_GROUPS: PaletteGroup[] = [
    {
        title: "designer.group.basic",
        items: [
            {type: EditType.INPUT, label: "designer.type.input", icon: "edit", edit: {inputType: {length: 255}}},
            {type: EditType.TEXTAREA, label: "designer.type.textarea", icon: "file-text", edit: {textareaType: {}}},
            {type: EditType.NUMBER, label: "designer.type.number", icon: "field-number", edit: {numberType: {}}},
            {type: EditType.PASSWORD, label: "designer.type.password", icon: "lock"},
            {
                type: EditType.BOOLEAN,
                label: "designer.type.boolean",
                icon: "check-circle",
                edit: {
                    boolType: {
                        trueText: I18NService.instance?.fanyi('designer.bool.true'),
                        falseText: I18NService.instance?.fanyi('designer.bool.false'),
                        type: BoolEnum.AUTO
                    }
                }
            },
            {type: EditType.DATE, label: "designer.type.date", icon: "calendar", edit: {dateType: {type: DateEnum.DATE}}},
            {type: EditType.SLIDER, label: "designer.type.slider", icon: "sliders", edit: {sliderType: {min: 0, max: 100, step: 1}}},
            {type: EditType.RATE, label: "designer.type.rate", icon: "star", edit: {rateType: {count: 5}}},
            {type: EditType.COLOR, label: "designer.type.color", icon: "bg-colors"},
            {type: EditType.ICON, label: "designer.type.icon", icon: "smile"},
            {type: EditType.KEY_VALUE, label: "designer.type.key_value", icon: "table", edit: {keyValueType: {max: 0, keys: []}}},
            {type: EditType.HIDDEN, label: "designer.type.hidden", icon: "eye-invisible"}
        ]
    },
    {
        title: "designer.group.choice",
        items: [
            {
                type: EditType.CHOICE,
                label: "designer.type.choice",
                icon: "down-circle",
                edit: {
                    choiceType: {
                        type: ChoiceEnum.SELECT,
                        vl: [{value: "1", label: I18NService.instance?.fanyi('designer.option.one')}, {
                            value: "2",
                            label: I18NService.instance?.fanyi('designer.option.two')
                        }]
                    }
                }
            },
            {
                type: EditType.MULTI_CHOICE,
                label: "designer.type.multi_choice",
                icon: "check-square",
                edit: {
                    multiChoiceType: {
                        vl: [{value: "1", label: I18NService.instance?.fanyi('designer.option.one')}, {
                            value: "2",
                            label: I18NService.instance?.fanyi('designer.option.two')
                        }]
                    }
                }
            },
            {type: EditType.TAGS, label: "designer.type.tags", icon: "tags", edit: {tagsType: {tags: []}}},
            {
                type: EditType.AUTO_COMPLETE,
                label: "designer.type.auto_complete",
                icon: "search",
                edit: {autoCompleteType: {values: [], triggerLength: 1}}
            }
        ]
    },
    {
        title: "designer.group.advanced",
        items: [
            {
                type: EditType.ATTACHMENT,
                label: "designer.type.attachment",
                icon: "upload",
                edit: {attachmentType: {type: AttachmentEnum.BASE, maxLimit: 1}}
            },
            {
                type: EditType.ATTACHMENT,
                label: "designer.type.image",
                icon: "file-image",
                edit: {attachmentType: {type: AttachmentEnum.IMAGE, maxLimit: 1, fileTypes: ["png", "jpg", "jpeg", "gif", "webp"]}}
            },
            {type: EditType.HTML_EDITOR, label: "designer.type.html_editor", icon: "font-size"},
            {type: EditType.MARKDOWN, label: "designer.type.markdown", icon: "read"},
            {type: EditType.CODE_EDITOR, label: "designer.type.code_editor", icon: "code", edit: {codeEditType: {language: "json", height: 300}}},
            {type: EditType.MAP, label: "designer.type.map", icon: "environment"},
            {type: EditType.SIGNATURE, label: "designer.type.signature", icon: "highlight"},
            {
                type: EditType.TPL,
                label: "designer.type.tpl",
                icon: "layout",
                noView: true,
                edit: {tplType: {path: "", engine: "Native", enable: true}}
            },
            {
                type: EditType.BUTTON,
                label: "designer.type.button",
                icon: "play-circle",
                noView: true,
                disabled: true,
                disabledTip: "designer.handler.disabled_tip"
            }
        ]
    },
    {
        title: "designer.group.layout",
        items: [
            {type: EditType.DIVIDE, label: "designer.type.divide", icon: "line", noView: true},
            {type: EditType.GROUP, label: "designer.type.group", icon: "block", noView: true, edit: {groupType: {fields: [], collapsed: false}}},
            {type: EditType.CALLOUT, label: "designer.type.callout", icon: "profile", noView: true, edit: {calloutType: {value: "", style: "CARD"}}},
            {type: EditType.EMPTY, label: "designer.type.empty", icon: "border", noView: true}
        ]
    },
    {
        title: "designer.group.reference",
        items: [
            {
                type: EditType.REFERENCE_TABLE,
                label: "designer.type.reference_table",
                icon: "table",
                needLink: true,
                edit: {referenceTableType: {}},
                disabled: true,
                disabledTip: "designer.reference.disabled_tip"
            },
            {
                type: EditType.REFERENCE_TREE,
                label: "designer.type.reference_tree",
                icon: "apartment",
                needLink: true,
                edit: {referenceTreeType: {}},
                disabled: true,
                disabledTip: "designer.reference.disabled_tip"
            },
            {
                type: EditType.CHECKBOX,
                label: "designer.type.checkbox",
                icon: "check-square",
                needLink: true,
                edit: {checkboxType: {}},
                disabled: true,
                disabledTip: "designer.reference.disabled_tip"
            },
            {
                type: EditType.TRANSFER,
                label: "designer.type.transfer",
                icon: "swap",
                needLink: true,
                edit: {transferType: {}},
                disabled: true,
                disabledTip: "designer.reference.disabled_tip"
            },
            {
                type: EditType.TAB_TABLE_ADD,
                label: "designer.type.tab_table_add",
                icon: "unordered-list",
                needLink: true,
                disabled: true,
                disabledTip: "designer.reference.disabled_tip"
            },
            {
                type: EditType.TAB_TABLE_REFER,
                label: "designer.type.tab_table_refer",
                icon: "link",
                needLink: true,
                edit: {referenceTableType: {}},
                disabled: true,
                disabledTip: "designer.reference.disabled_tip"
            },
            {
                type: EditType.TAB_TREE,
                label: "designer.type.tab_tree",
                icon: "node-expand",
                needLink: true,
                edit: {referenceTreeType: {}},
                disabled: true,
                disabledTip: "designer.reference.disabled_tip"
            },
            {
                type: EditType.MULTI_FORM,
                label: "designer.type.multi_form",
                icon: "form",
                needLink: true,
                disabled: true,
                disabledTip: "designer.reference.disabled_tip"
            },
            {
                type: EditType.COMBINE,
                label: "designer.type.combine",
                icon: "swap",
                needLink: true,
                disabled: true,
                disabledTip: "designer.reference.disabled_tip"
            }
        ]
    },
];

// ---------------- Extend mode: fields added to a code model (@EruptExtensible) ----------------

// the types a field added to a code model can have: scalars only (DesignerExtendService.TYPES on the server)
export const EXTEND_TYPES: ReadonlySet<EditType> = new Set<EditType>([
    EditType.INPUT, EditType.TEXTAREA, EditType.NUMBER, EditType.SLIDER, EditType.RATE, EditType.BOOLEAN,
    EditType.DATE, EditType.CHOICE, EditType.TAGS, EditType.ATTACHMENT, EditType.COLOR, EditType.HTML_EDITOR,
    EditType.MARKDOWN, EditType.CODE_EDITOR
]);

// added fields are stored in columns the server names x_1, x_2…
export const EXTEND_COLUMN_PREFIX = "x_";

// a field annotated in the model's code, shown read-only beside the added ones
export interface ExtendCodeField {
    fieldName: string;
    title: string;
    type: EditType;
}

export interface ExtendDesign {
    erupt: string;
    name: string;
    table: string;
    codeFields: ExtendCodeField[];
    form: DesignerForm;
    publishTime?: string;
    columns: ExtendColumn[];    // the table's columns a new field can be bound to
}

// a column the table already has; type is the kind of value it holds (TEXT, INTEGER, DATE…)
export interface ExtendColumn {
    name: string;
    type: string;
}

export interface ExtendChange {
    title: string;
    column: string;
    type: string;
}

// what publishing a design would do to the model's table
export interface ExtendImpact {
    table: string;
    store: string;
    cost: "NONE" | "METADATA" | "REWRITE" | "UNKNOWN";
    rows?: number;      // absent when no column is added, so nothing was counted
    risk: "NONE" | "LOW" | "MEDIUM" | "HIGH";
    add: ExtendChange[];
    bind: ExtendChange[];
}
