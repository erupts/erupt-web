import {EruptFieldModel, Tpl, View} from "./erupt-field.model";
import {FormSize, OperationIfExprBehavior, OperationMode, OperationType, PagingType, SortType} from "./erupt.enum";


export interface EruptModel {
    eruptFieldModels: EruptFieldModel[];
    eruptJson: Erupt;
    eruptName: string;
    extraRow: boolean;
    //# customer prop
    eruptFieldModelMap?: Map<String, EruptFieldModel>;
    tags?: Map<String, object>;
    tableColumns?: View[];
    searchCondition: any;
}

export interface Erupt {
    primaryKeyCol: string;
    name: string;
    desc: string;
    power: Power;
    tree: Tree;
    linkTree: LinkTree;
    dragSort: DragSort;
    rowOperation: RowOperation[];
    drills: Drill[];
    layout: Layout;
    visRawTable: boolean;
    vis: Vis[];
}

export interface Vis {
    code: string;
    title: string;
    desc: string;
    fields: string[];
    fieldVisibility: FieldVisibility;
    type: VisType;
    cardView: CardView;
    boardView: BoardView
    ganttView: GanttView;
    calendarView: CalendarView;
    tplView: Tpl;
    tableView: TableView;
    timelineView: TimelineView;
    mapView: MapView;
    matrixView: MatrixView;
    cubeView: CubeView;
}

export enum VisType {
    TABLE = "TABLE",
    GANTT = "GANTT",
    CARD = "CARD",
    BOARD = "BOARD",
    CALENDAR = "CALENDAR",
    TIMELINE = "TIMELINE",
    MAP = "MAP",
    // records typed into and saved cell by cell
    SHEET = "SHEET",
    // records pivoted into a grid by two fields, a cell edited where they cross
    MATRIX = "MATRIX",
    CUBE = "CUBE",
    TPL = "TPL"
}

export enum FieldVisibility {
    INCLUDE = "INCLUDE",
    EXCLUDE = "EXCLUDE"
}

export interface MatrixView {
    rowField: string;
    columnField: string;
    // the field a cell shows and edits; empty: a cell is ticked while its record exists
    valueField: string;
}

export interface BoardView {
    groupField: string;
    // second grouping: one horizontal lane per value
    swimlaneField: string;
    // numeric field summed in every column header
    sumField: string;
    // cards per column before the header turns red, 0 = no limit
    wipLimit: number;
}

export interface CalendarView {
    dateField: string;
    endDateField: string;
    colorField: string;
    mode: CalendarMode;
}

export enum CalendarMode {
    MONTH = "MONTH",
    WEEK = "WEEK",
    YEAR = "YEAR"
}

export interface TableView {
    // rows are split into collapsible groups by this field; empty = plain table
    groupField: string;
    collapsed: boolean;
}

export interface TimelineView {
    dateField: string;
    colorField: string;
    descending: boolean;
    mode: TimelineMode;
}

export enum TimelineMode {
    LEFT = "LEFT",
    ALTERNATE = "ALTERNATE",
    RIGHT = "RIGHT"
}

export interface MapView {
    // EditType.MAP field whose JSON carries lng / lat; empty uses lngField / latField
    locationField: string;
    lngField: string;
    latField: string;
    colorField: string;
    cluster: boolean;
}

export interface CubeView {
    // simple name of the @EruptCube class; "Void" = the model itself
    cube: string;
    explore: string;
    linkSearch: boolean;
    // search field -> cube field; unmapped fields keep their own name
    searchMapping: KVMap;
    columns: number;
    height: number;
    charts: CubeChart[];
}

export interface CubeChart {
    title: string;
    // one of erupt-cube's ReportType names
    type: string;
    x: string[];
    y: string[];
    series: string;
    span: number;
    ui: KVMap;
}

// what a @ToMap(key = "key") KV[] attribute serializes to
export type KVMap = Record<string, { value: string; desc?: string }>;

