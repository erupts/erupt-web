import {Component, inject, OnInit} from "@angular/core";
import {isWithinInterval, parseISO} from "date-fns";
import {InsightTrend as Trend, Tally, TrendSeries, TrendUnit} from "../model/insight.model";
import {InsightAnswer} from "./insight-answer";
import {InsightLine} from "./insight-lines";
import {InsightLooks} from "./insight-looks";

const SPANS: Record<TrendUnit, number> = {[TrendUnit.HOUR]: 3600000, [TrendUnit.DAY]: 86400000, [TrendUnit.WEEK]: 604800000};

/**
 * How often behaviors were done through time: a line for each, and what each adds up to.
 */
@Component({
    selector: "insight-trend",
    standalone: false,
    template: `
      <div class="figure"><b>
        @if (by === "users") {
          <insight-count [users]="told.of.total.users" [pick]="{step: told.of.step, group: told.of.group}" [name]="who(told.name)"></insight-count>
        } @else {
          {{ number(told.of.total[by], 2) }}
        }
      </b><span>{{ told.name }} · {{ label(by) }}{{ most }}</span></div>
      <div class="panel">
        <div class="cap"><h3>{{ 'insight.trend' | translate }}</h3>
          <nz-radio-group [(ngModel)]="by" (ngModelChange)="draw()" nzSize="small" nzButtonStyle="solid">
            @for (it of measures; track it) {
              <label nz-radio-button [nzValue]="it">{{ label(it) }}</label>
            }
          </nz-radio-group>
        </div>
        <insight-lines [points]="points" [lines]="lines" [open]="open" [note]="'insight.under_way' | translate" [format]="written" [attr.aria-label]="('insight.trend' | translate) + ' · ' + label(by)"></insight-lines>
        <!-- on a tile, which has no table to tell the lines by -->
        @if (rows.length > 1) {
          <div class="keys">
            @for (it of rows; track it.id) {
              @if (looks.on(it.id)) {
                <insight-key [id]="it.id" [name]="it.name" [bare]="true"></insight-key>
              }
            }
          </div>
        }
      </div>
      <div class="panel scroll">
        <table>
          <thead><tr><th>{{ asked.group ? split : ('insight.event' | translate) }}</th>@for (it of measures; track it) {<th>{{ label(it) }}</th>}<th>{{ 'insight.each' | translate }}</th></tr></thead>
          <tbody>
          @for (it of rows; track it.id) {
            <tr [class.all]="looks.focus === it.id">
              <td>
                @if (rows.length > 1) {
                  <insight-key [id]="it.id" [name]="it.name"></insight-key>
                } @else {
                  {{ it.name }}
                }
              </td>
              @for (measure of measures; track measure) {
                <td>
                  @if (measure === "users") {
                    <insight-count [users]="it.of.total.users" [pick]="{step: it.of.step, group: it.of.group}" [name]="who(it.name)"></insight-count>
                  } @else {
                    {{ number(it.of.total[measure], 2) }}
                  }
                </td>
              }
              <td>{{ number(it.of.total.times / (it.of.total.users || 1), 1) }}</td>
            </tr>
          }
          </tbody>
        </table>
      </div>
      @if (cut) {
        <p class="note">{{ 'insight.trend_cut' | translate }}</p>
      }`,
    styleUrls: ["./insight-answer.less", "./insight-trend.less"]
})
export class InsightTrend extends InsightAnswer<Trend> implements OnInit {

    rows: { id: string, name: string, of: TrendSeries }[];

    points: string[];

    lines: InsightLine[];

    measures: (keyof Tally)[];

    by: keyof Tally = "times";

    // the point under way, whose numbers still grow
    open: number;

    // there are more groups than the ones shown
    cut: boolean;

    looks = inject(InsightLooks);

    written = (value: number) => this.number(value, 2);

    ngOnInit() {
        const {steps, value, group, groupOfUser, source, unit} = this.asked;
        this.rows = this.answer.series.map(of => {
            const code = steps[of.step].event, event = this.event(code);
            return {id: JSON.stringify([code, of.step, of.group]), of, name: !group ? event : steps.length > 1 ? `${event} · ${this.grouped(of.group)}` : this.grouped(of.group)};
        });
        this.looks.meet(JSON.stringify([source, group, groupOfUser]), [...this.rows].sort((a, b) => b.of.total.times - a.of.total.times).map(it => it.id));
        this.measures = value ? ["times", "users", "value"] : ["times", "users"];
        const {points} = this.answer, starts = points.map(it => parseISO(it)), now = new Date();
        this.points = points.map(it => unit === TrendUnit.HOUR ? it.slice(5, 16).replace("T", " ") : it.slice(5, 10));
        this.open = starts.findIndex((start, i) => isWithinInterval(now, {start, end: starts[i + 1] ?? new Date(start.getTime() + SPANS[unit])}));
        this.cut = this.rows.some(it => it.of.last);
        this.draw();
    }

    // the one the figure is of: the one in focus, or the first
    get told() {
        return this.rows.find(it => it.id === this.looks.focus) ?? this.rows[0];
    }

    // that the figure is of one group, not of all
    get most(): string {
        const {rows, by, told, asked} = this;
        return asked.group && asked.steps.length === 1 && rows.length > 1 && rows.every(it => it.of.total[by] <= told.of.total[by])
            ? this.say("and_short") + this.say("most_of", {n: rows.length + (this.cut ? "+" : ""), by: this.split}) : "";
    }

    label(measure: keyof Tally): string {
        return measure === "value" ? this.property(this.asked.value) : this.say(measure === "users" ? "size" : "times");
    }

    who(name: string): string {
        return this.say("who_did", {name});
    }

    draw() {
        this.lines = this.rows.map(({id, name, of}) => ({id, name, values: of.values.map(it => it?.[this.by] ?? null)}));
    }

}
