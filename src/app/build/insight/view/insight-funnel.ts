import {Component, inject, OnInit} from "@angular/core";
import {InsightFunnel as Funnel, InsightGroup, InsightPart} from "../model/insight.model";
import {InsightAnswer} from "./insight-answer";
import {InsightCrowds} from "./insight-crowds";
import {InsightLooks} from "./insight-looks";

// what a step is told by: beside the one before, beside the first, or how long it took
enum By { LAST = "of_last", FIRST = "of_first", SPAN = "took" }

interface Row {
    id: string;
    name: string;
    group: InsightGroup<Funnel>;
    users: number;
    share: number;
    cells: { value: number, users: number, text: string, width: number }[];
}

/**
 * Who reached each step of a funnel, beside the first step and the one before; split, a row for each group.
 */
@Component({
    selector: "insight-funnel",
    standalone: false,
    template: `
      <div class="figure"><b>{{ percent(steps[steps.length - 1].ofFirst) }}</b><span>{{ 'insight.overall' | translate }}@if (extremes) { · {{ extremes }}}</span></div>
      @if (answer.unfinished) {
        <nz-alert nzType="info" nzShowIcon [nzMessage]="say('unfinished', {day: answer.unfinished, n: asked.days})"></nz-alert>
      }
      @if (rows) {
        <div class="panel">
          <div class="cap"><h3>{{ say('each_step', {name: split}) }}</h3>
            <nz-radio-group [(ngModel)]="by" (ngModelChange)="lay()" nzSize="small" nzButtonStyle="solid">
              @for (it of bys; track it) {
                <label nz-radio-button [nzValue]="it">{{ 'insight.' + it | translate }}</label>
              }
            </nz-radio-group>
          </div>
          <div class="scroll">
            <table class="split">
              <thead>
              <tr>
                <th>{{ split }}</th>
                @for (step of steps; track $index) {
                  <th [attr.aria-sort]="order($index)"><button type="button" (click)="sort($index)"><span class="insight-no">{{ $index + 1 }}</span>{{ step.name }}<i nz-icon [nzType]="up ? 'arrow-up' : 'arrow-down'" [class.off]="sorted !== $index"></i></button></th>
                }
                <th [attr.aria-sort]="order(steps.length)"><button type="button" (click)="sort(steps.length)">{{ 'insight.overall' | translate }}<i nz-icon [nzType]="up ? 'arrow-up' : 'arrow-down'" [class.off]="sorted !== steps.length"></i></button></th>
              </tr>
              </thead>
              <tbody>
              @for (row of [all].concat(rows); track row.id) {
                <tr [class.all]="row === all || looks.focus === row.id">
                  <td>
                    @if (row === all) {
                      {{ row.name }}
                    } @else {
                      <insight-key [id]="row.id" [name]="row.name"></insight-key>
                    }
                  </td>
                  @for (cell of row.cells; track $index) {
                    <td [class.best]="best[$index] === cell">
                      @if ($index) {
                        <div><span>{{ cell.text }}</span><small><insight-count [users]="cell.users" [pick]="pick(row, $index)" [name]="who(row, $index)"></insight-count></small></div>
                        <span class="track"><i [style.width.%]="cell.width * 100" [style.background]="colorOf(row)"></i></span>
                      } @else {
                        <insight-count [users]="cell.users" [pick]="pick(row, 0)" [name]="who(row, 0)"></insight-count>
                      }
                    </td>
                  }
                  <td class="total" [class.best]="best[steps.length] === row">{{ percent(row.share) }}</td>
                </tr>
              }
              </tbody>
            </table>
          </div>
          <p class="note foot">{{ (asked.groupOfUser ? 'insight.split_of_user' : 'insight.split_of_event') | translate }}@if (best[steps.length]) { {{ (by === "took" ? 'insight.split_fast' : 'insight.split_best') | translate }}}@if (by === "took") { {{ 'insight.split_half' | translate }}}</p>
        </div>
      } @else {
        <div class="panel funnel">
          @for (step of steps; track $index) {
            <div>
              @if ($index && answer.spans[$index - 1] !== null) {
                <div class="gap"><i class="fa fa-clock-o" aria-hidden="true"></i>{{ say('half_went', {span: took(answer.spans[$index - 1])}) }}</div>
              }
              <div class="head"><span><span class="insight-no">{{ $index + 1 }}</span>{{ step.name }}</span><span><b><insight-count [users]="step.users" [pick]="{step: $index}" [name]="say('who_did', {name: step.name})"></insight-count></b> {{ 'insight.users' | translate }}</span></div>
              <span class="track"><i [style.width.%]="step.ofFirst * 100"></i></span>
              @if ($index) {
                <small>{{ 'insight.of_last' | translate }} {{ percent(step.ofLast) }}
                  @if (steps[$index - 1]; as before) {
                    <insight-count class="stopped" [users]="before.users - step.users" [text]="say('stopped_before', {n: number(before.users - step.users)})"
                                   [pick]="{step: $index - 1, stopped: true}" [name]="say('who_stopped', {name: before.name, next: step.name})"></insight-count>
                  }
                </small>
              }
            </div>
          }
        </div>
      }
      <!-- neither on a tile nor of a made-up answer -->
      @if (crowds) {
        <insight-conversions [asked]="asked" [source]="source"></insight-conversions>
      }`,
    styleUrls: ["./insight-answer.less", "./insight-funnel.less"]
})
export class InsightFunnel extends InsightAnswer<Funnel> implements OnInit {

