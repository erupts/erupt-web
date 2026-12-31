import {Component, EventEmitter, Input, OnInit, Output} from "@angular/core";
import {differenceInCalendarDays, format, parseISO, subDays} from "date-fns";
import {CubeFilter} from "../../cube/model/cube-query.model";
import {InsightReason, ReasonKind, ReasonOf} from "../model/insight.model";
import {InsightApiService} from "../service/insight-api.service";
import {I18NService} from "@core";
import {InsightAnswer} from "./insight-answer";
import {days} from "./insight-keep";
import {told} from "./insight-rules";

// what to do about it: another behavior for the step, other days, or a condition less
export interface InsightMend {
    step?: number;
    event?: string;
    range?: Date[];
    drop?: { of: ReasonOf, filter: number };
}

const LATELY = [7, 14, 30, 90];

/**
 * Why an analysis found nobody, and what would find somebody.
 */
@Component({
    selector: "insight-why",
    standalone: false,
    template: `
      @if (!reason) {
        <nz-spin></nz-spin>
      } @else {
        <h2>{{ title }}</h2>
        @if (text) {
          <p>{{ text }}</p>
        }
        @if (mends.length) {
          <div>
            @for (it of mends; track $index) {
              <button nz-button nzType="primary" nzGhost [disabled]="disabled" (click)="mend.emit(it.mend)"><b>{{ it.name }}</b>@if (it.note) {<small>{{ it.note }}</small>}</button>
            }
          </div>
        }
        @if (reason.recorded.length) {
          <small>{{ 'insight.why_switch' | translate }}</small>
        }
      }`,
    styles: [`
      :host { display: block; max-width: 640px; margin: 72px auto 0; text-align: center; color: var(--erupt-text-secondary, rgba(0, 0, 0, .65)); }
      h2 { margin: 0 0 8px; font-size: 20px; font-weight: 600; color: var(--erupt-text, #000000d9); text-wrap: balance; }
      p { margin: 0 0 16px; }
      div { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-bottom: 12px; }
      button { height: auto; min-height: 40px; max-width: 100%; padding: 6px 18px; white-space: normal; }
      b { font-weight: 600; }
      small { font-size: 12px; }
      button small { margin-left: 8px; }
      @media (max-width: 760px) { :host { margin-top: 24px; } }
    `]
})
export class InsightWhy extends InsightAnswer<unknown> implements OnInit {

    // days read besides the range, and how many may be read at most
    @Input() besides = 0;

    @Input() most: number;

    // the setup is another by now
    @Input() disabled = false;

    @Output() mend = new EventEmitter<InsightMend>();

    reason: InsightReason;

    title: string;

    text: string;

    mends: { name: string, note?: string, mend: InsightMend }[] = [];

    constructor(i18n: I18NService, private api: InsightApiService) {
        super(i18n);
    }

    ngOnInit() {
        // without a reason it still says that there is nobody
        this.api.why(this.asked).subscribe({next: ({data}) => this.tell(data), error: () => this.tell({kind: ReasonKind.NONE, recorded: [], days: 0, users: 0, without: []})});
    }

    private tell(reason: InsightReason) {
        const {step, last, users} = reason, done = this.asked.steps[step];
        const event = done ? [done, ...done.or ?? []].map(it => this.event(it.event)).join(" / ") : this.say("any_event"), property = this.property(reason.property);
        switch (reason.kind) {
            case ReasonKind.NOT_RECORDED:
                this.title = this.say("why_lacks", {event, property});
                this.text = this.say(reason.recorded.length ? "why_had" : "why_had_none", {property});
                // without a behavior to look from there is none to change
                this.mends = !done ? [] : reason.recorded.map(it => ({name: this.event(it.event), note: this.say("n_times", {n: this.number(it.times)}), mend: {step, event: it.event}}));
                break;
            case ReasonKind.NOT_THEN:
                this.title = this.say("why_not_then", {event});
                this.text = last ? this.say("why_last", {day: last}) : this.say("why_never", {n: reason.days});
                if (last) this.mends = [this.reach(parseISO(last))];
                break;
            case ReasonKind.TOO_STRICT:
                this.title = this.say("why_strict", {n: this.number(users), event});
                this.text = this.say(reason.without.length ? "why_drop" : "why_drop_none");
                this.mends = reason.without.map(it => ({name: this.say("why_less", {name: this.condition(it.of, step, it.filter)}), note: this.say("n_left", {n: this.number(it.users)}), mend: {step, drop: it}}));
                break;
            default:
                this.title = this.i18n.fanyi("insight.none");
        }
        this.reason = reason;
    }

    // the fewest of the last days with it, or the week that ends with it when that is too far back
    private reach(last: Date): { name: string, mend: InsightMend } {
        const ago = differenceInCalendarDays(new Date(), last) + 1, lately = LATELY.find(it => it >= ago && it + this.besides <= this.most);
        const range = lately ? [subDays(new Date(), lately - 1), new Date()] : [subDays(last, 6), last], [from, to] = range.map(it => format(it, "yyyy-MM-dd"));
        return {name: this.say("why_see", {days: lately ? this.say("user_days", {n: lately}) : days(from, to)}), mend: {range}};
    }

    private condition(of: ReasonOf, step: number, filter: number): string {
        if (of === ReasonOf.COHORT) return `${this.say("cohort_only")} ${this.source.cohorts.find(it => it.kept.id === this.asked.cohort)?.kept.name}`;
        const it: CubeFilter = (of === ReasonOf.STEP ? this.asked.steps[step] : this.asked).filters[filter];
        return told(this.source.properties, it, key => this.i18n.fanyi(key));
    }

}
