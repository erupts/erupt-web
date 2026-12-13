import {SortType} from "./erupt.enum";
import {EruptColumnConfig} from "../service/local-settings.service";
import {VisLayout} from "../view/table/table-layout";

// What a saved view holds: the table as its user left it. The server keeps it as it comes.
export interface TableViewConfig {
    // the @Vis code it opens on, "_table" for the plain table
    vis?: string;
    sort?: { field: string, direction: SortType }[];
    // the search form (DataHandlerService.searchState)
    search?: { [field: string]: any } | null;
    columns?: Record<string, EruptColumnConfig>;
    columnOrder?: string[];
    // a layout of the view's own (a board, a calendar ...) shown in place of the model's views
    layout?: VisLayout | null;
}

export interface TableView {
    id: number | string;
    name: string;
    shared: boolean;
    config: TableViewConfig;
    // the creator's name
    owner?: string;
    mine: boolean;
    // the current user may save over, rename or delete it
    editable: boolean;
}

export interface TableViewInput {
    name: string;
    shared: boolean;
    config: TableViewConfig;
}
