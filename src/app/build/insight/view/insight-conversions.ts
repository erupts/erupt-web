import {Component, OnDestroy, OnInit} from "@angular/core";
import {differenceInCalendarDays, parseISO} from "date-fns";
import {Subscription} from "rxjs";
import {I18NService} from "@core";
import {InsightConversions as Conversions, TrendUnit} from "../model/insight.model";
import {InsightApiService} from "../service/insight-api.service";
import {InsightAnswer} from "./insight-answer";
import {InsightLine} from "./insight-lines";

/**
 * How the conversion of a funnel changes with the day or the week it was entered on. Asked for once the funnel is there.
 */
@Component({
    selector: "insight-conversions",
    standalone: false,
    template: `
      <div class="panel">
        <div class="cap"><h3>{{ (unit === units[0] ? 'insight.rate_days' : 'insight.rate_weeks') | translate }}</h3>
          <nz-radio-group [(ngModel)]="unit" (ngModelChange)="ask()" nzSize="small" nzButtonStyle="solid">
            @for (it of units; track it) {
              <label nz-radio-button [nzValue]="it">{{ 'insight.unit.' + it | translate }}</label>
            }
          </nz-radio-group>
        </div>
        @if (failed) {
          <p class="note wait" role="alert">{{ 'insight.rate_failed' | translate }} <button nz-button nzType="link" nzSize="small" (click)="ask()">{{ 'insight.again' | translate }}</button></p>
        } @else if (!lines) {
          <div class="wait" role="status"><nz-spin></nz-spin></div>
        } @else {
          <insight-lines [class.old]="asking" [points]="points" [lines]="lines" [open]="open" [note]="'insight.rate_open' | translate" [format]="share" [close]="lines.length > 1"
                         [attr.aria-label]="(unit === units[0] ? 'insight.rate_days' : 'insight.rate_weeks') | translate"></insight-lines>
          <p class="note foot">{{ 'insight.rate_note' | translate }}@if (open >= 0) { {{ 'insight.rate_dashed' | translate }}}</p>
        }
      </div>`,
    styleUrl: "./insight-answer.less",
    styles: [`.wait { display: grid; place-content: center; height: 320px; margin: 0; } .foot { margin: 0; padding: 4px 16px 12px; } .old { opacity: .4; }`]
})
export class InsightConversions extends InsightAnswer<unknown> implements OnInit, OnDestroy {

    units = [TrendUnit.DAY, TrendUnit.WEEK];

    unit: TrendUnit;

    points: string[];

    lines: InsightLine[];

    // the first point whose people may still convert
    open: number;

    asking = false;

    failed = false;

    share = (value: number) => this.percent(value);

    private running: Subscription;

    constructor(i18n: I18NService, private api: InsightApiService) {
        super(i18n);
    }

    ngOnInit() {
        // by the day the lines of several groups are all noise once there are many
        this.unit = this.asked.group && differenceInCalendarDays(parseISO(this.asked.to), parseISO(this.asked.from)) >= 14 ? TrendUnit.WEEK : TrendUnit.DAY;
        this.ask();
    }

    ask() {
        this.running?.unsubscribe();
        this.asking = true;
        this.failed = false;
        this.running = this.api.conversions({...this.asked, unit: this.unit}).subscribe({next: ({data}) => this.tell(data), error: () => this.failed = !(this.asking = false)});
    }

    private tell({points, groups, unfinished}: Conversions) {
        this.asking = false;
        this.points = points.map(it => it.slice(5));
        // a week is open from the one the day is in
        this.open = !unfinished ? -1 : points.findIndex((_, i) => (points[i + 1] ?? this.asked.to + "~") > unfinished);
        this.lines = groups.map((it, i) => ({id: this.idOf(it), name: this.called(it), all: !i, values: it.answer.map(({users, converted}) => users ? converted / users : null)}));
    }

    ngOnDestroy() {
        this.running?.unsubscribe();
    }

}
