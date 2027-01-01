import {afterNextRender, ChangeDetectorRef, Component, ElementRef, HostListener, Injector, OnDestroy, OnInit, TemplateRef, ViewChild} from '@angular/core';
import {ActivatedRoute, ActivatedRouteSnapshot, Router} from "@angular/router";
import {firstValueFrom, forkJoin, Observable, of, Subscription} from "rxjs";
import {finalize} from "rxjs/operators";
import {differenceInCalendarDays, format, parseISO, subDays} from "date-fns";
import {NzMessageService} from "ng-zorro-antd/message";
import {NzModalRef, NzModalService} from "ng-zorro-antd/modal";
import {ReuseTabService} from "@delon/abc/reuse-tab";
import {I18NService} from "@core";
import {Board} from "@shared/model/widget.model";
import {DataService} from "@shared/service/data.service";
import {InsightApiService} from "../service/insight-api.service";
import {CubeOperator} from "../../cube/model/cube-query.model";
import {InsightCatalog, InsightCrowd, InsightExperiment, InsightFilter, InsightItem, InsightKept, InsightLeft, InsightMeasure, InsightQuery, InsightRights, InsightSaved, InsightStep, InsightType, PropertyType, ReasonOf, SavedCohort, SavedTag, TrendUnit} from "../model/insight.model";
import {InsightAudience} from "./insight-audience";
import {InsightCrowds} from "./insight-crowds";
import {InsightLooks} from "./insight-looks";
import {InsightPicked} from "./insight-property";
import {InsightMend} from "./insight-why";
import {asks, blank, InsightKind, InsightSetup, KINDS, nobody, PathAnchor, setupOf} from "./insight-kinds";
import {boardName, days, listed, places} from "./insight-keep";
import {chosen, complete, fill, holds, isIn, OPERATORS, sent, told, TYPES, ZONE} from "./insight-rules";

// the setup the browser keeps between visits: everything but the dates
const KEEP = "insight_source";

const DAY = "yyyy-MM-dd";

// on the address: the kept analysis to open
const SAVED = "saved";

// what is kept: what the pages share, and what each is set up with besides
interface Kept {
    source: number;
    filters: InsightFilter[];
    cohort: number;
    own: Partial<Record<InsightType, InsightSetup>>;
}

// the last week, today included, until another range is chosen on any of the pages
let lastRange: Date[];

// whether the setup was last put out of the way on any of them, until the browser reads the page anew
let lastFolded = false;

/**
 * A page of behavior analysis over an event source, which one its route says: the user picks the source, the
 * behaviors and the conditions on their properties, all by the names their curators gave them, and gets the answer
 * of erupt-insight drawn. The pages share the source, the conditions, the cohort and the dates. People can be
 * kept as a cohort, which then narrows the analyses, or sorted into the layers of a tag.
 */
@Component({
    selector: 'insight-page',
    standalone: false,
    templateUrl: './insight-page.html',
    styleUrl: './insight-page.less',
    providers: [InsightLooks, {provide: InsightCrowds, useExisting: InsightPage}]
})
export class InsightPage implements InsightCrowds, OnInit, OnDestroy {

    types = InsightType;

    anchors = Object.values(PathAnchor);

    anchor = PathAnchor;

    units = Object.values(TrendUnit);

    measures = Object.values(InsightMeasure);

    measure = InsightMeasure;

    fill = fill;

    blank = blank;

    type: InsightType;

    kind: InsightKind;

    shared: Omit<Kept, "own"> = {source: null, filters: [], cohort: null};

    setup: InsightSetup;

    // the cohort or tag on screen, one object for each time one is opened; its id is null until it is kept
    opened: { id: number } = {id: null};

    editable: InsightRights = {cohort: false, cohortDelete: false, tag: false, tagDelete: false, source: false, people: false, model: false};

    // the people looked at beside the page, and the one of them it was left for
    crowd: InsightCrowd;

    met: string;

    // the cohorts and tags being worked out again
    counting = new Set<number>();

    // the name being given to one
    naming: string;

    renamer: NzModalRef;

    range: Date[];

    // the analyses kept of this type, the one on screen, and where the user's workbenches have them
    saves: InsightSaved[] = [];

