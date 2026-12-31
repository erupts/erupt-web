import {Component, Input} from "@angular/core";
import {InsightCatalog, InsightQuery, InsightType} from "../model/insight.model";

/**
 * An answer, drawn the way its type is.
 */
@Component({
    selector: "insight-answered",
    standalone: false,
    template: `
      @switch (asked.type) {
        @case (types.EVENT) { <insight-trend [answer]="answer" [asked]="asked" [source]="source"></insight-trend> }
        @case (types.FUNNEL) { <insight-funnel [answer]="answer" [asked]="asked" [source]="source"></insight-funnel> }
        @case (types.PATH) { <insight-path [answer]="answer" [asked]="asked" [source]="source"></insight-path> }
        @case (types.JOURNEY) { <insight-journey [answer]="answer" [asked]="asked" [source]="source" [stages]="stages"></insight-journey> }
        @case (types.RFM) { <insight-value [answer]="answer" [asked]="asked" [source]="source"></insight-value> }
        @case (types.ATTRIBUTION) { <insight-attribution [answer]="answer" [asked]="asked" [source]="source"></insight-attribution> }
        @case (types.EXPERIMENT) { <insight-experiment [answer]="answer" [asked]="asked" [source]="source"></insight-experiment> }
        @case (types.DISTRIBUTION) { <insight-histogram [answer]="answer" [asked]="asked" [source]="source"></insight-histogram> }
        @case (types.INTERVAL) { <insight-histogram [answer]="answer" [asked]="asked" [source]="source"></insight-histogram> }
        @default { <insight-cohorts [answer]="answer" [asked]="asked" [source]="source"></insight-cohorts> }
      }`
})
export class InsightAnswered {

    types = InsightType;

    @Input() answer: any;

    @Input() asked: InsightQuery;

    @Input() source: InsightCatalog;

    // a journey's, as they are named now
    @Input() stages: { name?: string }[] = [];

}