export function kvValues(map: KVMap): Record<string, string> {
    return Object.fromEntries(Object.entries(map || {}).map(([k, v]) => [k, v?.value]));
}

export interface CardView {
    coverField: string;
    coverEffect: CoverEffect;
    layout: CardLayout;
    viewFields: string[];
}

export interface GanttView {

    startDateField: string;

    endDateField: string;

    pidField: string;

    colorField: string;

    progressField: string;

    groupField: string;

    // predecessors of a row: a reference or a collection of references to this same model
    dependencyField: string;

    // boolean field: true rows are drawn as a milestone diamond on their start date
    milestoneField: string;

}

export interface DrillInput {
    eruptParent: string,
    code: string,
    erupt: string,
    val: any
}

export enum CoverEffect {
    FIT = "FIT", //fit
    CLIP = "CLIP", //clip
}

// values match backend CardView.Layout
export enum CardLayout {
    // equal-size cards in rows
    GRID = "GRID",
    // cards keep their cover's own height and fill columns
    MASONRY = "MASONRY",
}

interface Layout {
    formSize: FormSize;
    formSteps: boolean;
    pagingType: PagingType;
    tableLeftFixed: number;
    tableRightFixed: number;
    pageSize: number;
    pageSizes: number[];
    refreshTime: number;
    tableWidth: string;
    tableOperatorWidth: string;
    // false lets an overflowing cell wrap instead of being cut off with an ellipsis
    tableTruncate: boolean;
    collapseActionButton: boolean;
    // query as soon as a pick-type search condition changes
    autoQuery: boolean;
}


interface LinkTree {
    field: string;
    dependNode: boolean;
    value: string[];
}

interface DragSort {
    field: string;
}

export interface Drill {
    code: string;
    title: string;
    fold: boolean;
    icon: string;
    column: string;
    link: Link;
}

export interface Page {
    pageIndex: number;
    pageSize: number;
    vis: string;
    totalPage?: number;
    total?: number;
    sort?: Sort[];
    list?: any[];
    alert?: Alert;
    extraContent?: string;
}

export interface Sort {
    field: string;
    direction?: SortType;
}

export interface Alert {
    message: string;
    closeable: boolean;
    uiType: "success" | "info" | "warning" | "error";
}


export interface Tree {
    id: string;
    label: string;
    pid: string;
    expandLevel: number;
    maxLevel: number;
    level: number;
    linkTable: Link[];
    children?: Tree[];
    data?: any;
}

export interface Checkbox {
    id: any;
    label: any;
    remark: any
    checked: boolean;
}

export interface Link {
    linkErupt: string;
}


export interface RowOperation {
    code: string;
    icon: string;
    title: string;
    mode: OperationMode;
    type: OperationType;
    fold: boolean;
    tip: string;
    callHint: string;
    ifExpr: string;
    ifExprBehavior: OperationIfExprBehavior;
    tpl: Tpl;
}

export interface Power {
    add: boolean;
    delete: boolean;
    edit: boolean;
    query: boolean;
    print: boolean;
    viewDetails: boolean;
    importable: boolean;
    export: boolean;
    copy: boolean;
    ai: boolean;
    cellEdit: boolean;      // in-place cell editing, on unless the model opts out
    batchEdit: boolean;     // one field of the selected rows set at once, on unless the model opts out
    sheetEdit: boolean;     // the "Edit as sheet" button of the table, on unless the model opts out
    comment: boolean;       // record comment stream (erupt-comment module), on unless the model opts out
    revision: boolean;      // record change history with rollback (erupt-revision module), on unless the model opts out
}

// A printout is the record's details: printing also needs the right to read a record (the server's rule)
export function canPrint(power: Power): boolean {
    return !!power?.print && (power.viewDetails || power.edit);
}

export interface Row {
    className?: string;
    columns: Column[];
}

export interface Column {
    className?: string;
    value: string;
    colspan?: number;
}
