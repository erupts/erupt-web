import {Component, OnInit} from "@angular/core";
import {InsightExperiment as Experiment, InsightVariant, Verdict} from "../model/insight.model";
import {InsightAnswer} from "./insight-answer";

// the steps an axis may have, in shares; a few of them to each side
const STEPS = [.0005, .001, .0025, .005, .01, .02, .05, .1, .2, .5, 1];

const SIDE = 3;

/**
 * The variants of an experiment beside its control: which is better, and how far off that may be.
 */
@Component({
    selector: "insight-experiment",
    standalone: false,
    templateUrl: "./insight-experiment.html",
    styleUrls: ["./insight-answer.less", "./insight-experiment.less"]
})
export class InsightExperiment extends InsightAnswer<Experiment> implements OnInit {

    verdict = Verdict;

    control: InsightVariant;

    others: InsightVariant[];

    best: InsightVariant;

    worse: boolean;

    few: boolean;

    ticks: number[] = [];

    // the axis reaches this far to each side of nothing
    private reach: number;

    ngOnInit() {
        [this.control, ...this.others] = this.answer.variants;
        const of = (verdict: Verdict) => this.others.filter(it => it.verdict === verdict);
        this.best = of(Verdict.BETTER).sort((a, b) => b.lift - a.lift)[0];
        this.worse = of(Verdict.WORSE).length > 0;
        this.few = of(Verdict.FEW).length > 0;
        const known = this.others.filter(it => it.verdict !== Verdict.FEW);
        if (!known.length) return;
        this.reach = Math.max(...known.flatMap(it => [Math.abs(it.low), Math.abs(it.high)]), .0005) * 1.1;
        const step = STEPS.find(it => this.reach / it <= SIDE + .5) ?? 1, side = Math.floor(this.reach / step);
        this.ticks = Array.from({length: side * 2 + 1}, (_, i) => (i - side) * step);
    }

    // nothing at the top is sure: too few people everywhere is not "no difference"
    get conclusion(): string {
        if (this.best) return this.say("ab_better", {name: this.best.name});
        if (!this.others.length) return this.say("ab_alone");
        if (this.others.every(it => it.verdict === Verdict.FEW)) return this.say("ab_few");
        return this.worse ? this.say("ab_none_better", {name: this.control.name}) : this.say("ab_unclear");
    }

    rate({converted, users}: InsightVariant): number {
        return converted / users;
    }

    // between the ends, not at one of them: where the middle of what is likely lies
    off(it: InsightVariant): number {
        return this.rate(it) - this.rate(this.control);
    }

    x(share: number): string {
        return 50 + share / this.reach * 50 + "%";
    }

    points(share: number): string {
        return (share > 0 ? "+" : share < 0 ? "−" : "") + this.number(Math.abs(share) * 100, 2);
    }

    chance(p: number): string {
        return p < .001 ? "p < 0.001" : "p = " + p.toFixed(3);
    }

}