    saved: InsightSaved = null;

    boards: Board[] = [];

    // their list is open
    listed = false;

    days = days;

    // the setup the one on screen was kept with
    private clean: string;

    // the event sources; null until they are known, which is not the same as none
    catalog: InsightCatalog[];

    // the source analysed, and its properties a condition can be on
    source: InsightCatalog;

    properties: InsightItem[] = [];

    // of them, those that can be added up
    numbers: InsightItem[] = [];

    // what the user table says of people, to ask by
    asksWho: InsightItem[] = [];

    // and to split by, where the analysis can be
    attributes: InsightItem[] = [];

    loading = false;

    // the setup is out of the way of the answer
    folded = false;

    // days of events the backend lets one analysis read: the range and the days around it together
    // none until the server tells it
    maxDays = Infinity;

    // what the answer on screen was asked with, and the answer
    asked: InsightQuery;

    answer: any;

    // nobody and nothing in it
    empty = false;

    // the variants of the last answer, to choose the control from
    variants: string[] = [];

    @ViewChild("result") private result: ElementRef<HTMLElement>;

    @ViewChild("folder", {read: ElementRef}) private foldButton: ElementRef<HTMLElement>;

    @ViewChild("unfolder") private unfoldButton: ElementRef<HTMLElement>;

    @ViewChild(InsightAudience) private audience: InsightAudience;

    // the analysis under way: dropped with the page
    private running: Subscription;

    constructor(private api: InsightApiService, private injector: Injector, private modal: NzModalService, private i18n: I18NService, private reuseTab: ReuseTabService,
                private message: NzMessageService, private router: Router, private dataService: DataService, private changes: ChangeDetectorRef, route: ActivatedRoute) {
        this.type = route.snapshot.data["type"];
        this.kind = KINDS[this.type];
        const {own, ...shared} = this.kept();
        Object.assign(this.shared, shared);
        this.setup = {...setupOf(this.type), ...own?.[this.type]};
        this.range = lastRange ?? [subDays(new Date(), 6), new Date()];
        this.hours();
    }

    private kept(): Partial<Kept> {
        return JSON.parse(localStorage.getItem(KEEP) || "{}");
    }

    ngOnInit() {
        forkJoin([this.api.editable(), this.api.catalog(), this.people ? of({data: []}) : this.api.saved(this.type)]).subscribe(([{data: editable}, res, {data: saves}]) => {
            this.editable = editable;
            this.saves = saves;
            this.catalog = res.data;
            // the source the browser remembers may be gone since; with one to choose from there is nothing to choose
            const kept = res.data.some(it => it.id === this.shared.source);
            kept || (this.shared.source = res.data[0]?.id ?? null);
            this.pick(!kept);
            const id = this.linked();
            id ? this.reopen(id) : this.restore();
        });
        this.people || this.place();
        this.api.maxDays().subscribe(res => this.maxDays = res.data);
    }

    // back from the page of one of the people: the answer and who was looked at are there again
    private restore() {
        const left: InsightLeft = history.state?.left;
        if (!left || (left.asked ? this.type !== left.asked.type || this.shared.source !== left.asked.source : this.shared.source !== left.crowd.rule.source)) return;
        this.asked = left.asked;
        this.answer = left.answer;
        this.folded = lastFolded;
        if (this.people && this.opened.id !== left.opened && this.keeps.some(it => it.kept.id === left.opened)) this.open(left.opened);
        if (!left.drawer) return;
        this.crowd = left.crowd;
        this.met = left.user;
    }

    // the tab was kept, and is shown again
    _onReuseInit() {
        if (!this.catalog) return;
        this.folded = lastFolded;
        const id = this.linked();
        // kept since this page was left, maybe with a source or a cohort it does not know yet
        id ? this.refresh(() => this.relist(() => this.reopen(id))) : this.restore();
        this.people || this.place();
    }

    // ---------- the analyses kept ----------

    // the one a tile of a workbench leads here for
    private linked(): number {
        return !this.people && +this.router.parseUrl(this.router.url).queryParams[SAVED] || null;
    }

