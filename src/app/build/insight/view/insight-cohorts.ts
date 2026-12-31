import {Component, inject, OnInit} from "@angular/core";
import {InsightCohort, InsightCohorts as Cohorts, InsightGroup, InsightPart, InsightType} from "../model/insight.model";
import {InsightAnswer} from "./insight-answer";
import {InsightLine} from "./insight-lines";
import {InsightLooks} from "./insight-looks";

/**
 * A row for each day people came first, a column for each day after: the share of them back (retention), or what
 * each has paid so far (lifetime value). Split, the groups come first, side by side.
 */
@Component({
    selector: "insight-cohorts",
    standalone: false,
    template: `
      @if (shown != null) {
        <div class="figure"><b>{{ cell(answer.overall[shown]) }}</b><span>{{ say(paid ? 'ltv_figure' : 'retention_figure', {n: shown}) }}@if (extremes) { · {{ extremes }}}</span></div>
      }
      @if (rows) {
        <div class="panel">
          <div class="cap"><h3>{{ say('keep_curve', {name: split}) }}</h3><span class="note">{{ (again ? 'insight.keep_from_again' : 'insight.keep_from') | translate }}</span></div>
          <insight-lines [points]="after" [lines]="lines" [format]="share" [attr.aria-label]="say('keep_curve', {name: split})"></insight-lines>
        </div>
        <div class="panel scroll">
          <table>
            <thead>
            <tr>
              <th>{{ split }}</th>
              <th>{{ 'insight.keep_size' | translate }}</th>
              <ng-container [ngTemplateOutlet]="heads"></ng-container>
            </tr>
            </thead>
            <tbody>
            @for (row of rows; track row.id; let first = $first) {
              <tr [class.all]="first || looks.focus === row.id">
                <td>
                  @if (first) {
                    {{ row.name }}
                  } @else {
                    <insight-key [id]="row.id" [name]="row.name"></insight-key>
                  }
                </td>
                <td>{{ row.users | number }}</td>
                @for (value of row.group.answer.overall.slice(0, overall.length); track $index) {
                  <td [style.background]="heat(value)">{{ cell(value) }}</td>
                }
              </tr>
            }
            </tbody>
          </table>
        </div>
      }
      <div class="panel">
        @if (rows) {
          <div class="cap"><h3>{{ 'insight.keep_by_day' | translate }}</h3>
            <nz-select [(ngModel)]="of" nzSize="small" [nzDropdownMatchSelectWidth]="false" [attr.aria-label]="split">
              @for (row of rows; track row.id) {
                <nz-option [nzValue]="row" [nzLabel]="row.name"></nz-option>
              }
            </nz-select>
          </div>
        }
        <div class="scroll">
          <table>
            <thead>
            <tr>
              <th>{{ 'insight.day' | translate }}</th>
              <th>{{ 'insight.size' | translate }}</th>
              <ng-container [ngTemplateOutlet]="heads"></ng-container>
            </tr>
            </thead>
            <tbody>
            <tr class="all">
              <td>{{ (paid ? 'insight.cohort_everyone' : 'insight.all') | translate }}</td>
              <td>{{ of.users | number }}</td>
              @for (value of of.group.answer.overall.slice(0, overall.length); track $index) {
                <td [style.background]="heat(value)">{{ cell(value) }}</td>
              }
            </tr>
            @for (cohort of of.group.answer.cohorts; track cohort.day) {
              <tr>
                <td>{{ cohort.day }}</td>
                <td><insight-count [users]="cohort.size" [pick]="pick(cohort.day)" [name]="who(say(paid ? 'who_first' : 'who_came', {day: cohort.day, name: event(asked.steps[0].event)}))"></insight-count></td>
                @for (value of cohort.values.slice(0, overall.length); track $index) {
                  <!-- a day still ahead has no answer yet -->
                  <td [style.background]="heat(shareOf(cohort, value))" [title]="paid ? '' : value ?? ''">
                    @if (paid || !value) {
                      {{ cell(shareOf(cohort, value)) }}
                    } @else {
                      <insight-count [users]="value" [text]="cell(shareOf(cohort, value))" [pick]="pick(cohort.day, $index)"
                                     [name]="who(say($index ? 'who_back' : 'who_same', {day: cohort.day, name: event(asked.steps[0].event), n: $index, next: event(asked.steps[1].event)}))"></insight-count>
                    }
                  </td>
                }
              </tr>
            }
            </tbody>
          </table>
        </div>
      </div>
      @if (paid) {
        <p class="note">{{ 'insight.ltv_note' | translate }}</p>
      }
      <ng-template #heads>
        @for (value of overall; track $index) {
          <th>{{ $index ? days($index) : ('insight.day0' | translate) }}</th>
        }
      </ng-template>`,
    styleUrl: "./insight-answer.less"
})
export class InsightCohorts extends InsightAnswer<Cohorts> implements OnInit {

