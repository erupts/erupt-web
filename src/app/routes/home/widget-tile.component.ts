import {Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges, Type} from "@angular/core";
import {Router} from "@angular/router";
import {SettingsService} from "@delon/theme";
import {addDays, endOfDay, isSameDay, isSameYear, startOfDay} from "date-fns";
import {fromEvent, merge, Subscription} from "rxjs";
import {I18NService} from "@core";
import {EruptAppData} from "@shared/model/erupt-app.model";
import {DataAnswer, DataConfig, DataShow, ShellWidget, Widget, WidgetClock, WidgetHue, WidgetKind, WidgetListing, WidgetRow, WidgetStat} from "@shared/model/widget.model";
import {Userinfo} from "@shared/model/user.model";
import {DataService} from "@shared/service/data.service";
import {UtilsService} from "@shared/service/utils.service";
import {R, Status} from "../../build/erupt/model/erupt-api.model";
import {ViewType} from "../../build/erupt/model/erupt.enum";
import {QueryExpression} from "../../build/erupt/model/erupt.vo";
import {HomeShell} from "./home-shell.service";
import {WidgetLoader} from "./widget-loader.service";

// how a tile is drawn
enum Look {
    GREETING,
    NUMBER,
    BARS,
    SHORTCUTS,
    LINKS,
    LIST,
    TABLE,
    FRAME,
    MODULE
}

// what draws the tiles of a module (WidgetKind.MODULE), given their data; loaded with the first of them
const MODULES: { [module: string]: () => Promise<Type<unknown>> } = {
    insight: () => import("../../build/insight/insight.module").then(m => m.ModuleTile),
    cube: () => import("../../build/cube/cube-report.module").then(m => m.ModuleTile)
};

// the hour each greeting ends at
const HELLO: [number, string][] = [[5, "home.night"], [11, "home.morning"], [13, "home.noon"], [18, "home.afternoon"], [23, "home.evening"], [24, "home.night"]];

// up to this many pixels high a tile has room for a number and no more
const SMALL = 130;

// px, of the cells of a grid of icons (.links): the narrowest, how high, and the gaps between them
const LINK = {width: 96, height: 66, column: 8, row: 16};

const DAY = 86400000;

// the color of the numbers of a module; the others are indigo
const MODULE_HUES: { [module: string]: WidgetHue } = {
    upms: WidgetHue.TEAL, notice: WidgetHue.PINK, job: WidgetHue.AMBER, monitor: WidgetHue.SKY, feedback: WidgetHue.AMBER, tenant: WidgetHue.VIOLET
};

// what runs out within this many days is to be looked into
const SOON = 7;

/**
 * One tile: asks for its own data while it is in sight, and draws it for the size it has.
 */
@Component({
    selector: "widget-tile",
    standalone: false,
    templateUrl: "./widget-tile.component.html",
    styleUrl: "./widget-tile.component.less"
})
export class WidgetTileComponent implements OnInit, OnChanges, OnDestroy {

    @Input() widget: Widget;

    @Input() config: any;

    // null for the one it gives itself
    @Input() title: string;

    // whether who looks at it may set it up
    @Input() mends = false;

    // in the list of widgets to add, or on a page being arranged: it is looked at, not used
    @Input() still = false;

    @Input() preview = false;

    // the id of a tile of the home page that is not the user's to see elsewhere: the pages it is about are not theirs to open
    @Input() given: string;

    // of a number card, null for the widget's own
    @Input() icon: string;

    @Input() hue: WidgetHue;

    // the name it gives itself, once its data tells
    @Output() named = new EventEmitter<string>();

    @Output() setup = new EventEmitter<void>();

    look = Look;

    kind = WidgetKind;

    shell = ShellWidget;

    type = ViewType;

    data: any;

    // when the data is from
    at: Date;

    // the last refresh did not make it: the data is older than it should be
    stale = false;

    // why there is nothing to show
    failed: string;

    // its settings are why: asking again brings the same
    refused = false;

    // what draws the tiles of the module, once it is loaded
    part: Type<unknown>;

    small = false;

    // how many icons fit whole
    private fit = Infinity;

    hello = HELLO.find(([hour]) => new Date().getHours() < hour)[1];

    // between the greeting and the name, as the welcome page has it
    comma: string;

    today: string;

    private seen = false;

    // to be asked for as soon as it is looked at
    private due = true;

    // set up otherwise since the data came: what it shows answers another question
    private changed = false;