    private reopen(id: number) {
        const saved = this.saves.find(it => it.id === id);
        saved ? this.use(saved) : this.message.warning(this.i18n.fanyi("insight.saved_gone"));
        // once: the tab coming back to this address later is not to lose what was changed
        this.router.navigateByUrl(this.router.url.split("?")[0], {replaceUrl: true}).then();
    }

    private place() {
        this.dataService.boards().subscribe(({data}) => this.boards = data);
    }

    private relist(then?: () => void) {
        this.api.saved(this.type).subscribe(({data}) => {
            this.saves = data;
            this.saved = data.find(it => it.id === this.saved?.id) ?? null;
            then?.();
        });
    }

    placesOf(saved: InsightSaved): string {
        return listed(places(saved.id, this.boards).map(it => boardName(it, this.i18n)), this.i18n);
    }

    // back to how it was kept, and asked again
    use(saved: InsightSaved) {
        const {own, filters, cohort = null} = structuredClone(saved.setup);
        this.listed = false;
        this.shared = {source: saved.source, filters, cohort};
        this.setup = {...setupOf(this.type), ...own};
        this.range = [parseISO(saved.from), parseISO(saved.to)];
        this.clean = this.state;
        this.pick(false);
        this.saved = saved;
        this.answer = this.asked = null;
        // without a condition it had it would be the answer to something else
        this.changed || !this.ready ? this.message.warning(this.i18n.fanyi("insight.saved_changed")) : this.run();
    }

    get keeping(): InsightSaved["setup"] {
        return {own: this.setup, filters: this.shared.filters, cohort: this.shared.cohort};
    }

    private get state(): string {
        return JSON.stringify([this.shared.source, this.keeping, this.range?.map(it => format(it, DAY))]);
    }

    // since it was opened or kept
    get changed(): boolean {
        return !!this.saved && this.state !== this.clean;
    }

    keptAs(id: number) {
        this.clean = this.state;
        this.relist(() => this.saved = this.saves.find(it => it.id === id));
    }

    renameSaved({id, name}: InsightSaved, content: TemplateRef<void>) {
        this.ask(name, content, () => this.done(this.api.renameSaved(id, this.naming.trim()), () => this.relist()));
    }

    removeSaved(saved: InsightSaved) {
        const {id, name} = saved;
        this.modal.confirm({
            nzTitle: fill(this.i18n.fanyi("insight.remove_ask"), {name}), nzContent: this.placesOf(saved) ? this.i18n.fanyi("insight.saved_remove") : null, nzOkText: this.i18n.fanyi("global.delete"), nzOkDanger: true,
            nzOnOk: () => this.done(this.api.removeSaved(id), () => this.relist())
        });
    }

    see(crowd: InsightCrowd) {
        this.met = null;
        this.crowd = crowd.rule ? crowd : {...crowd, asked: this.asked};
    }

    // with this entry of the browser's history
    leave(crowd: InsightCrowd, user: string) {
        const left: InsightLeft = {asked: this.asked, answer: this.answer, opened: this.opened.id, crowd, drawer: crowd === this.crowd, user};
        history.replaceState({...history.state, left}, "");
        this.crowd = null;
        // now: a page the tabs keep is no longer checked once it is left, and the drawer would stay open over the next
        this.changes.detectChanges();
    }

