import {Component, EventEmitter, Input, OnInit, Output} from "@angular/core";
import {differenceInCalendarDays, isToday, startOfMonth, startOfWeek, subDays, subMonths, subWeeks} from "date-fns";
import {I18NService} from "@core";
import {fill} from "./insight-rules";

const LATELY = [7, 14, 30, 90];

/**
 * The days analysed: the last ones by a button, any others in the calendar.
 */
@Component({
    selector: "insight-dates",
    standalone: false,
    template: `
      <nz-radio-group [ngModel]="lately" (ngModelChange)="last($event)" nzButtonStyle="solid" [attr.aria-label]="'insight.range' | translate">
        @for (n of days; track n) {
          <label nz-radio-button [nzValue]="n" [nzDisabled]="n + besides > most" [title]="n + besides > most ? why : ''">{{ fill('insight.user_days' | translate, {n}) }}</label>
        }
      </nz-radio-group>
      <nz-range-picker [ngModel]="range" (ngModelChange)="rangeChange.emit($event)" [nzAllowClear]="false" [nzRanges]="ranges"></nz-range-picker>`,
    styles: [`
      :host { display: contents; }
      nz-radio-group { white-space: nowrap; }
      nz-range-picker { width: 250px; max-width: 100%; }
      @media (max-width: 760px) {
        nz-radio-group { display: flex; width: 100%; }
        label { flex: 1; display: flex; align-items: center; justify-content: center; padding: 0 4px; font-size: 12px; line-height: 14px; text-align: center; white-space: normal; }
      }
    `]
})
export class InsightDates implements OnInit {

    @Input() range: Date[];

    // days read besides the range, and how many may be read at most
    @Input() besides = 0;

    @Input() most: number;

    @Output() rangeChange = new EventEmitter<Date[]>();

    fill = fill;

    days = LATELY;

    ranges: Record<string, () => [Date, Date]>;

    constructor(private i18n: I18NService) {
    }

    ngOnInit() {
        const monday = (date: Date) => startOfWeek(date, {weekStartsOn: 1}), say = (key: string) => this.i18n.fanyi(key), now = () => new Date();
        this.ranges = {
            [say("global.today")]: () => [now(), now()],
            [say("global.yesterday")]: () => [subDays(now(), 1), subDays(now(), 1)],
            [say("insight.this_week")]: () => [monday(now()), now()],
            [say("insight.last_week")]: () => [monday(subWeeks(now(), 1)), subDays(monday(now()), 1)],
            [say("global.date.this_month")]: () => [startOfMonth(now()), now()],
            [say("global.date.last_month")]: () => [startOfMonth(subMonths(now(), 1)), subDays(startOfMonth(now()), 1)]
        };
    }

    get lately(): number {
        const [from, to] = this.range;
        return isToday(to) ? differenceInCalendarDays(to, from) + 1 : null;
    }

    get why(): string {
        return fill(this.i18n.fanyi(this.besides ? "insight.most_besides" : "insight.most_days"), {n: this.most, m: this.besides});
    }

    last(days: number) {
        this.rangeChange.emit([subDays(new Date(), days - 1), new Date()]);
    }

}
