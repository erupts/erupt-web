import {Component, Input, OnInit} from "@angular/core";
import {I18NService} from "@core";
import {InsightCatalog, InsightType} from "../model/insight.model";
import {fill} from "./insight-rules";
import {InsightLooks} from "./insight-looks";
import {InsightCrowds} from "./insight-crowds";
import {sampleCards, sampleOf, sampleSource} from "./insight-samples";

/**
 * What a page is for and what its answers look like, while it has none: a made-up one, marked as such and out of reach.
 */
@Component({
    selector: "insight-sample",
    standalone: false,
    template: `
      <div class="head"><b>{{ 'insight.about.' + type | translate }}</b><span>{{ start }}</span></div>
      <div class="sample" inert aria-hidden="true">
        <em>{{ 'insight.sample' | translate }}</em>
        <div>
          @switch (type) {
            @case (types.COHORT) {
              <div class="figure"><b>{{ size | number }}</b><span>{{ share }}</span></div>
              <insight-portrait [source]="source" [cards]="cards"></insight-portrait>
            }
            @case (types.TAG) { <insight-audience [source]="source" [tag]="true" [id]="source.tags[0].kept.id" [sample]="true"></insight-audience> }
            @default { <insight-answered [answer]="made.answer" [asked]="made.asked" [source]="source"></insight-answered> }
          }
        </div>
      </div>`,
    styleUrls: ["./insight-answer.less", "./insight-sample.less"],
    providers: [InsightLooks, {provide: InsightCrowds, useValue: null}]
})
export class InsightSample implements OnInit {

    @Input() type: InsightType;

    types = InsightType;

    start: string;

    // of a cohort: how many they are, and of everyone
    size = 631;

    share: string;

    source: InsightCatalog;

    made: ReturnType<typeof sampleOf>;

    cards: ReturnType<typeof sampleCards>;

    constructor(private i18n: I18NService) {
    }

    ngOnInit() {
        const say = (key: string) => this.i18n.fanyi("insight." + key), people = this.type === InsightType.COHORT || this.type === InsightType.TAG;
        this.start = fill(say("sample_start"), {button: say(people ? "cohort_count" : "run")});
        this.share = fill(say("of_all"), {share: "42.1%"});
        this.source = sampleSource(say);
        if (this.type === InsightType.COHORT) this.source.tags = [];
        this.cards = sampleCards(say);
        this.made = sampleOf(this.type, say);
    }

}