    // the source's behaviors and properties; what the setup names and the source does not offer is let go: all of it
    // with another source, whose codes may be the same and mean something else
    pick(another: boolean) {
        this.source = this.catalog.find(it => it.id === this.shared.source);
        const {events = [], properties = [], attributes, cohorts = []} = this.source ?? {};
        this.properties = properties.filter(it => OPERATORS[it.type].length);
        this.numbers = properties.filter(it => it.type === PropertyType.NUMBER);
        this.asksWho = attributes?.filter(it => OPERATORS[it.type].length) ?? [];
        this.attributes = this.kind?.ofUser ? this.asksWho : [];
        const has = (items: InsightItem[], code: string) => !another && items.some(it => it.code === code);
        const of = (filter: InsightFilter) => filter.ofUser ? this.asksWho : this.properties, typed = (filter: InsightFilter) => of(filter).find(it => it.code === filter.field).type;
        // a text the browser remembers from before several could be chosen
        const several = (it: InsightFilter) => typed(it) === PropertyType.TEXT && [CubeOperator.EQ, CubeOperator.NEQ].includes(it.operator)
            ? {...it, operator: it.operator === CubeOperator.EQ ? CubeOperator.IN : CubeOperator.NOT_IN, value: [].concat(it.value ?? [])} : it;
        const offered = (filters: InsightFilter[]) => filters.filter(it => has(of(it), it.field)).map(several);
        this.shared.filters = offered(this.shared.filters);
        this.setup.steps.forEach(it => {
            it.filters = offered(it.filters);
            has(events, it.event) || (it.event = null);
        });
        this.setup.many.forEach(it => it.events = it.events.filter(code => has(events, code)));
        has(this.numbers, this.setup.value) || (this.setup.value = null);
        has(this.setup.groupOfUser ? this.attributes : this.properties, this.setup.group) || (this.setup.group = this.setup.control = null);
        cohorts.some(it => it.kept.id === this.shared.cohort) || (this.shared.cohort = null);
        if (another) {
            this.saved = null;
            this.answer = this.asked = null;
            this.variants = [];
            this.open(null);
        }
    }

    // people are told apart here, rather than what they did analysed
    get people(): boolean {
        return !this.kind;
    }

    get tagging(): boolean {
        return this.type === InsightType.TAG;
    }

    get keeps(): (SavedCohort | SavedTag)[] {
        return this.tagging ? this.source.tags : this.source.cohorts;
    }

    // the types of condition it is made of
    usesOf(item: SavedCohort | SavedTag) {
        const rules = "layers" in item.rule ? item.rule.layers : [item.rule];
        return TYPES.filter(([type]) => rules.some(it => holds(it, type)));
    }

    layersOf(tag: SavedCohort | SavedTag): number {
        return (tag as SavedTag).rule.layers.length;
    }

    // a cohort or tag changed and not kept is gone once something else is opened: asked first
    private mayLeave(): boolean | Promise<boolean> {
        return !this.audience?.dirty || new Promise(resolve => this.modal.confirm({
            nzTitle: this.i18n.fanyi("insight.leave"),
            nzOkText: this.i18n.fanyi("insight.leave_ok"),
            nzCancelText: this.i18n.fanyi("insight.leave_stay"),
            nzOkDanger: true,
            nzOnOk: () => resolve(true),
            nzOnCancel: () => resolve(false)
        }));
    }

    async away(go: () => void) {
        if (await this.mayLeave()) return go();
        // the choice goes back to what is still on screen
        this.shared.source = this.source.id;
    }

    // for another page: the reuse tabs may keep this one as it is
    canLeave(route: ActivatedRouteSnapshot): boolean | Promise<boolean> {
        return this.reuseTab.can(route) || this.mayLeave();
    }

    // a refresh or a closed tab asks the same, in the browser's own words
    @HostListener("window:beforeunload", ["$event"])
    unload(event: BeforeUnloadEvent) {
        this.audience?.dirty && event.preventDefault();
    }

    // a kept one to look at or change, or a new one
    open(id: number) {
        this.opened = {id};
    }

    // what was kept is offered everywhere from now on; it stays on screen as it is
    remember(id: number) {
        this.opened.id = id;
        this.refresh();
    }

    refresh(then?: () => void) {
        this.api.catalog().subscribe(({data}) => {
            this.catalog = data;
            this.pick(false);
            then?.();
        });
    }

    // ---------- what can be done with a kept one ----------

    get keepable(): boolean {
        return this.tagging ? this.editable.tag : this.editable.cohort;
    }

    get removable(): boolean {
        return this.tagging ? this.editable.tagDelete : this.editable.cohortDelete;
    }

    fixed(item: SavedCohort | SavedTag): boolean {
        return "fixed" in item && item.fixed;
    }

    seeKept({id, name, users}: InsightKept) {
        this.see({users, title: name, rule: {source: this.source.id, zone: ZONE, conditions: [isIn(id)]}});
    }

    recount({id}: InsightKept) {
        this.counting.add(id);
        this.api.recount(this.tagging, id).pipe(finalize(() => this.counting.delete(id))).subscribe(() => this.renew(id));
    }

