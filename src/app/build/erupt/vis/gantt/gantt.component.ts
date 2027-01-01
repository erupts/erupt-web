import {Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, ViewChild} from '@angular/core';
import {
    GANTT_GLOBAL_CONFIG,
    GANTT_I18N_LOCALE_TOKEN,
    GanttDragEvent,
    GanttGroup,
    GanttItem,
    GanttItemType,
    GanttLineClickEvent,
    GanttLinkDragEvent,
    GanttViewType,
    NgxGanttComponent,
    deDeLocale,
    enUsLocale,
    GanttConfigService,
    GanttI18nLocale,
    jaJpLocale,
    NgxGanttModule,
    ruRuLocale,
    zhHansLocale,
    zhHantLocale
} from "@worktile/gantt";
import {SharedModule} from "@shared/shared.module";
import {groupKey} from "../../util/group-key";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {FieldVisibility, Vis} from "../../model/erupt.model";
import {format} from 'date-fns';
import {toDate} from "@shared/util/date.util";
import {lastValueFrom} from "rxjs";
import {EruptField} from "../../model/erupt-field.model";
import {STColumn} from "@shared/component/st";
import {UiBuildService} from "../../service/ui-build.service";
import {DataService} from "@shared/service/data.service";
import {NzMessageService} from "ng-zorro-antd/message";
import {NzModalService} from "ng-zorro-antd/modal";
import {EditType, SelectMode} from "../../model/erupt.enum";
import {I18NService} from "@core";

// erupt language → gantt locale; the languages gantt doesn't ship fall back to English
const GANTT_LOCALES: Record<string, GanttI18nLocale> = {
    'zh-CN': GanttI18nLocale.zhHans,
    'zh-TW': GanttI18nLocale.zhHant,
    'de-DE': GanttI18nLocale.deDe,
    'ja-JP': GanttI18nLocale.jaJp,
    'ru-RU': GanttI18nLocale.ruRu
};

// Standalone and reached only through a dynamic import in GanttHostComponent, which
// keeps @worktile/gantt (126 KB) out of the erupt CRUD chunk and fetches it the first
// time someone opens a gantt view. The library ships a single entry point, so its
// config tokens have to be provided here rather than in any eagerly loaded module.
@Component({
    standalone: true,
    imports: [SharedModule, NgxGanttModule],
    // GanttConfigService is a root singleton that reads these tokens once; providing it here gives
    // each gantt view its own instance, so the locale follows the language active when the view opens
    providers: [
        GanttConfigService,
        {
            provide: GANTT_GLOBAL_CONFIG, deps: [I18NService],
            useFactory: (i18n: I18NService) => ({locale: GANTT_LOCALES[i18n.currentLang] || GanttI18nLocale.enUs})
        },
        {provide: GANTT_I18N_LOCALE_TOKEN, useValue: [zhHansLocale, zhHantLocale, enUsLocale, deDeLocale, jaJpLocale, ruRuLocale]}
    ],
    selector: 'vis-gantt-view',
    templateUrl: './gantt.component.html',
    styleUrls: ['./gantt.component.less']
})
export class GanttComponent implements OnChanges, OnInit {

    @Input() eruptBuildModel: EruptBuildModel;

    @Input() data: any[] = [];

    @Input() vis: Vis;

    @Input() selectionMode: SelectMode | null = null; // selection mode, null means default multi-select

    @Output() onEdit = new EventEmitter<any>();

    @Output() onUpdate = new EventEmitter<any>();

    @Output() onSelectionChange = new EventEmitter<any[]>();

    @ViewChild('gantt', {static: false}) ganttComponent: NgxGanttComponent;

    clientHeight: number = document.body.clientHeight;

    columnMap: Map<any, STColumn>;

    items: GanttItem[] = [];

    groups: GanttGroup[] = [];

    editColumnWidth: number = 0; // edit column width, dynamically calculated based on tree depth

    selectedItemIds: Set<string> = new Set<string>(); // stores the IDs of selected items

    // predecessor ids per row id, from the view's dependencyField; drawn as finish-to-start links
    links: Record<string, string[]> = {};

    protected readonly GanttViewType = GanttViewType;

    constructor(private uiBuildService: UiBuildService,
                private msg: NzMessageService,
                private modal: NzModalService,
                private i18n: I18NService,
                public dataService: DataService) {
    }

    // links may be drawn by hand only when the model is editable and the view names a dependency field
    get linkable(): boolean {
        return !!this.vis.ganttView.dependencyField && this.eruptBuildModel.eruptModel.eruptJson.power.edit;
    }

