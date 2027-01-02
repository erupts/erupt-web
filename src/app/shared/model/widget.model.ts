import {EruptBuildModel} from "../../build/erupt/model/erupt-build.model";
import {EruptFieldModel, VL} from "../../build/erupt/model/erupt-field.model";
import {EditType} from "../../build/erupt/model/erupt.enum";

// what a widget shows; the home page knows how to draw each of these
export enum WidgetKind {
    STAT = "STAT",
    LIST = "LIST",
    // rows as a grid of icons
    LINKS = "LINKS",
    FRAME = "FRAME",
    // drawn from what the page holds itself, by code (ShellWidget)
    SHELL = "SHELL",
    // drawn by the module it comes from
    MODULE = "MODULE",
    // the records of a business table (DataConfig, DataAnswer)
    DATA = "DATA"
}

// the widgets the page fills itself (ShellWidgets in erupt-upms)
export enum ShellWidget {
    GREETING = "upms.greeting",
    MENUS = "upms.menus",
    SECURITY = "upms.security",
    SHORTCUTS = "upms.shortcuts",
    RECENT = "upms.recent"
}

// the sides of a tile its user may drag to another size (EruptWidget.Resize)
export enum WidgetResize {
    BOTH = "BOTH",
    WIDTH = "WIDTH",
    HEIGHT = "HEIGHT",
    NONE = "NONE"
}

// what a number card is told from the others by (WidgetTile.Hue)
export enum WidgetHue {
    INDIGO = "INDIGO",
    TEAL = "TEAL",
    AMBER = "AMBER",
    PINK = "PINK",
    VIOLET = "VIOLET",
    SKY = "SKY"
}

export const HUES: Record<WidgetHue, string> = {
    [WidgetHue.INDIGO]: "#3f51b5",
    [WidgetHue.TEAL]: "#0f9d8a",
    [WidgetHue.AMBER]: "#e08600",
    [WidgetHue.PINK]: "#c2378a",
    [WidgetHue.VIOLET]: "#8a4fd0",
    [WidgetHue.SKY]: "#2183c9"
};

// one after another, so those side by side differ
export const hueAt = (index: number): WidgetHue => Object.values(WidgetHue)[index % Object.values(WidgetHue).length];

// a tile a backend module offers for the home page (xyz.erupt.core.widget.EruptWidget)
export interface Widget {
    code: string;
    name: string;
    desc: string;
    // as a menu names its icon: fa fa-users
    icon: string;
    module: string;
    // what it is of, where its module offers many
    group: string;
    kind: WidgetKind;
    // on a grid of 24 columns: how large it starts, how small it can be dragged, and along which sides
    size: { cols: number, rows: number, minCols: number, minRows: number, resize: WidgetResize };
    // the menu value its numbers come from
    menu: string;
    // on the home page of a user who has not arranged one
    preset: boolean;
    // what its tiles are set up with, null for none
    form: EruptBuildModel | null;
    // without settings every tile of it would be the same: it is placed once
    once: boolean;
    // not the user's to place: it is here for the tiles of it on the home page
    given: boolean;
}

// one tile of a saved layout; without a place the grid finds it one
export interface Placed {
    // tells it from another tile of the same widget
    id: string;
    code: string;
    // null for the one it gives itself
    title?: string;
    // of a number card made of a table or a chart: null for the widget's own
    icon?: string;
    hue?: WidgetHue;
    config?: any;
    // on the home page for everyone, but not the user's to see elsewhere: asked for by its id, and it leads nowhere
    given?: boolean;
    x?: number;
    y?: number;
    cols?: number;
    rows?: number;
}

// not crypto.randomUUID: a browser has it on https alone
export const tileId = (): string => Math.random().toString(36).slice(2, 12);

type Size = Widget["size"];

// what a tile drawn by its module is made of: the one field its form starts without, each option another tile
export const madeOf = (widget: Widget): EruptFieldModel => widget.kind === WidgetKind.MODULE
    ? widget.form?.eruptModel.eruptFieldModels.find(({value, eruptFieldJson: {edit}}) => edit?.type === EditType.CHOICE && edit.notNull && value == null) : null;

export const optionsOf = (field: EruptFieldModel): VL[] => field?.componentValue ?? [];

// How large a tile may be: an option may say so of the tile it makes. A table as a number says all it has to in two
// rows, as a list it needs more
export const sizeOf = (widget: Widget, config: any): Size => widget.kind !== WidgetKind.DATA
    ? optionsOf(madeOf(widget)).find(it => it.value === config?.[madeOf(widget).fieldName])?.extra ?? widget.size
    : (config as DataConfig)?.show === DataShow.LIST ? {cols: 8, rows: 5, minCols: 6, minRows: 4, resize: WidgetResize.BOTH}
        : {cols: 6, rows: 2, minCols: 4, minRows: 2, resize: WidgetResize.WIDTH};