    paid: boolean;

    // up to the last day anybody has come to
    overall: number[];

    // the day after the answer is told by: the next one for a retention, the last one known for a value
    shown: number;

    // everyone, then each group; null when it is not split
    rows: { id: string, name: string, group: InsightGroup<Cohorts>, users: number, share: number }[] = null;

    // whose days are listed
    of: { group: InsightGroup<Cohorts>, users: number, name: string };

    extremes: string;

    after: string[];

    lines: InsightLine[];

    // they come back for what they came for: on the day itself all of them did
    again: boolean;

    looks = inject(InsightLooks);

    share = (value: number) => this.percent(value);

    // what the deepest cell holds
    private most: number;

    ngOnInit() {
        const {cohorts, overall, groups} = this.answer, {type, source, group, groupOfUser, steps} = this.asked;
        this.paid = type === InsightType.LTV;
        this.overall = overall.slice(0, Math.max(...cohorts.map(it => it.values.filter(value => value != null).length)));
        const known = overall.map((it, i) => it == null ? -1 : i).filter(it => it >= 0);
        this.shown = (this.paid ? known[known.length - 1] : known.find(it => it > 0)) ?? null;
        this.most = this.paid ? Math.max(...cohorts.flatMap(it => it.values)) || 1 : 1;
        const row = (group: InsightGroup<Cohorts>) => ({
            id: this.idOf(group), name: this.called(group), group, users: group.answer.cohorts.reduce((sum, it) => sum + it.size, 0), share: group.answer.overall[this.shown] ?? null
        });
        const all = this.of = row({part: InsightPart.ALL, name: null, answer: this.answer});
        if (!groups) return;
        this.looks.meet(JSON.stringify([source, group, groupOfUser]), groups.map(it => this.idOf(it)));
        this.rows = [all, ...groups.map(row)];
        this.extremes = this.ends(this.rows);
        this.again = JSON.stringify(steps[0]) === JSON.stringify(steps[1]);
        this.after = this.overall.slice(1).map((_, i) => this.days(i + 1));
        this.lines = this.rows.map(({id, name, group}, i) => ({id, name, all: !i, values: group.answer.overall.slice(1, this.overall.length)}));
    }

    days(after: number): string {
        return `+${after} ${this.say("d")}`;
    }

    pick(day: string, after?: number) {
        const {part, name} = this.of.group;
        return {day, after, ...part === InsightPart.ALL ? {} : {part, group: name}};
    }

    who(did: string): string {
        return this.of.group.part === InsightPart.ALL ? did : `${this.of.name} · ${did}`;
    }

    shareOf(cohort: InsightCohort, value: number): number {
        return value == null || this.paid ? value : value / cohort.size;
    }

    cell(value: number): string {
        return value == null ? "" : this.paid ? this.number(value, 2) : this.percent(value);
    }

    // the root keeps the small shares apart, most of a table is small ones
    heat(value: number): string {
        return value == null ? null : `color-mix(in srgb, var(--insight-mark) ${Math.round(Math.sqrt(Math.max(0, value) / this.most) * (this.paid ? 55 : 80))}%, transparent)`;
    }

}