    // on screen it is opened again, unless there is something to lose
    private renew(id: number) {
        this.refresh(() => this.opened.id === id && !this.audience?.dirty && this.open(id));
    }

    rename({id, name}: InsightKept, content: TemplateRef<void>) {
        this.ask(name, content, () => this.done(this.api.rename(this.tagging, id, this.naming.trim()), () => this.renew(id)));
    }

    private ask(name: string, content: TemplateRef<void>, then: () => Promise<boolean>) {
        this.naming = name;
        this.renamer = this.modal.create({nzTitle: this.i18n.fanyi("insight.rename"), nzContent: content, nzOnOk: then});
    }

    remove({id, name}: InsightKept) {
        this.modal.confirm({
            nzTitle: fill(this.i18n.fanyi("insight.remove_ask"), {name}), nzOkText: this.i18n.fanyi("global.delete"), nzOkDanger: true,
            nzOnOk: () => this.done(this.api.remove(this.tagging, id), () => {
                this.opened.id === id && this.open(null);
                this.refresh();
            })
        });
    }

    // the dialog stays when it is refused: the reason is told by then
    private done(asked: Observable<unknown>, then: () => void): Promise<boolean> {
        return firstValueFrom(asked).then(() => {
            then();
            return true;
        }, () => false);
    }

    // another property to split by has other values
    regroup(picked: InsightPicked) {
        this.setup.group = picked?.code ?? null;
        this.setup.groupOfUser = !!picked?.ofUser;
        this.setup.control = null;
        this.variants = [];
    }

    // the behaviors whose property tells the groups apart, by their codes
    get splits(): string[] {
        const {steps, many} = this.setup;
        return this.type === InsightType.ATTRIBUTION ? many[0].events : (this.type === InsightType.EVENT ? steps : steps.slice(0, 1)).map(it => it.event);
    }

    get asksOf(): string[] {
        return [...this.setup.steps.map(it => it.event), ...this.setup.many.flatMap(it => it.events)];
    }

    // the property of events a behavior has to have for there to be groups
    needs(step: number): string {
        return this.setup.groupOfUser || step && this.type !== InsightType.EVENT || this.type === InsightType.ATTRIBUTION ? null : this.setup.group;
    }

    // days have an answer of their own at once, once there is one to compare with
    redate(range: Date[]) {
        this.range = lastRange = range;
        this.hours();
        this.again();
    }

    // the same of the unit of its points
    again() {
        this.asked && this.ready && this.run(false);
    }

    // by the hour only a short range is drawn
    private hours() {
        if (this.kind && !this.hourly && this.setup.unit === TrendUnit.HOUR) this.setup.unit = TrendUnit.DAY;
    }

    // what found nobody, changed the way that finds somebody
    mend({step, event, range, drop}: InsightMend) {
        const {steps, many} = this.setup, of = this.type === InsightType.ATTRIBUTION ? 0 : step;
        if (event) this.type === InsightType.JOURNEY ? many[step].events = [event] : steps[of].event = event;
        if (drop?.of === ReasonOf.COHORT) this.shared.cohort = null;
        else if (drop) (drop.of === ReasonOf.STEP ? steps[of].filters : this.shared.filters).splice(drop.filter, 1);
        range ? this.redate(range) : this.again();
    }

    // out of the way or back, and the focus with it
    fold(folded: boolean) {
        this.folded = lastFolded = folded;
        afterNextRender(() => (folded ? this.unfoldButton : this.foldButton)?.nativeElement.focus({preventScroll: true}), {injector: this.injector});
    }