// whether it is a number card made of one of many tables or charts, which its user gives an icon and a color
export const painted = (widget: Widget, config: any): boolean =>
    (widget.kind === WidgetKind.DATA || !!madeOf(widget)) && sizeOf(widget, config).rows <= 2;

export const wide = ({resize}: Size): boolean => resize === WidgetResize.BOTH || resize === WidgetResize.WIDTH;

export const tall = ({resize}: Size): boolean => resize === WidgetResize.BOTH || resize === WidgetResize.HEIGHT;

export const fits = (size: Size, cols: number, rows: number): boolean =>
    (wide(size) ? cols >= size.minCols : cols === size.cols) && (tall(size) ? rows >= size.minRows : rows === size.rows);

type Box = Required<Pick<Placed, "x" | "y" | "cols" | "rows">>;

// A tile that grew stays where it is: those in its way, and those in theirs, move down in their own columns
export const makeWay = <T extends Box>(grown: T, others: T[]): T[] => [...others].sort((a, b) => a.y - b.y).reduce((set, it) => {
    for (let on: T; (on = set.find(s => s.x < it.x + it.cols && it.x < s.x + s.cols && s.y < it.y + it.rows && it.y < s.y + s.rows));) it = {...it, y: on.y + on.rows};
    return [...set, it];
}, [grown]);

// what a business data tile is set up with (DataConfig in erupt-upms)
export interface DataConfig {
    // null once the table is gone
    erupt: string | null;
    show: DataShow;
    // the column added up, null for how many records there are
    total?: string;
    filters: DataFilter[];
    // the columns of a list, null for the first of the table's page
    columns?: string[];
    rows: number;
}

export enum DataShow {
    NUMBER = "NUMBER",
    LIST = "LIST"
}

// one condition of the table's search bar
export interface DataFilter {
    key: string;
    expression?: string;
    value?: any;
    // of a date in place of the value: this many days up to today
    days?: number;
    // what the search bar needs to hold it again (DataHandlerService.searchState)
    state?: any;
    // the user may not search by it
    denied?: boolean;
}

export interface DataAnswer {
    // what the table is called, for who has no menu of it
    name: string;
    // the column added up
    total: string | null;
    // the conditions that read as words, and how many days the date condition reaches back
    where: string[];
    days: number | null;
    // null when the table cannot tell
    value: number | null;
    // of as many days before those
    before: number | null;
    columns: { title: string, type: string }[];
    rows: { value: any, color: string | null }[][];
}

// seconds between reloads of a page that may be chosen, 0 for none (EruptBoardService.REFRESH), and those nobody chose
export const REFRESH = [0, 30, 60, 300];

export const USUAL_REFRESH = 300;

export interface Layout {
    tiles: Placed[];
    // seconds between reloads of the whole page, 0 for none
    refresh: number;
}

// a page of widgets as it opens: the home page, or a workbench (EruptBoard in erupt-upms)
export interface Board {
    code: string;
    // null for the home page
    name: string;
    // the layout everyone is given, null while there is none
    shared: Layout | null;
    // may set that layout: of the home page the super administrator, of a workbench who may edit the workbenches
    keeper: boolean;
    // the shared layout was saved, and a module brings one to go back to
    kept: boolean;
    brought: boolean;
    // the layout holds tiles, and none the user may see
    blocked: boolean;
}

// the board every user has without anyone defining it
export const HOME_BOARD = "home";

export interface WidgetStat {
    label?: string;
    value: any;
    // 0-100, draws a bar under the value
    percent?: number;
    // what the value counts, set after it
    unit?: string;
    // a value the user should look into
    warn?: boolean;
}

// how the time of a row is told: when it was, how long since, how long until (EruptWidget.Clock)
export enum WidgetClock {
    AT = "AT",
    SINCE = "SINCE",
    UNTIL = "UNTIL"
}

export interface WidgetRow {
    title: string;
    desc?: string;
    time?: string | number;
    clock?: WidgetClock;
    // what it is about, shown where the tile is wide
    content?: string;
    // the route to open on click
    path?: string;
    icon?: string;
    color?: string;
}

// rows out of more (EruptWidget.Listing)
export interface WidgetListing {
    // what the tile calls itself
    name?: string;
    total: number;
    // when the longest waiting came
    since?: number;
    // said beside the number
    note?: string;
    // said when there are no rows
    none?: string;
    rows: WidgetRow[];
}