    private job: Subscription;

    private wakes: Subscription;

    private sight: IntersectionObserver;

    private sizes: ResizeObserver;

    constructor(public settings: SettingsService,
                private home: HomeShell,
                private loader: WidgetLoader,
                private router: Router,
                private i18n: I18NService,
                private dataService: DataService,
                private utilsService: UtilsService,
                private host: ElementRef<HTMLElement>) {
    }

    ngOnInit() {
        this.comma = {zh: "，", ja: "、"}[this.i18n.currentLang.slice(0, 2)] ?? ", ";
        this.today = new Date().toLocaleDateString(this.i18n.currentLang, {year: "numeric", month: "long", day: "numeric", weekday: "long"});
        this.wakes = merge(fromEvent(document, "visibilitychange"), this.home.change).subscribe(() => {
            this.due ||= this.widget.kind === WidgetKind.SHELL;
            this.wake();
        });
        this.preview || this.wakes.add(this.loader.reload.subscribe(() => {
            this.due = true;
            this.wake();
        }));
        this.sight = new IntersectionObserver(seen => {
            this.seen = seen[seen.length - 1].isIntersecting;
            this.wake();
        });
        this.sight.observe(this.host.nativeElement);
        this.measure(this.host.nativeElement.clientWidth, this.host.nativeElement.clientHeight);
        this.sizes = new ResizeObserver(([{contentRect: {width, height}}]) => this.measure(width, height));
        this.sizes.observe(this.host.nativeElement);
        this.widget.kind === WidgetKind.MODULE && MODULES[this.widget.module]?.().then(it => this.part = it);
    }

    ngOnChanges({config}: SimpleChanges) {
        if (config && !config.firstChange) {
            this.changed = this.due = true;
            this.wake();
        }
    }

    private measure(width: number, height: number) {
        this.small = height <= SMALL;
        // less the head and what the body and the grid keep free around the icons
        const across = Math.floor((width - 32 + LINK.column) / (LINK.width + LINK.column)), down = Math.floor((height - 76 + LINK.row) / (LINK.height + LINK.row));
        this.fit = Math.max(2, across * Math.max(1, down));
    }

    // whole rows of icons; the last place leads to the page that has them all
    get links(): { rows: WidgetRow[], more: boolean } {
        const {rows} = this, more = !!this.page && rows.length > this.fit;
        return {rows: more ? rows.slice(0, this.fit - 1) : rows, more};
    }

    private wake() {
        if (this.due && this.seen && !document.hidden && !this.loader.stopped) this.load();
    }

    get shape(): Look {
        const {code, kind} = this.widget;
        switch (kind) {
            case WidgetKind.MODULE:
                return Look.MODULE;
            case WidgetKind.FRAME:
                return Look.FRAME;
            case WidgetKind.LIST:
                return this.small && this.widget.size.minRows <= 2 ? Look.NUMBER : Look.LIST;
            case WidgetKind.LINKS:
                return Look.LINKS;
            case WidgetKind.DATA:
                return (this.config as DataConfig)?.show === DataShow.LIST ? Look.TABLE : Look.NUMBER;
            case WidgetKind.STAT:
                return this.small ? Look.NUMBER : Look.BARS;
        }
        return code === ShellWidget.GREETING ? Look.GREETING : code === ShellWidget.SHORTCUTS ? Look.SHORTCUTS : code === ShellWidget.RECENT ? Look.LIST : Look.NUMBER;
    }

    get name(): string {
        return this.title || this.auto;
    }

    // what a table's tile shows says what it is called: today · open · orders
    private get auto(): string {
        if (this.widget.kind !== WidgetKind.DATA) return this.data?.name ?? this.widget.name;
        const answer = this.data as DataAnswer;
        if (!answer) return this.table;
        return [this.period(answer.days), ...answer.where, this.table, answer.total].filter(it => it).join(" · ");
    }

    // as its menu calls it
    get table(): string {
        return this.home.of((this.config as DataConfig)?.erupt)?.text ?? this.data?.name ?? this.widget.name;
    }

    private period(days: number): string {
        return !days ? null : days === 1 ? this.i18n.fanyi("global.today") : this.said("home.widget.days", {n: days});
    }

