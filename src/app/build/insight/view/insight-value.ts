import {Component, OnInit} from "@angular/core";
import {InsightSegment, InsightValue as Value} from "../model/insight.model";
import {InsightAnswer} from "./insight-answer";

/**
 * People in eight segments, by whether they paid lately, often and much beside the average.
 */
@Component({
    selector: "insight-value",
    standalone: false,
    template: `
      <div class="figure"><b>{{ best / answer.all.users | percent:'1.0-1' }}</b><span>{{ say('rfm_figure', {share: share(bestValue)}) }}</span></div>
      <div class="panel">
        <div class="cap"><h3>{{ 'insight.rfm_title' | translate }}</h3><span class="note">{{ say('rfm_average', {days: number(answer.all.days, 1), times: number(answer.all.times, 1), value: number(answer.all.value / answer.all.users, 2)}) }}</span></div>
        <div class="scroll">
          <table>
            <thead>
            <tr>
              <th>{{ 'insight.segment' | translate }}</th><th>{{ 'insight.size' | translate }}</th><th class="wide">{{ 'insight.share' | translate }}</th>
              <th>{{ 'insight.amount' | translate }}</th><th>{{ 'insight.amount_share' | translate }}</th><th>{{ 'insight.rfm_days' | translate }}</th>
              <th>{{ 'insight.rfm_times' | translate }}</th><th>{{ 'insight.rfm_each' | translate }}</th>
            </tr>
            </thead>
            <tbody>
            @for (it of segments; track it.code) {
              <tr>
                <td>{{ 'insight.rfm.' + it.code | translate }}<small>{{ traits(it) }}</small></td>
                <td><insight-count [users]="it.users" [pick]="{step: at(it)}" [name]="'insight.rfm.' + it.code | translate"></insight-count></td>
                <td class="wide"><span class="track"><i [style.width.%]="it.users / most * 100"></i></span><small>{{ it.users / answer.all.users | percent:'1.0-1' }}</small></td>
                <td>{{ number(it.value, 2) }}</td>
                <td>{{ share(it.value) }}</td>
                <td>{{ number(it.days, 1) }}</td>
                <td>{{ number(it.times, 1) }}</td>
                <td>{{ number(it.value / it.users, 2) }}</td>
              </tr>
            }
            </tbody>
          </table>
        </div>
      </div>
      <p class="note">{{ 'insight.rfm_note' | translate }}</p>`,
    styleUrl: "./insight-answer.less",
    styles: ".wide {min-width: 140px; text-align: left;}"
})
export class InsightValue extends InsightAnswer<Value> implements OnInit {

    segments: (InsightSegment & { code: string })[];

    most: number;

    best = 0;

    bestValue = 0;

    ngOnInit() {
        const code = ({recent, frequent, valuable}: InsightSegment) => [recent, frequent, valuable].map(Number).join("");
        // who pays much first, of them who came lately and often
        this.segments = this.answer.segments.map(it => ({...it, code: code(it)})).sort((a, b) => Number(b.valuable) - Number(a.valuable) || b.code.localeCompare(a.code));
        this.most = Math.max(...this.segments.map(it => it.users));
        const best = this.segments.find(it => it.code === "111");
        if (best) [this.best, this.bestValue] = [best.users, best.value];
    }

    // as the backend numbers the segments
    at({recent, frequent, valuable}: InsightSegment): number {
        return (recent ? 4 : 0) + (frequent ? 2 : 0) + (valuable ? 1 : 0);
    }

    share(value: number): string {
        return this.answer.all.value ? this.number(value / this.answer.all.value * 100, 1) + "%" : "–";
    }

    traits({recent, frequent, valuable}: InsightSegment): string {
        return [recent ? "recent" : "recent_not", frequent ? "frequent" : "frequent_not", valuable ? "valuable" : "valuable_not"].map(it => this.say("rfm." + it)).join(" · ");
    }

}
