import {Component, EventEmitter, Input, Output} from "@angular/core";
import {NzModalService} from "ng-zorro-antd/modal";
import {DataService} from "@shared/service/data.service";
import {I18NService} from "@core";
import {TableView, TableViewConfig} from "../../model/table-view.model";
import {EruptModel, VisType} from "../../model/erupt.model";
import {LAYOUT_TYPES, layoutComplete, LayoutSetting, layoutType, newLayout, SettingKind, settingFields, VisLayout} from "./table-layout";

/**
 * The views saved over a table, in a menu on its toolbar: the shared ones, then the user's own. Picking
 * one lays it over the table; what the user changes afterwards is theirs until they save it over the
 * view (its creator or a super admin) or as a new one.
 */
@Component({
    standalone: false,
    selector: "table-views",
    templateUrl: "./table-views.component.html",
    styleUrls: ["./table-views.component.less"]
})
export class TableViewsComponent {

    @Input() eruptName: string;

    @Input() views: TableView[] = [];

    @Input() active: TableView | null = null;

    // the table no longer is as the active view left it
    @Input() modified: boolean = false;

    // the table as it is now, to be saved
    @Input() snapshot: () => TableViewConfig;

    @Input() eruptModel: EruptModel;

    // a view may carry a layout of its own (not for a model of an erupt-cloud node)
    @Input() layoutable: boolean = false;

    @Output() viewsChange = new EventEmitter<TableView[]>();

    // a view to lay over the table, null for the table as the model declares it
    @Output() pick = new EventEmitter<TableView | null>();

    // the dialog that names a view
    editing: { id?: number | string, name: string, shared: boolean, config?: TableViewConfig, layout: VisLayout | null } | null = null;

    readonly layoutTypes = LAYOUT_TYPES;

    readonly SettingKind = SettingKind;

    // the fields each setting of the layout being edited may name, worked out once per type picked
    private fieldCache = new Map<LayoutSetting, { name: string, title: string }[]>();

    saving: boolean = false;

    constructor(private dataService: DataService, private modal: NzModalService, public i18n: I18NService) {
    }

    get shared(): TableView[] {
        return this.views.filter(v => v.shared);
    }

    get own(): TableView[] {
        return this.views.filter(v => !v.shared);
    }

    choose(view: TableView | null) {
        this.pick.emit(view);
    }

    saveAs() {
        const config = this.snapshot();
        this.editing = {name: "", shared: false, config, layout: this.copy(config.layout)};
    }

    rename() {
        const config = this.active.config;
        this.editing = {id: this.active.id, name: this.active.name, shared: this.active.shared, config, layout: this.copy(config?.layout)};
    }

    private copy(layout: VisLayout | null | undefined): VisLayout | null {
        return layout ? JSON.parse(JSON.stringify(layout)) : null;
    }

    get layoutDef() {
        return this.editing?.layout ? layoutType(this.editing.layout.type) : null;
    }

    pickLayout(type: VisType | null) {
        this.editing.layout = type ? newLayout(type) : null;
    }

    fieldsOf(setting: LayoutSetting) {
        if (!this.fieldCache.has(setting)) this.fieldCache.set(setting, settingFields(this.eruptModel, setting));
        return this.fieldCache.get(setting);
    }

    get complete(): boolean {
        return !!this.editing?.name?.trim() && layoutComplete(this.editing.layout);
    }

    // the table as it is now, over the active view
    saveOver() {
        const view = this.active;
        this.saving = true;
        this.dataService.tableViewUpdate(this.eruptName, view.id, {name: view.name, shared: view.shared, config: this.snapshot()})
            .subscribe({next: res => this.saved(res), error: () => this.saving = false});
    }

    submit() {
        const e = this.editing;
        if (!this.complete) return;
        const config: TableViewConfig = {...e.config, layout: e.layout ?? undefined};
        if (!config.layout) delete config.layout;
        const input = {name: e.name.trim(), shared: e.shared, config};
        this.saving = true;
        (e.id == null ? this.dataService.tableViewAdd(this.eruptName, input) : this.dataService.tableViewUpdate(this.eruptName, e.id, input))
            .subscribe({next: res => this.saved(res), error: () => this.saving = false});
    }

    private saved(res: { success: boolean, data: TableView }) {
        this.saving = false;
        if (!res.success) return;
        this.editing = null;
        const view = res.data;
        const known = this.views.some(v => v.id === view.id);
        // shared views first, then the user's own: a view that changes side moves with it
        const views = known ? this.views.map(v => v.id === view.id ? view : v) : [...this.views, view];
        this.viewsChange.emit([...views.filter(v => v.shared), ...views.filter(v => !v.shared)]);
        this.pick.emit(view);
    }

    remove() {
        const view = this.active;
        this.modal.confirm({
            nzTitle: this.i18n.fanyi("table.view.delete_hint"),
            nzContent: view.name,
            nzOkDanger: true,
            nzOnOk: () => new Promise<void>(resolve => this.dataService.tableViewDelete(this.eruptName, view.id).subscribe({
                next: res => {
                    resolve();
                    if (!res.success) return;
                    this.viewsChange.emit(this.views.filter(v => v.id !== view.id));
                    this.pick.emit(null);
                },
                error: () => resolve()
            }))
        });
    }

}