    isMilestone(row: any): boolean {
        const field = this.vis.ganttView.milestoneField;
        return !!field && !!row?.[field];
    }

    // a link drawn from source to target makes the target depend on the source
    linkDragEnded(e: GanttLinkDragEvent) {
        if (!e.target || e.source.id === e.target.id) return;
        const eruptName = this.eruptBuildModel.eruptModel.eruptName;
        this.dataService.updateGanttLink(eruptName, this.vis.code, e.target.id, e.source.id, false).subscribe(() => {
            const deps = this.links[e.target.id] || (this.links[e.target.id] = []);
            if (deps.indexOf(e.source.id) === -1) deps.push(e.source.id);
            this.convertDataToGanttItems();
        });
    }

    lineClick(e: GanttLineClickEvent) {
        if (!this.linkable) return;
        this.modal.confirm({
            nzTitle: this.i18n.fanyi("gantt.remove_link"),
            nzContent: `${this.rowTitle(e.source)} → ${this.rowTitle(e.target)}`,
            nzOkDanger: true,
            nzOnOk: () => lastValueFrom(this.dataService.updateGanttLink(this.eruptBuildModel.eruptModel.eruptName, this.vis.code,
                e.target.id, e.source.id, true)).then(() => {
                this.links[e.target.id] = (this.links[e.target.id] || []).filter(id => id !== e.source.id);
                this.convertDataToGanttItems();
            })
        });
    }

    // first visible column of the row, falling back to its id
    private rowTitle(item: GanttItem): string {
        for (let field of this.eruptBuildModel.eruptModel.eruptFieldModels) {
            for (let view of field.eruptFieldJson.views) {
                const visible = this.vis.fieldVisibility == FieldVisibility.EXCLUDE
                    ? this.vis.fields.indexOf(view.column) === -1 : this.vis.fields.indexOf(view.column) !== -1;
                const value = (item.origin as any)?.[view.column];
                if (visible && value != null && value !== "") return String(value);
            }
        }
        return item.id;
    }

    ngOnInit(): void {
        this.columnMap = new Map<string, STColumn>()
        for (let col of this.uiBuildService.viewToAlainTableConfig(this.eruptBuildModel, true)) {
            this.columnMap.set(String(col.index), col);
        }
    }

    dragEnded(e: GanttDragEvent) {
        let start = format(Number(e.item.start) * 1000, "yyyy-MM-dd'T'00:00:00.SSS");
        let end = format(Number(e.item.end) * 1000, "yyyy-MM-dd'T'23:59:59.SSS");
        this.dataService.updateGanttDate(this.eruptBuildModel.eruptModel.eruptName, this.vis.code, e.item.id, start, end).subscribe(res => {
            for (let datum of this.data) {
                if (datum[this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol] == e.item.id) {
                    datum[this.vis.ganttView.startDateField] = start;
                    datum[this.vis.ganttView.endDateField] = end;
                }
            }
        });
    }

    edit(item: GanttItem) {
        this.onEdit.emit(item.id)
    }

    /**
     * Toggle the selected state of an item
     * @param item Gantt chart item
     */
    toggleSelection(item: GanttItem, event?: Event): void {
        const itemId = item.id;

        // if in single-select mode
        if (this.selectionMode === SelectMode.radio) {
            if (this.selectedItemIds.has(itemId)) {
                this.selectedItemIds.delete(itemId);
            } else {
                // clear all selected items and select only the current item
                this.selectedItemIds.clear();
                this.selectedItemIds.add(itemId);
            }
        } else {
            // multi-select mode
            if (this.selectedItemIds.has(itemId)) {
                this.selectedItemIds.delete(itemId);
                // when deselecting, also deselect all child nodes
                this.unselectChildren(item);
            } else {
                this.selectedItemIds.add(itemId);
            }
        }
        this.emitSelectionChange();
    }

    /**
     * Handle radio button click event
     * @param item Gantt chart item
     * @param event click event
     */
    onRadioClick(item: GanttItem, event: Event): void {
        event.stopPropagation();
        event.preventDefault();
        this.toggleSelection(item);
    }

    /**
     * Deselect all child nodes
     * @param item parent node
     */
    private unselectChildren(item: GanttItem): void {
        if (item.children && item.children.length > 0) {
            item.children.forEach(child => {
                this.selectedItemIds.delete(child.id);
                this.unselectChildren(child);
            });
        }
    }

