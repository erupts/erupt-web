import {AfterViewChecked, Component, ElementRef, OnDestroy, OnInit, ViewChild} from "@angular/core";
import {Location} from "@angular/common";
import {ActivatedRoute, Router} from "@angular/router";
import {ReuseTabService} from "@delon/abc/reuse-tab";
import {NzMessageService} from "ng-zorro-antd/message";
import {firstValueFrom, forkJoin, Subscription} from "rxjs";
import {finalize, tap} from "rxjs/operators";
import {addDays, differenceInCalendarDays, format, parseISO} from "date-fns";
import {I18NService, leaveReuseTab, setReuseTabTitle} from "@core";
import {InsightPerson, JourneyMoment, PersonAi, PersonCite, PersonDifference, PersonOpinion} from "../model/insight.model";
import {InsightApiService} from "../service/insight-api.service";
import {InsightAnswer} from "./insight-answer";

// properties of a behavior that fit on its line, days away worth a word, and behaviors it takes to ask the model
const TOLD = 3, AWAY = 3, LEAST = 5;

// the same behavior over again is one line; keys: of each of them
type Line = JourneyMoment & { keys: string[] };

/**
 * One person: what is known of them, what they did lately, and what the language model makes of it, each of its
 * statements leading back to the behaviors it rests on.
 */
@Component({
    selector: "insight-user",
    standalone: false,
    templateUrl: "./insight-user.html",
    styleUrls: ["./insight-answer.less", "./insight-user.less"]
})
export class InsightUser extends InsightAnswer<never> implements OnInit, OnDestroy, AfterViewChecked {

    ai = PersonAi;

    least = LEAST;

    user: string;

    // the list the person was opened from, to go on to the next
    people: string[] = [];

    person: InsightPerson;

    facts: [string, string][];

    came: number;

    // a cell a day, share: how much was done of the busiest
    strip: { day: string, share: number, title: string }[];

    moments: JourneyMoment[] = [];

    // gap: days without anything after it
    days: { day: string, gap: number, moments: Line[] }[];

    more: boolean;

    loading = false;

    paging = false;

    private turning: Promise<void>;

    opinion: PersonOpinion;

    // the behaviors the opinion names, numbered as they come up in it
    numbers = new Map<string, number>();

    asking = false;

    failed = false;

    // whether this user may set up a model
    settable = false;

    cited: string;

    lit: Line;

    @ViewChild("end", {read: ElementRef}) private end: ElementRef<HTMLElement>;

    private seen: IntersectionObserver;

    private watched: HTMLElement;

    private routed: Subscription;

    private running = new Subscription();

    constructor(i18n: I18NService, private api: InsightApiService, private route: ActivatedRoute, private router: Router, private reuseTab: ReuseTabService,
                private message: NzMessageService, private location: Location, private host: ElementRef<HTMLElement>) {
        super(i18n);
    }

    ngOnInit() {
        this.seen = new IntersectionObserver(it => it[0].isIntersecting && this.page());
        this.routed = this.route.paramMap.subscribe(params => {
            this.user = params.get("user");
            this.people = history.state?.people ?? [];
            this.load();
        });
    }

    // the end of the timeline comes and goes
    ngAfterViewChecked() {
        const end = this.end?.nativeElement;
        if (end === this.watched) return;
        this.seen.disconnect();
        this.watched = end;
        end && this.seen.observe(end);
    }

    ngOnDestroy() {
        this.routed.unsubscribe();
        this.running.unsubscribe();
        this.seen.disconnect();
    }

    private get id(): number {
        return Number(this.route.snapshot.paramMap.get("source"));
    }

    load() {
        this.running.unsubscribe();
        this.running = new Subscription();
        this.person = this.opinion = this.cited = this.lit = null;
        this.asking = this.paging = this.failed = false;
        this.loading = true;
        setReuseTabTitle(this.reuseTab, this.route, this.say("user_n", {user: this.user}));
        this.running.add(forkJoin([this.api.catalog(), this.api.person(this.id, this.user)]).pipe(finalize(() => this.loading = false)).subscribe(([{data: catalog}, {data}]) => {
            this.source = catalog.find(it => it.id === this.id);
            this.person = data;
            data.name && setReuseTabTitle(this.reuseTab, this.route, data.name);
            this.facts = Object.entries(data.attributes).map(([code, value]) => [this.property(code, this.source.attributes), this.held(value)]);
            this.came = data.days.filter(it => it > 0).length;
            const most = Math.max(...data.days), from = parseISO(data.from);
            this.strip = data.days.map((n, i) => {
                const day = format(addDays(from, i), "MM-dd");
                return {day, share: n && 25 + 75 * n / most, title: `${day} · ${n ? this.say("user_day_n", {n}) : this.say("user_day_none")}`};
            });
            this.moments = [];
            this.tell(data.timeline.moments, data.timeline.more);
            this.read(data.opinion);
            if (data.ai === PersonAi.OFF) this.running.add(this.api.editable().subscribe(res => this.settable = res.data.model));
        }));
    }