    // the setup in a line: what each part of it is called, and what it is
    get summary(): { label?: string, text: string }[] {
        const say = (key: string) => this.i18n.fanyi(key), {source, setup, kind, type, shared} = this, {steps, many} = setup;
        const event = (code: string) => source.events.find(it => it.code === code)?.name ?? "…", where = (filters: InsightFilter[]) => filters.map(it => told(source, it, say)).join(say("insight.and_short"));
        const done = (it: InsightStep) => event(it.event) + (it.filters.length ? ` (${where(it.filters)})` : ""), named = (items: InsightItem[], code: string) => items?.find(it => it.code === code)?.name;
        const lines = [
            {text: source.name},
            type === InsightType.PATH && {label: say("insight.anchor"), text: say("insight.anchor." + setup.anchor)},
            type === InsightType.ATTRIBUTION && {label: say("insight.touches"), text: many[0].events.map(event).join(" / ")},
            type === InsightType.JOURNEY && {label: say("insight.steps"), text: many.map(it => it.name || it.events.map(event).join(" / ")).join(" → ")},
            ...type === InsightType.PATH && setup.anchor === PathAnchor.ANY ? [] : kind.most ? [{label: say(type === InsightType.EVENT ? "insight.events" : "insight.steps"), text: steps.map(done).join(type === InsightType.EVENT ? " / " : " → ")}]
                : steps.map((it, i) => ({label: say(kind.roles[i]), text: done(it)})),
            type === InsightType.DISTRIBUTION && {label: say("insight.measure"), text: say("insight.measure." + setup.measure)},
            kind.value && setup.value && {label: say("insight.amount"), text: named(source.properties, setup.value)},
            kind.group && setup.group && {label: say(kind.group), text: named(setup.groupOfUser ? source.attributes : source.properties, setup.group)},
            kind.days && {label: say(kind.days), text: String(setup.days)},
            shared.filters.length && {label: say("insight.filters"), text: where(shared.filters)},
            shared.cohort && {label: say("insight.cohort_only"), text: source.cohorts.find(it => it.kept.id === shared.cohort)?.kept.name}
        ];
        return lines.filter(it => it);
    }

    // days of events the analysis reads
    get reads(): number {
        return differenceInCalendarDays(this.range[1], this.range[0]) + 1 + (this.kind.days ? this.setup.days : 0);
    }

    get over(): boolean {
        return this.reads > this.maxDays;
    }

    // a point for each hour is only for a short range
    get hourly(): boolean {
        return this.reads <= 14;
    }

    get ready(): boolean {
        const {days, steps, many, measure, value, group, gap, depth, anchor, unit} = this.setup;
        // remembered by the browser, the source is there only once the catalog is
        if (!this.source) return false;
        return days >= 1 && this.range?.length === 2 && !this.over && gap >= 1 && depth >= 2 && (unit !== TrendUnit.HOUR || this.type !== InsightType.EVENT || this.hourly)
            && (this.type === InsightType.PATH && anchor === PathAnchor.ANY || steps.every(it => chosen(it, this.source))) && many.every(it => it.events.length > 0)
            && (!!value || !(this.kind.paid || this.type === InsightType.DISTRIBUTION && measure === InsightMeasure.VALUE)) && (!!group || !this.kind.grouped)
            && complete(this.shared.filters, this.properties, this.asksWho);
    }

    // the answer on screen is of another setup than the one on the left: changed since, or refused when asked again
    get stale(): boolean {
        return !!this.asked && JSON.stringify(this.asked) !== JSON.stringify(this.request());
    }

    private request(): InsightQuery {
        const [from, to] = this.range.map(it => format(it, DAY)), {source, filters, cohort} = this.shared, {steps, ...own} = asks(this.type, this.setup);
        return {source, type: this.type, from, to, zone: ZONE, ...own, cohort, steps: steps.map(it => ({...it, filters: sent(it.filters)})), filters: sent(filters)};
    }

    // seek: the answer may be out of sight, below the setup on a phone
    run(seek = true) {
        const query = this.request();
        localStorage.setItem(KEEP, JSON.stringify({...this.shared, own: {...this.kept().own, [this.type]: this.setup}}));
        this.running?.unsubscribe();
        this.loading = true;
        this.running = this.api.query(query).pipe(finalize(() => this.loading = false)).subscribe(({data}) => {
            this.asked = query;
            this.answer = data;
            this.empty = nobody(this.type, data);
            if (this.type === InsightType.EXPERIMENT) this.variants = (data as InsightExperiment).variants.map(it => it.name).sort();
            seek && afterNextRender(() => this.result.nativeElement.scrollIntoView(), {injector: this.injector});
        });
    }

    ngOnDestroy() {
        this.running?.unsubscribe();
    }

}