    /**
     * Check whether an item is selected
     * @param item Gantt chart item
     * @returns whether the item is selected
     */
    isSelected(item: GanttItem): boolean {
        return this.selectedItemIds.has(item.id);
    }

    /**
     * Check whether all items (including child nodes) are selected
     * @returns whether all items are selected
     */
    isAllSelected(): boolean {
        const checkAllSelected = (items: GanttItem[]): boolean => {
            return items.every(item => {
                const itemSelected = this.selectedItemIds.has(item.id);
                if (item.children && item.children.length > 0) {
                    return itemSelected && checkAllSelected(item.children);
                }
                return itemSelected;
            });
        };
        return this.items.length > 0 && checkAllSelected(this.items);
    }

    /**
     * Check whether some items are partially selected (used to display the indeterminate state)
     * @returns whether there is a partial selection
     */
    isIndeterminate(): boolean {
        const hasSelected = (items: GanttItem[]): boolean => {
            return items.some(item => {
                const itemSelected = this.selectedItemIds.has(item.id);
                if (item.children && item.children.length > 0) {
                    return itemSelected || hasSelected(item.children);
                }
                return itemSelected;
            });
        };
        return hasSelected(this.items) && !this.isAllSelected();
    }

    /**
     * Select all / deselect all
     * @param checked whether to select
     */
    toggleSelectAll(checked: boolean): void {
        if (this.selectionMode === SelectMode.radio) {
            return;
        }
        const selectAllItems = (items: GanttItem[]) => {
            items.forEach(item => {
                if (checked) {
                    this.selectedItemIds.add(item.id);
                } else {
                    this.selectedItemIds.delete(item.id);
                }
                if (item.children && item.children.length > 0) {
                    selectAllItems(item.children);
                }
            });
        };
        selectAllItems(this.items);
        this.emitSelectionChange();
    }

    /**
     * Collect all selected row data and emit to the parent component
     */
    private emitSelectionChange(): void {
        const selectedRows: any[] = [];
        const collectSelectedRows = (items: GanttItem[]) => {
            items.forEach(item => {
                if (this.selectedItemIds.has(item.id) && item.origin) {
                    selectedRows.push(item.origin);
                }
                if (item.children && item.children.length > 0) {
                    collectSelectedRows(item.children);
                }
            });
        };
        collectSelectedRows(this.items);
        this.onSelectionChange.emit(selectedRows);
    }

    clearSelection() {
        this.selectedItemIds.clear();
        this.emitSelectionChange();
    }

    ngOnChanges(changes: SimpleChanges): void {
        if (changes['data']) {
            this.loadLinks();
            // clear selection state when data changes
            this.selectedItemIds.clear();
            this.emitSelectionChange();
        }
    }

    // predecessors are not part of the list rows, so they are fetched for the rows on screen
    private loadLinks() {
        const pks = (this.data || []).map(row => row[this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol]).filter(pk => pk != null);
        if (!this.vis.ganttView.dependencyField || !pks.length) {
            this.links = {};
            this.convertDataToGanttItems();
            return;
        }
        this.dataService.ganttLinks(this.eruptBuildModel.eruptModel.eruptName, this.vis.code, pks).subscribe(res => {
            this.links = res.data || {};
            this.convertDataToGanttItems();
        });
    }

    scrollToToday(): void {
        if (this.ganttComponent) {
            this.ganttComponent.scrollToToday();
            // this.ganttComponent.scrollToDate(new Date().getTime());
        }
    }

    scrollToDate(item: GanttItem): void {
        if (this.ganttComponent) {
            this.ganttComponent.scrollToDate(item.start || item.end);
        }
    }

    onViewChange() {
        this.convertDataToGanttItems();
        setTimeout(() => {
            this.scrollToToday();
        }, 100)
    }

    getEruptField(field: string): EruptField {
        return this.eruptBuildModel.eruptModel.eruptFieldModelMap.get(field).eruptFieldJson;
    }

    // a choice shows its label, a switch its own texts, an empty value the unset group
    private groupTitle(field: string, value: any): string {
        if (value == null || value === '') return this.i18n.fanyi('group.unset');
        const model = this.eruptBuildModel.eruptModel.eruptFieldModelMap.get(field);
        const label = model?.choiceMap?.get(String(value))?.label;
        if (label != null) return label;
        const bool = model?.eruptFieldJson.edit?.boolType;
        if (typeof value === 'boolean' && bool) return value ? bool.trueText : bool.falseText;
        return String(value);
    }

