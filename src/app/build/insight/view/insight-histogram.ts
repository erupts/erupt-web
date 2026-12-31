import {Component, OnInit} from "@angular/core";
import {InsightHistogram as Histogram, InsightMeasure, InsightType} from "../model/insight.model";
import {InsightAnswer} from "./insight-answer";

/**
 * How many people did something how often (distribution), or how long people took from one behavior to the next (interval).
 */
@Component({
    selector: "insight-histogram",
    standalone: false,
    template: `
      <div class="figure"><b>{{ amount(answer.quartiles[1]) }}</b><span>{{ (time ? 'insight.median_time' : 'insight.median') | translate }}</span>
        <b>{{ amount(answer.average) }}</b><span>{{ 'insight.average' | translate }}</span></div>
      <div class="panel">
        <div class="cap"><h3>{{ title }}</h3>
          <span class="note">{{ time ? say('intervals', {n: number(answer.count), m: number(answer.users)}) : say('people_n', {n: number(answer.users)}) }}</span></div>
        <div class="bars">
          @for (bar of answer.bars; track $index) {
            <div class="bar" [class.timed]="time"><span [title]="range(bar)">{{ range(bar) }}</span><span class="track"><i [style.width.%]="bar.count / most * 100"></i></span>
              <em>
                @if (time) {
                  {{ bar.count | number }} · <insight-count [users]="bar.users" [text]="number(bar.users) + ' ' + ('insight.users' | translate)" [pick]="{from: bar.from, to: bar.to}" [name]="title + ' · ' + range(bar)"></insight-count>
                } @else {
                  <insight-count [users]="bar.users" [pick]="{from: bar.from, to: bar.to}" [name]="title + ' · ' + range(bar)"></insight-count>
                }
              </em><small>{{ bar.count / answer.count | percent:'1.0-1' }}</small></div>
          }
        </div>
      </div>
      <p class="note">{{ say('half', {from: amount(answer.quartiles[0]), to: amount(answer.quartiles[2])}) }}</p>`,
    styleUrl: "./insight-answer.less"
})
export class InsightHistogram extends InsightAnswer<Histogram> implements OnInit {

    time: boolean;

    title: string;

    most: number;

    ngOnInit() {
        const {type, measure, steps, value} = this.asked, [first, second] = steps.map(it => this.event(it.event));
        this.time = type === InsightType.INTERVAL;
        this.title = this.time ? `${first} → ${second}` : measure === InsightMeasure.VALUE ? `${first} · ${this.property(value)}` : `${first} · ${this.say("measure." + measure)}`;
        this.most = Math.max(...this.answer.bars.map(it => it.count));
    }

    amount(value: number): string {
        return this.time ? this.span(value) : this.number(value, 2);
    }

    range({from, to}: Histogram["bars"][number]): string {
        if (from == null) return "< " + this.amount(to);
        if (to == null) return "≥ " + this.amount(from);
        // times and days are whole: up to the next bar is to the one before it
        if (this.time || this.asked.measure === InsightMeasure.VALUE) return `${this.amount(from)} – ${this.amount(to)}`;
        return to - from === 1 ? this.amount(from) : `${this.amount(from)} – ${this.amount(to - 1)}`;
    }

}
