import {Component, DoCheck, Input, OnDestroy, OnInit} from "@angular/core";
import {Subscription} from "rxjs";
import {MenuService} from "@delon/theme";
import {DataConfig, DataFilter, DataShow, Widget} from "@shared/model/widget.model";
import {DataService} from "@shared/service/data.service";
import {refusedNumber} from "../../util/number-limit";
import {DataHandlerService} from "../../service/data-handler.service";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {EruptFieldModel, Statistic} from "../../model/erupt-field.model";
import {EruptModel} from "../../model/erupt.model";
import {DateEnum, EditType, ViewType} from "../../model/erupt.enum";
import {QueryExpression} from "../../model/erupt.vo";
import {colRules} from "@shared/model/util.model";

// what a cell of a tile has room for (DataWidget.DRAWN)
const DRAWN = [ViewType.TEXT, ViewType.SAFE_TEXT, ViewType.NUMBER, ViewType.PROGRESS, ViewType.DATE, ViewType.DATE_TIME, ViewType.BOOLEAN];

// written for a program to read: not among the columns a list starts with (DataWidget.CODED)
const CODED = [EditType.CODE_EDITOR, EditType.KEY_VALUE];

// how many columns a list starts with (DataWidget.COLUMNS)
const COLUMNS = 4;

/**
 * The settings a widget has of its own: the form its class declares, or for business data a table with the search
 * bar of the table's own page. What is filled in is handed on a moment after it stops changing.
 */
@Component({
    standalone: false,
    selector: "widget-form",
    templateUrl: "./widget-form.component.html",
    styleUrl: "./widget-form.component.less"
})
export class WidgetFormComponent implements OnInit, DoCheck, OnDestroy {

    @Input() widget: Widget;

    // as the tile holds it when the form opens; from then on the form is what counts
    @Input() config: any;

    @Input() changed: (config: any) => void;

    show = DataShow;

    shows = Object.values(DataShow);

    rows = [3, 4, 5, 6, 10];

    spans = [1, 7, 30];

    // one under another: the panel is as narrow as a phone on any screen
    col = colRules[1];

    // the form of a widget that declares one
    build: EruptBuildModel;

    data: DataConfig;

    tables: { value: string, label: string }[] = [];

    // the table chosen, its search bar without the dates, which are asked for in days here
    model: EruptModel;

    dates: { field: EruptFieldModel, days: number | null }[] = [];

    totals: { value: string, label: string }[] = [];

    columns: { value: string, label: string }[] = [];

    // the columns shown while none are picked
    first: string[] = [];

    private last: string;

    private pending: number;

    private asked: Subscription;

    constructor(private dataHandler: DataHandlerService, private dataService: DataService, private menuService: MenuService) {
    }

    ngOnInit() {
        if (this.widget.form) {
            const build: EruptBuildModel = structuredClone(this.widget.form);
            this.dataHandler.initErupt(build);
            this.dataHandler.loadEruptDefaultValue(build);
            // what the tile holds nothing for stays as the form starts
            this.dataHandler.objectToEruptValue({...this.dataHandler.eruptValueToObject(build), ...this.config}, build);
            this.build = build;
            return this.settle();
        }
        this.data = structuredClone(this.config);
        this.dataService.widgetTables().subscribe(({data}) => {
            const names = new Map<string, string>();
            this.menuService.visit(this.menuService.menus, it => {
                if (!it.link || it.children?.length) return;
                // a menu of one of a table's views names the table only where no other does
                const [path, query] = it.link.split("?"), table = path.split("/").pop().toLowerCase();
                query && names.has(table) || names.set(table, it.text);
            });
            this.tables = data.filter(it => names.has(it.toLowerCase())).map(value => ({value, label: names.get(value.toLowerCase())}));
        });
        this.data.erupt && this.open(this.data.filters);
    }

    // another table has other columns and conditions
    pick(erupt: string) {
        Object.assign(this.data, {erupt, total: null, columns: null, filters: []});
        this.open([]);
    }

    get table(): string {
        return this.tables.find(it => it.value === this.data.erupt)?.label;
    }

    private open(filters: DataFilter[]) {
        this.model = null;
        this.asked?.unsubscribe();
        this.asked = this.dataService.getEruptBuild(this.data.erupt).subscribe(eb => {
            this.dataHandler.initErupt(eb);
            const model = eb.eruptModel;
            this.dates = [];
            for (const field of model.eruptFieldModels) {
                const {search, type, dateType} = field.eruptFieldJson.edit ?? {};
                if (!search?.value) continue;
                // the header scope decides a bound field, so it is not asked here too
                if (eb.scope?.bind.includes(field.fieldName)) {
                    search.value = false;
                } else if (type === EditType.DATE && [DateEnum.DATE, DateEnum.DATE_TIME].includes(dateType.type)
                    && !(search.lockOperator && search.operator !== QueryExpression.RANGE)) {
                    search.value = false;
                    this.dates.push({field, days: filters.find(it => it.key === field.fieldName)?.days ?? null});
                }
            }
            this.dataHandler.emptyEruptValue({eruptModel: model}, true);
            this.dataHandler.initSearchOperators(model);
            this.dataHandler.applySearchState(model, Object.fromEntries(filters.filter(it => it.state).map(it => [it.key, it.state])));
            const views = model.eruptFieldModels.flatMap(field => (field.eruptFieldJson.views ?? []).filter(it => DRAWN.includes(it.type))
                .map(it => ({value: field.fieldName + (it.column ? "_" + it.column.replace(/\./g, "_") : ""), label: it.title, show: it.show && !CODED.includes(field.eruptFieldJson.edit?.type), statistic: it.statistic})));
            this.columns = views;
            this.first = views.filter(it => it.show).slice(0, COLUMNS).map(it => it.value);
            this.totals = views.filter(it => it.statistic && it.statistic !== Statistic.NONE);
            this.model = model;
            this.settle();
        });
    }

    choose(columns: string[]) {
        this.data.columns = columns.length ? columns : null;
    }

    private read(): any {
        if (this.build) return this.dataHandler.eruptValueToObject(this.build);
        const state = this.dataHandler.searchState(this.model) ?? {};
        return {
            ...this.data,
            filters: [
                ...this.dataHandler.buildSearchConditions(this.model).map(({key, expression, value}) => ({key, expression, value, state: state[key]})),
                ...this.dates.filter(it => it.days).map(({field, days}) => ({key: field.fieldName, days}))
            ]
        };
    }

    // what the form holds as it opens is what the tile shows already, unless a table was just picked
    private settle() {
        const now = JSON.stringify(this.read());
        if (this.data && this.data.erupt !== this.config?.erupt) this.hand();
        this.last = now;
    }

    ngDoCheck() {
        if (this.last === undefined || this.data && !this.model) return;
        const now = JSON.stringify(this.read());
        if (now !== this.last) {
            this.last = now;
            clearTimeout(this.pending);
            this.pending = window.setTimeout(() => this.hand(), 400);
        }
    }

    private hand() {
        // a number out of its limits waits under its remark, the tile keeps the last good one
        if (this.build && refusedNumber(this.build)) return;
        this.config = this.read();
        this.changed(this.config);
    }

    // a change made just before it is closed still counts: what is pending is let through
    ngOnDestroy() {
        this.asked?.unsubscribe();
    }

}