    private tell(moments: JourneyMoment[], more: boolean) {
        this.more = more;
        this.moments = [...this.moments, ...moments];
        this.days = [];
        this.moments.forEach(it => {
            const day = it.at.slice(0, 10), before = this.days[this.days.length - 1];
            if (before?.day !== day) {
                const away = before ? differenceInCalendarDays(parseISO(before.day), parseISO(day)) - 1 : 0;
                this.days.push({day, gap: away >= AWAY ? away : 0, moments: []});
            }
            const told = this.days[this.days.length - 1].moments, last = told[told.length - 1];
            if (last?.event === it.event) last.keys.push(this.key(it));
            else told.push({...it, keys: [this.key(it)]});
        });
        this.lit = this.cited ? this.find(this.cited) : null;
    }

    // the next page of the timeline, or the one under way
    page(): Promise<void> {
        if (this.paging) return this.turning;
        this.paging = true;
        const user = this.user, go = this.api.personTimeline(this.id, user, this.moments.length)
            .pipe(tap(({data}) => user === this.user && this.tell(data.moments, data.more)), finalize(() => user === this.user && (this.paging = false)));
        return this.turning = firstValueFrom(go).then(() => undefined);
    }

    key({at, event}: PersonCite): string {
        return `${at} ${event}`;
    }

    private find(key: string): Line {
        return this.days.flatMap(it => it.moments).find(it => it.keys.includes(key));
    }

    numbersOf({keys}: Line): number[] {
        return [...new Set(keys)].map(it => this.numbers.get(it)).filter(it => it).sort((a, b) => a - b);
    }

    private read(opinion: PersonOpinion) {
        this.opinion = opinion;
        this.numbers.clear();
        this.cited = this.lit = null;
        opinion && [...opinion.summary, ...opinion.differences, ...opinion.next].flatMap(it => it.cites).map(it => this.key(it))
            .forEach(it => this.numbers.has(it) || this.numbers.set(it, this.numbers.size + 1));
    }

    ask() {
        this.asking = true;
        this.failed = false;
        this.running.add(this.api.personOpinion(this.id, this.user).pipe(finalize(() => this.asking = false)).subscribe({next: ({data}) => this.read(data), error: () => this.failed = true}));
    }

    // to the behavior a statement rests on, which may be further back than what is on screen
    async look(cite: PersonCite): Promise<void> {
        const user = this.user;
        this.cited = this.key(cite);
        while (!(this.lit = this.find(this.cited)) && this.more) {
            await this.page();
            if (user !== this.user) return;
        }
        if (!this.lit) {
            this.message.info(this.say("ai_cite_gone"));
            return;
        }
        const key = this.lit.keys[0];
        setTimeout(() => Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>("[data-moment]")).find(it => it.dataset["moment"] === key)
            ?.scrollIntoView({block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"}));
    }

    share({times, peers}: PersonDifference, of: number): number {
        return Number(of) / Math.max(Number(times), Number(peers)) * 100;
    }

    details({properties}: JourneyMoment): string {
        return Object.entries(properties).slice(0, TOLD).map(([code, value]) => `${this.property(code)} ${this.held(value)}`).join(" · ");
    }

    everything({properties}: JourneyMoment): string {
        return Object.entries(properties).map(([code, value]) => `${this.property(code)}: ${this.held(value)}`).join("\n");
    }

    beside(step: number): string {
        return this.people[this.people.indexOf(this.user) + step];
    }

    // to the list the person was opened from
    back() {
        leaveReuseTab(this.reuseTab, this.router, this.location, "/insight/journey");
    }

    // in the tab of the one before: going down a list must not leave a tab for each
    go(step: number) {
        const url = this.reuseTab.getUrl(this.route.snapshot);
        this.router.navigate(["/insight/journey", this.id, this.beside(step)], {state: {people: this.people}, replaceUrl: true}).then(gone => gone && this.reuseTab.close(url, true));
    }

}