    said(key: string, values: { [name: string]: any }): string {
        return Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, value), this.i18n.fanyi(key));
    }

    load() {
        this.due = false;
        this.failed = null;
        const {code, kind} = this.widget;
        this.job?.unsubscribe();
        if (kind === WidgetKind.SHELL) return this.draw(code);
        this.job = this.loader.load(code, this.config, this.given).subscribe({
            next: res => res.success === false ? this.fail(res) : this.show(kind === WidgetKind.FRAME ? this.home.frameUrl(res.data) : res.data),
            error: () => this.fail()
        });
    }

    private show(data: any) {
        this.data = data;
        this.at = new Date();
        this.stale = this.changed = false;
        this.named.emit(this.auto);
    }

    // a refresh that fails keeps what the tile shows and says how old it is
    private fail(res?: R<any>) {
        this.stale = this.data !== undefined && !this.changed;
        if (!this.stale) {
            this.data = undefined;
            this.refused = res?.status === Status.WARNING;
            this.failed = res?.message || this.i18n.fanyi("home.widget.failed");
        }
    }

    // the tiles filled from what the shell holds: the menus, and what this browser remembers of them
    private draw(code: string) {
        switch (code) {
            case ShellWidget.MENUS:
                return this.show([{value: this.home.leaves.length}]);
            case ShellWidget.RECENT:
                return this.show(this.home.recent().map(it => ({...this.home.row(it.menu), time: it.at})));
            case ShellWidget.SHORTCUTS:
                return this.show(this.home.pinned().map(it => this.home.row(it)));
            case ShellWidget.SECURITY:
                this.job = this.dataService.userinfo().subscribe(user => this.show([this.security(user)]));
        }
    }

    // days since the password changed; a warning when that is long ago or never, or MFA is offered and not bound
    private security(user: Userinfo): WidgetStat {
        const days = user.pwdChangedTime ? Math.max(0, Math.floor((Date.now() - Date.parse(user.pwdChangedTime)) / DAY)) : null;
        const mfa = !!EruptAppData.get().mfa?.enable && !this.utilsService.isTenantToken();
        const notes = [days == null ? "home.pwd_unchanged" : "home.pwd_changed", ...(mfa ? [user.mfaBound ? "home.mfa_on" : "home.mfa_off"] : [])];
        return {
            // a password never changed says so in place of the days
            value: days ?? this.i18n.fanyi(notes[0]),
            unit: days == null ? null : this.i18n.fanyi("home.days_ago"),
            label: notes.slice(days == null ? 1 : 0).map(it => this.i18n.fanyi(it)).join(" · "),
            warn: days == null || days > 90 || (mfa && !user.mfaBound)
        };
    }

    // ---------- what is said beside a number ----------

    // the number of a tile with room for one, and what else there is to say in a word
    get number(): { value: any, unit?: string, move?: string, note?: string, warn?: boolean, percent?: number } {
        if (this.widget.kind === WidgetKind.DATA) {
            const {value, before, days} = this.data as DataAnswer, more = value - before;
            return {
                value: value == null ? this.i18n.fanyi("home.widget.unknown") : this.count(value),
                // which way it went, not whether that is good
                move: before == null || value == null || !more ? null : `${more > 0 ? "▲" : "▼"} ${this.count(Math.abs(more))}`,
                note: before == null ? null : days === 1 ? this.said("home.widget.yesterday", {v: this.count(before)}) : this.said("home.widget.before", {n: days, v: this.count(before)})
            };
        }
        if (this.widget.kind === WidgetKind.LIST) {
            const {total, since, note} = this.data as WidgetListing, waited = Date.now() - since;
            return {value: this.count(total), note: note ?? (since ? this.said("home.widget.longest", {t: this.lasting(waited)}) : null), warn: !note && !!since && waited >= DAY};
        }
        const [first, ...rest] = this.data as WidgetStat[];
        // a unit written into the number stands beside it
        const [, digits, mark] = /^(-?\d[\d.,]*)\s*([^\d\s/]+)$/.exec(first?.value) ?? [];
        return {
            value: this.count(digits ?? first?.value), unit: mark ?? first?.unit, warn: first?.warn, percent: first?.percent,
            note: [first?.label, ...rest.map(it => `${it.label} ${it.value}`)].filter(it => it && it !== this.name).join(" · ")
        };
    }

    // a number may come as text: it is grouped all the same
    count(value: any): string {
        return typeof value === "number" || /^-?\d+(\.\d+)?$/.test(value) ? new Intl.NumberFormat(this.i18n.currentLang, {maximumFractionDigits: 2}).format(value) : value;
    }

    get sign(): string {
        return this.icon || this.home.sign(this.widget, this.config);
    }

    get color(): WidgetHue {
        return this.hue ?? MODULE_HUES[this.widget.module] ?? WidgetHue.INDIGO;
    }

    // a value said in words takes a smaller type than a number
    words(value: any): boolean {
        return typeof value === "string" && !/\d/.test(value);
    }

    // ---------- the cells of a list ----------

    get rows(): WidgetRow[] {
        return this.data.rows ?? this.data;
    }

    // how long, in the largest unit there is one of
    private lasting(ms: number): string {
        const [unit, value] = ms >= DAY ? ["day", ms / DAY] : ms >= DAY / 24 ? ["hour", ms / DAY * 24] : ["minute", Math.max(0, ms / 60000)] as [string, number];
        // a number stands apart from the Chinese beside it, as everywhere here
        return new Intl.NumberFormat(this.i18n.currentLang, {style: "unit", unit: unit as string, unitDisplay: "long", maximumFractionDigits: 0, roundingMode: "floor"} as Intl.NumberFormatOptions)
            .format(value as number).replace(/(\d)(?=[天小分])/, "$1 ");
    }

    // the time of a row, and whether it is to be looked into. A day begun counts of what is left
    clock({time, clock}: WidgetRow): { text: string, late?: boolean } {
        const past = Date.now() - +time;
        if (isNaN(past) || !clock || clock === WidgetClock.AT) return {text: this.when(time)};
        if (clock === WidgetClock.SINCE) return {text: this.said("home.widget.since", {t: this.lasting(past)}), late: past >= DAY};
        const days = Math.ceil(Math.abs(past) / DAY);
        return {text: this.said(past > 0 ? "home.widget.over" : "home.widget.left", {t: this.lasting(days * DAY)}), late: past > 0 || days <= SOON};
    }

    // as wide as the longest time of the tile, a Chinese character counted as two digits: what stands before it lines up
    get span(): number {
        return Math.max(...this.rows.map(it => it.time == null ? 0 : this.clock(it).text?.toString().replace(/[^\x00-\xff]/g, "00").length ?? 0));
    }

    // some of the rows say more than their title: the others keep the place
    get described(): boolean {
        return this.rows.some(it => it.desc != null);
    }

    // a role may mask a column: what comes is not a time then and is shown as it is
    when(time: any, day = false): string {
        const at = new Date(typeof time === "string" ? time.replace(" ", "T") : time), now = new Date();
        if (isNaN(+at)) return time;
        if (!isSameYear(at, now)) return this.i18n.datePipe.transform(at, "yyyy-MM-dd");
        return this.i18n.datePipe.transform(at, day ? "MM-dd" : isSameDay(at, now) ? "HH:mm" : "MM-dd HH:mm");
    }

    cell(value: any, type: string): string {
        if (value == null) return "";
        switch (type) {
            case ViewType.DATE:
            case ViewType.DATE_TIME:
                return this.when(value, type === ViewType.DATE);
            case ViewType.PROGRESS:
                return value + "%";
        }
        return this.count(value);
    }

    figure(type: string): boolean {
        return type === ViewType.NUMBER || type === ViewType.PROGRESS;
    }

    // ---------- where it leads ----------

    // the page its data comes from
    get page() {
        return this.home.of(this.widget.kind === WidgetKind.DATA ? (this.config as DataConfig)?.erupt : this.data?.menu ?? this.widget.menu);
    }

    // a table opens narrowed as the tile is
    toPage() {
        const state = {};
        this.widget.kind === WidgetKind.DATA && (this.config as DataConfig).filters.forEach(({key, days, state: kept}) =>
            state[key] = days ? {v: [startOfDay(addDays(new Date(), 1 - days)), endOfDay(new Date())], o: QueryExpression.RANGE} : kept);
        this.router.navigate([this.page.link], {queryParams: Object.keys(state).length ? {q: JSON.stringify(state)} : {}}).then();
    }

    // it is looked at, not used
    get rests(): boolean {
        return this.still || !!this.given;
    }

    open(path: string) {
        if (path && !this.rests) {
            path.startsWith("/") ? this.router.navigateByUrl(path).then() : window.open(path);
        }
    }

    ngOnDestroy() {
        this.job?.unsubscribe();
        this.wakes.unsubscribe();
        this.sight.disconnect();
        this.sizes.disconnect();
    }

}
