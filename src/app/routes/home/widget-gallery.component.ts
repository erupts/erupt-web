import {Component, EventEmitter, Input, OnInit, Output} from "@angular/core";
import {I18NService} from "@core";
import {DataConfig, DataShow, hueAt, madeOf, optionsOf, painted, Placed, REFRESH, sizeOf, Widget, WidgetKind} from "@shared/model/widget.model";
import {DataService} from "@shared/service/data.service";
import {HomeShell} from "./home-shell.service";

// a widget as it can be added: a business table can be as a number and as a list, a module's own tile as each it can be made of
export interface Pick {
    key: string;
    name: string;
    widget: Widget;
    config?: any;
}

// tables a search shows tiles of, a few at a time
const FOUND = 5;

// the tables shown unasked, where the user was last
const RECENT = 3;

// the tiles a module can make, or has of one source, that are shown unasked
const SHOWN = 2;

// what a module lists together (EruptWidget.group), all of it under no name where it tells nothing apart
interface Part {
    of: string;
    picks: Pick[];
}

/**
 * Every widget the user may place, drawn as it will look with their own data.
 */
@Component({
    selector: "widget-gallery",
    standalone: false,
    templateUrl: "./widget-gallery.component.html",
    styleUrl: "./widget-gallery.component.less"
})
export class WidgetGalleryComponent implements OnInit {

    @Input() widgets: Widget[];

    // what is on the page already
    @Input() tiles: Placed[];

    @Output() add = new EventEmitter<Pick>();

    @Output() lifted = new EventEmitter<{ pick: Pick, event: DragEvent }>();

    @Output() dragEnd = new EventEmitter<void>();

    // of the whole page
    @Input() refresh: number;

    @Output() refreshChange = new EventEmitter<number>();

    refreshes = REFRESH;

    // by module, narrowed to what the search box holds
    groups: { module: string, name: string, desc?: string, notes: string[], more: boolean, parts: Part[] }[] = [];

    // the parts opened to all they hold
    open = new Set<string>();

    keyword = "";

    sizeOf = sizeOf;

    painted = painted;

    hueAt = hueAt;

    // the module shown, null for all of them
    tab: string = null;

    // the tables a tile can be made of, by the names of their menus: where the user has been comes first
    private tables: { erupt: string, name: string }[] = [];

    constructor(private home: HomeShell, private i18n: I18NService, private dataService: DataService) {
    }

    ngOnInit() {
        this.search();
        this.dataService.widgetTables().subscribe(({data}) => {
            const recent = this.home.recent().map(it => it.menu), rank = (erupt: string) => (recent.indexOf(this.home.of(erupt)) + 1) || Infinity;
            this.tables = data.filter(it => this.home.of(it)).sort((a, b) => rank(a) - rank(b) || 0).map(erupt => ({erupt, name: this.home.of(erupt).text}));
            this.search(this.keyword);
        });
    }

    search(keyword = "") {
        this.keyword = keyword;
        const word = keyword.trim().toLowerCase(), found = (text: string) => text.toLowerCase().includes(word);
        this.groups = [...new Set(this.widgets.map(it => it.module))].map(module => {
            const key = "home.widget.module." + module, name = this.i18n.fanyi(key);
            const own = this.widgets.filter(it => it.module === module), picks = own.flatMap(widget => {
                if (widget.kind === WidgetKind.DATA) {
                    return this.tables.filter(it => found(it.name) || found(widget.name)).slice(0, word ? FOUND : RECENT).flatMap(it => this.made(widget, it.erupt));
                }
                const field = madeOf(widget), named = found(widget.name + widget.desc + (widget.group ?? ""));
                return field ? optionsOf(field).filter(it => !it.disable && (named || found(it.label))).slice(0, word ? FOUND : SHOWN)
                    .map(it => ({key: widget.code + it.value, name: it.label, widget, config: {[field.fieldName]: it.value}})) : named ? [{key: widget.code, name: widget.name, widget}] : [];
            });
            // what cannot be placed yet says what helps
            const notes = own.flatMap(it => optionsOf(madeOf(it))).filter(it => it.disable && found(it.label)).map(it => it.label);
            // a module this sheet has no name for goes by its own
            return {module, name: name === key ? module : name, desc: picks[0]?.config ? picks[0].widget.desc : null, notes,
                more: !word && this.tables.length > RECENT && own.some(it => it.kind === WidgetKind.DATA),
                parts: [...new Set(picks.map(it => it.widget.group))].map(of => ({of, picks: picks.filter(it => it.widget.group === of)}))};
        }).filter(it => it.parts.length || it.notes.length);
        this.groups.some(it => it.module === this.tab) || (this.tab = null);
    }

    shown({of, picks}: Part): Pick[] {
        return of && !this.open.has(of) ? picks.slice(0, SHOWN) : picks;
    }

    private made(widget: Widget, erupt: string): Pick[] {
        return Object.values(DataShow).map(show => ({
            key: erupt + show, name: this.i18n.fanyi("home.widget.show." + show), widget, config: {erupt, show, filters: [], rows: 5}
        }));
    }

    count({widget, config}: Pick): number {
        const {filters, rows, ...own} = config ?? {};
        return this.tiles.filter(it => it.code === widget.code && Object.entries(own).every(([key, value]) => it.config?.[key] === value)).length;
    }

    full(pick: Pick): boolean {
        return pick.widget.once && this.count(pick) > 0;
    }

    said(count: number): string {
        return this.i18n.fanyi("home.widget.placed").replace("{n}", String(count));
    }

}