    steps: { name: string, users: number, ofFirst: number, ofLast: number }[];

    bys = Object.values(By);

    by = By.LAST;

    // everyone, and each group; null when it is not split
    all: Row;

    rows: Row[] = null;

    // of each step, then of the whole: the cell or the row that beats the others
    best: (Row["cells"][number] | Row)[] = [];

    extremes: string;

    // the step the groups are sorted by, or the whole
    sorted: number;

    up = false;

    looks = inject(InsightLooks);

    crowds = inject(InsightCrowds, {optional: true});

    ngOnInit() {
        const {users, groups} = this.answer, {source, group, groupOfUser, steps} = this.asked;
        this.steps = users.map((it, i) => ({name: this.event(steps[i].event), users: it, ofFirst: it / users[0], ofLast: it / (users[i - 1] || it || 1)}));
        if (!groups) return;
        this.looks.meet(JSON.stringify([source, group, groupOfUser]), groups.map(it => this.idOf(it)));
        this.sorted = steps.length;
        this.lay();
        this.extremes = this.ends(this.rows);
    }

    // the numbers as they are to be told by now
    lay() {
        const {groups} = this.answer, spans = [this.answer, ...groups.map(it => it.answer)].flatMap(it => it.spans).filter(it => it !== null), longest = Math.max(...spans, 1);
        const row = (group: InsightGroup<Funnel>): Row => {
            const {users, spans} = group.answer;
            return {
                id: this.idOf(group), name: this.called(group), group, users: users[0], share: users[users.length - 1] / users[0], cells: users.map((it, i) => {
                    const of = !i ? it : this.by === By.LAST ? users[i - 1] && it / users[i - 1] : this.by === By.FIRST ? it / users[0] : spans[i - 1];
                    // nobody came as far as the step before
                    const value = i && this.by === By.LAST && !users[i - 1] ? null : of;
                    return {value, users: it, text: value === null ? "–" : this.by === By.SPAN ? this.took(value) : this.percent(value), width: this.by === By.SPAN ? value / longest : value};
                })
            };
        };
        this.all = row({part: InsightPart.ALL, name: null, answer: this.answer});
        this.rows = groups.map(row);
        const compared = this.compared(this.rows), least = this.by === By.SPAN;
        const top = <T>(items: T[], value: (it: T) => number, low = false) => items.filter(it => value(it) !== null).sort((a, b) => low ? value(a) - value(b) : value(b) - value(a))[0];
        this.best = [null, ...this.steps.slice(1).map((_, i) => top(compared.map(it => it.cells[i + 1]), it => it.value, least)), top(compared, it => it.share)];
        this.arrange();
    }

    sort(step: number) {
        this.up = this.sorted === step ? !this.up : this.by === By.SPAN && step > 0 && step < this.steps.length;
        this.sorted = step;
        this.arrange();
    }

    private arrange() {
        const value = (row: Row) => (this.sorted < this.steps.length ? row.cells[this.sorted].value : row.share) ?? (this.up ? Infinity : -1);
        this.rows.sort((a, b) => this.up ? value(a) - value(b) : value(b) - value(a));
    }

    order(step: number): string {
        return this.sorted !== step ? null : this.up ? "ascending" : "descending";
    }

    colorOf(row: Row): string {
        if (row === this.all) return "var(--erupt-text, #000000d9)";
        return this.looks.paint(row.id);
    }

    pick(row: Row, step: number) {
        return row === this.all ? {step} : {step, part: row.group.part, group: row.group.name};
    }

    who(row: Row, step: number): string {
        const did = this.say("who_did", {name: this.steps[step].name});
        return row === this.all ? did : `${row.name} · ${did}`;
    }

}
