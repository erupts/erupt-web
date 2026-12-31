import {Component, inject, Input, OnInit} from "@angular/core";
import {InsightCrowd, InsightFunnel, InsightLeft} from "../model/insight.model";
import {InsightAnswer} from "./insight-answer";
import {InsightCrowds} from "./insight-crowds";

/**
 * How far people came through the stages, and who stopped at each.
 */
@Component({
    selector: "insight-journey",
    standalone: false,
    templateUrl: "./insight-journey.html",
    styleUrls: ["./insight-answer.less", "./insight-journey.less"]
})
export class InsightJourney extends InsightAnswer<InsightFunnel> implements OnInit {

    // the stages as they are named now
    @Input() stages: { name?: string }[];

    crowds = inject(InsightCrowds, {optional: true});

    // the stage looked at, and those who stopped there
    at: number;

    crowd: InsightCrowd;

    // the one of them the page was left for
    user: string;

    ngOnInit() {
        // where most are lost
        const lost = this.answer.users.slice(0, -1).map((_, i) => this.stay(i));
        const left: InsightLeft = history.state?.left, back = left && !left.drawer && JSON.stringify(left.asked) === JSON.stringify(this.asked);
        this.user = back ? left.user : null;
        this.look(back ? left.crowd.pick.step : lost.indexOf(Math.max(...lost)));
    }

    name(stage: number): string {
        return this.stages[stage]?.name?.trim() || this.say("stage_n", {n: stage + 1});
    }

    events(stage: number): string {
        const {event, or} = this.asked.steps[stage];
        return [event, ...(or ?? []).map(it => it.event)].map(it => this.event(it)).join(" / ");
    }

    last(stage: number): boolean {
        return stage === this.answer.users.length - 1;
    }

    stay(stage: number): number {
        const {users} = this.answer;
        return users[stage] - (users[stage + 1] ?? 0);
    }

    look(stage: number) {
        this.at = stage;
        this.crowd = {asked: this.asked, pick: {step: stage, stopped: true}, users: this.stay(stage), title: this.say(this.last(stage) ? "people_done" : "people_stopped", {name: this.name(stage)})};
    }

}
