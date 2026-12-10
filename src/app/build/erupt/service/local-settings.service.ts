import {Injectable} from "@angular/core";
import {TableSize} from "../model/erupt.enum";

export interface EruptColumnConfig {
    show?: boolean;
    width?: number | string;
    fixed?: 'left' | 'right';
    // the width a column without one of its own holds while pinned (a pinned column needs a width)
    pinWidth?: number | string;
}

export interface EruptLocalSettings {
    columns?: Record<string, EruptColumnConfig>;
    columnOrder?: string[];
    treeWidth?: number;
    treeCollapsed?: boolean;
    aiPanelOpen?: boolean;
    aiPanelWidth?: number;
    searchCollapsed?: boolean;
    searchOperators?: Record<string, string>;
    searchFieldsCollapsed?: boolean;
    pageSize?: number;
    visIndex?: number;
    // the saved view last opened on the model
    viewId?: string;
    // how tall the model's rows are; unset: as the settings panel says
    tableSize?: TableSize;
}

@Injectable({providedIn: "root"})
export class LocalSettingsService {

    private key(eruptName: string): string {
        return `erupt.${eruptName}`;
    }

    get(eruptName: string): EruptLocalSettings {
        try {
            const raw = localStorage.getItem(this.key(eruptName));
            return raw ? JSON.parse(raw) : {};
        } catch {
            return {};
        }
    }

    private set(eruptName: string, settings: EruptLocalSettings): void {
        localStorage.setItem(this.key(eruptName), JSON.stringify(settings));
    }

    patch(eruptName: string, patch: Partial<EruptLocalSettings>): void {
        this.set(eruptName, {...this.get(eruptName), ...patch});
    }

    getColumns(eruptName: string): Record<string, EruptColumnConfig> {
        return this.get(eruptName).columns || {};
    }

    setColumns(eruptName: string, columns: Record<string, EruptColumnConfig>): void {
        this.patch(eruptName, {columns});
    }
}