    private convertDataToGanttItems(): void {
        if (!this.data || !this.data.length) {
            this.items = [];
            return;
        }
        const ganttView = this.vis.ganttView;
        if (ganttView.groupField) {
            ganttView.groupField = groupKey(this.eruptBuildModel.eruptModel, ganttView.groupField);
            for (let d of this.data) {
                let group = this.groups.find(g => g.id == d[ganttView.groupField]);
                if (!group) {
                    group = {
                        id: d[ganttView.groupField],
                        title: this.groupTitle(ganttView.groupField, d[ganttView.groupField]),
                    }
                    this.groups.push(group);
                }
            }
        } else {
            this.groups = []
        }
        const startDateField = ganttView.startDateField;
        const endDateField = ganttView.endDateField;
        const primaryKeyCol = this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
        const itemMap = new Map<string, GanttItem>();
        const allItems: GanttItem[] = [];

        this.data.forEach((row, index) => {
            const id = String(row[primaryKeyCol] || index);
            const start = this.parseDate(row[startDateField]);
            const end = this.parseDate(row[endDateField]);
            const item: GanttItem = {
                id: id,
                title: id,
                start: start,
                end: end,
                origin: row,
                type: GanttItemType.bar,
            };
            if (ganttView.colorField && row[ganttView.colorField]) {
                item.color = row[ganttView.colorField];
            }
            if (ganttView.progressField) {
                item.progress = row[ganttView.progressField] ? Number(row[ganttView.progressField] / 100.0) : 0;
            }
            if (ganttView.groupField) {
                item.group_id = row[ganttView.groupField];
            }
            if (this.isMilestone(row)) {
                // a diamond on the start date: a zero-length bar whose own paint is hidden, see the #bar template
                item.end = item.start;
                item.draggable = false;
                item.progress = undefined;
                item.color = "transparent";
            }
            if (row) {
                Object.keys(row).forEach(key => {
                    if (this.eruptBuildModel.eruptModel.eruptFieldModelMap
                        .get(key)?.eruptFieldJson.edit.type == EditType.DATE) {
                        row[key] = new Date(row[key]).toLocaleString();
                    }
                })
            }
            itemMap.set(id, item);
            allItems.push(item);
        });
        // the library draws a link from an item to the ids it lists, so every predecessor lists its successors
        Object.keys(this.links).forEach(id => this.links[id].forEach(pre => {
            const predecessor = itemMap.get(String(pre));
            if (predecessor && itemMap.has(id)) (predecessor.links || (predecessor.links = [])).push(id);
        }));
        let pidField = ganttView.pidField;
        if (pidField) {
            pidField = pidField.replace(/\./g, '_');
            const rootItems: GanttItem[] = [];
            allItems.forEach(item => {
                const row = this.data.find(r => String(r[primaryKeyCol]) === item.id);
                if (row && row[pidField]) {
                    const parentId = String(row[pidField]);
                    const parent = itemMap.get(parentId);
                    if (parent) {
                        if (!parent.children) {
                            parent.children = [];
                            parent.expandable = true;
                            parent.expanded = true;
                        }
                        parent.children.push(item);
                    } else {
                        rootItems.push(item);
                    }
                } else {
                    rootItems.push(item);
                }
            });
            this.items = rootItems;
            // calculate the maximum tree depth and update the column width
            const maxDepth = this.calculateMaxDepth(rootItems);
            this.editColumnWidth = (90 + maxDepth * 20);
        } else {
            this.items = allItems;
            this.editColumnWidth = 90;
        }
    }

    /**
     * Calculate the maximum tree depth
     * @param items array of Gantt chart items
     * @param currentDepth current depth (starting from 1)
     * @returns maximum depth
     */
    private calculateMaxDepth(items: GanttItem[], currentDepth: number = 1): number {
        if (!items || items.length === 0) {
            return currentDepth - 1;
        }
        let maxDepth = currentDepth;
        items.forEach(item => {
            if (item.children && item.children.length > 0) {
                const childDepth = this.calculateMaxDepth(item.children, currentDepth + 1);
                maxDepth = Math.max(maxDepth, childDepth);
            }
        });
        return maxDepth;
    }

    private parseDate(dateValue: any): number {
        return toDate(dateValue)?.getTime() ?? null;
    }

    protected readonly FieldVisibility = FieldVisibility;
    protected readonly SelectMode = SelectMode;
}
