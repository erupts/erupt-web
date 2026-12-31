import {Component, OnInit} from "@angular/core";
import {AttributionModel, InsightAttribution as Attribution} from "../model/insight.model";
import {InsightAnswer} from "./insight-answer";

interface Share {
    goals: number;
    value: number;
}

/**
 * What each touch is worth in each way to share a goal among those before it, all on one scale.
 */
@Component({
    selector: "insight-attribution",
    standalone: false,
    templateUrl: "./insight-attribution.html",
    styleUrls: ["./insight-answer.less", "./insight-attribution.less"]
})
export class InsightAttribution extends InsightAnswer<Attribution> implements OnInit {

    models = [AttributionModel.FIRST, AttributionModel.LAST, AttributionModel.LINEAR, AttributionModel.POSITION, AttributionModel.DECAY].map(id => ({id, key: "insight.model." + AttributionModel[id]}));

    model = AttributionModel.LINEAR;

    by: keyof Share = "goals";

    title: string;

    // unknown: the touch's property has no value
    rows: { name: string, unknown: boolean, rest: boolean, shares: Share[] }[] = [];

    // there are more groups than the ones listed
    cut: boolean;

    untouched: Share;

    ngOnInit() {
        const {steps, group} = this.asked;
        this.title = group ? this.say("touch_worth", {by: this.property(group)}) : this.say("touch_worth_event");
        this.rows = this.answer.touches.map(it => ({
            name: it.rest ? this.say("other") : group ? this.held(it.group) : this.event(steps[it.step].event),
            unknown: !!group && !it.rest && it.group == null, rest: it.rest, shares: it.shares
        }));
        this.cut = this.rows.some(it => it.rest);
        const {goals, value, touched} = this.answer;
        // what no touch was given, but for what adding up fractions leaves
        this.untouched = {goals: goals - touched, value: goals === touched ? 0 : Math.max(0, value - this.rows.reduce((sum, it) => sum + it.shares[AttributionModel.FIRST].value, 0))};
        this.sort();
    }

    sort(model = this.model) {
        this.model = model;
        this.rows.sort((a, b) => Number(a.rest) - Number(b.rest) || Number(a.unknown) - Number(b.unknown) || b.shares[model][this.by] - a.shares[model][this.by]);
    }

    get most(): number {
        return Math.max(...this.rows.flatMap(it => it.shares.map(share => share[this.by])), 0) || 1;
    }

    share(value: number): number {
        return value / (this.answer[this.by] || 1);
    }

}
