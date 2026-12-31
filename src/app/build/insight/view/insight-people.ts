import {Component, ElementRef, inject, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild} from "@angular/core";
import {Subscription} from "rxjs";
import {finalize} from "rxjs/operators";
import {NzMessageService} from "ng-zorro-antd/message";
import {I18NService} from "@core";
import {InsightCrowd, InsightType, JourneyMoment, JourneyPeople, JourneyPerson, JourneyTimeline} from "../model/insight.model";
import {InsightApiService} from "../service/insight-api.service";
import {InsightAnswer} from "./insight-answer";
import {InsightCrowds} from "./insight-crowds";

// properties of a moment and attributes of a person that fit on their line
const TOLD = 3, KNOWN = 2;

// the days of these are how long what follows may take
const WITHIN = [InsightType.FUNNEL, InsightType.JOURNEY, InsightType.INTERVAL, InsightType.EXPERIMENT];

/**
 * Who the people behind a number are, what one of them did, and a way to keep them as a cohort.
 */
@Component({
    selector: "insight-people",
    standalone: false,
    templateUrl: "./insight-people.html",
    styleUrls: ["./insight-answer.less", "./insight-people.less"]
})
export class InsightPeople extends InsightAnswer<never> implements OnChanges, OnDestroy {

    @Input() crowd: InsightCrowd;

    // a journey's stages, as they are named now
    @Input() stages: { name?: string }[];

    // whom to show first, if listed
    @Input() user: string;

    crowds = inject(InsightCrowds);

    people: JourneyPeople;

    // who is listed, for the page of one of them to go on to the next
    users: string[];

    person: JourneyPerson;

    // the days of what they did, newest first; the same behavior over again is one
    days: { day: string, moments: (JourneyMoment & { times: number })[] }[];

    more: boolean;

    loading = false;

    // on a phone the list and the timeline take turns
    inside = false;

    // the name of the cohort being made, null for none
    name: string = null;

    saving = false;

    // typed in at once
    @ViewChild("named") private set named(input: ElementRef<HTMLInputElement>) {
        input?.nativeElement.focus();
    }

    private asking: Subscription;

    constructor(i18n: I18NService, private api: InsightApiService, private message: NzMessageService) {
        super(i18n);
    }

    ngOnChanges(changes: SimpleChanges) {
        if (changes["crowd"]) this.look();
    }

    ngOnDestroy() {
        this.asking?.unsubscribe();
    }

    get about(): string {
        const {asked} = this.crowd, {people, total} = this.people ?? {people: [], total: 0};
        return [this.source.name, ...asked ? [`${asked.from} – ${asked.to}`] : [], ...asked && WITHIN.includes(asked.type) ? [this.say("within", {n: asked.days})] : [],
            ...people.length && people.length < Math.max(total, this.crowd.users) ? [this.say("people_latest", {m: people.length})] : []].join(" · ");
    }

    look() {
        const {asked, pick, rule} = this.crowd;
        this.people = this.person = this.days = this.name = null;
        this.inside = false;
        if (!this.crowds.editable.people) return;
        this.ask(() => (rule ? this.api.cohortPeople(rule) : this.api.people(asked, pick)).subscribe(({data}) => {
            this.people = data;
            this.users = data.people.map(it => it.user);
            data.people.length && this.meet(data.people.find(it => it.user === this.user) ?? data.people[0], false);
        }));
    }

    meet(person: JourneyPerson, inside = true) {
        this.person = person;
        this.inside = inside;
        this.days = null;
        const {asked} = this.crowd;
        this.ask(() => (asked ? this.api.peopleTimeline(asked, person.user) : this.api.personTimeline(this.source.id, person.user, 0))
            .pipe(finalize(() => this.loading = false)).subscribe(({data}) => this.tell(data)));
    }

    private ask(go: () => Subscription) {
        this.asking?.unsubscribe();
        this.loading = true;
        this.asking = go();
        this.asking.add(() => this.days || this.person || (this.loading = false));
    }

    private tell({moments, more}: JourneyTimeline) {
        this.more = more;
        this.days = [];
        moments.forEach(it => {
            const day = it.at.slice(0, 10);
            if (this.days[this.days.length - 1]?.day !== day) this.days.push({day, moments: []});
            const told = this.days[this.days.length - 1].moments, before = told[told.length - 1];
            if (before?.event === it.event && before.stage == null && it.stage == null) before.times++;
            else told.push({...it, times: 1});
        });
    }

    came(stage: number): string {
        return this.crowd.asked.type === InsightType.JOURNEY ? this.say("came_to", {name: this.stages?.[stage]?.name?.trim() || this.say("stage_n", {n: stage + 1})}) : this.say("step_n", {n: stage + 1});
    }

    // the day tells the same people of another week apart
    keep() {
        this.name = `${this.crowd.title.replace(/[「」]/g, "")} ${this.crowd.asked.to.slice(5)}`;
    }

    save() {
        this.saving = true;
        this.api.peopleCohort(this.crowd.asked, this.crowd.pick, this.name.trim()).pipe(finalize(() => this.saving = false)).subscribe(() => {
            this.name = null;
            this.message.success(this.say("people_kept"));
            this.crowds.refresh();
        });
    }

    known({attributes}: JourneyPerson): string {
        // a yes or no, and a number without its name, say nothing in a list
        return Object.entries(attributes).filter(([, it]) => typeof it !== "boolean").slice(0, KNOWN)
            .map(([code, it]) => typeof it === "number" ? `${this.property(code, this.source.attributes)} ${it}` : this.held(it)).join(" · ");
    }

    facts({attributes}: JourneyPerson): [string, string][] {
        return Object.entries(attributes).map(([code, value]) => [this.property(code, this.source.attributes), this.held(value)]);
    }

    details({properties}: JourneyMoment): string {
        return Object.entries(properties).slice(0, TOLD).map(([code, value]) => `${this.property(code)} ${this.held(value)}`).join(" · ");
    }

    everything({properties}: JourneyMoment): string {
        return Object.entries(properties).map(([code, value]) => `${this.property(code)}: ${this.held(value)}`).join("\n");
    }

}
