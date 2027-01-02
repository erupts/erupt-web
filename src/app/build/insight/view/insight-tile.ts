import {Component, Input} from "@angular/core";
import {InsightQuery, InsightTiled, InsightType} from "../model/insight.model";
import {counted} from "../service/insight-api.service";
import {days} from "./insight-keep";
import {InsightLooks} from "./insight-looks";
import {nobody} from "./insight-kinds";
import {fill} from "./insight-rules";

/**
 * A kept analysis on a workbench: its name, which opens it, its days and its answer drawn small.
 */
@Component({
    selector: "insight-tile",
    standalone: false,
    template: `
      <header>
        <a [routerLink]="given ? null : ['/insight', saved.type.toLowerCase()]" [queryParams]="{saved: saved.id}" [title]="title || saved.name">{{ title || saved.name }}</a>
        <span>{{ saved.days ? fill('insight.user_days' | translate, {n: saved.days}) : days(saved.from, saved.to) }}</span>
      </header>
      @if (empty) {
        <div class="none"><i class="fa fa-filter" aria-hidden="true"></i>{{ 'insight.none' | translate }}</div>
      } @else {
        <!-- another answer starts over -->
        @for (it of [tile]; track it) {
          <div class="drawn"><insight-answered [answer]="answer" [asked]="asked" [source]="it.source" [stages]="saved.setup.own.many"></insight-answered></div>
        }
      }`,
    styleUrl: "./insight-tile.less",
    providers: [InsightLooks]
})
export class InsightTile {

    fill = fill;

    days = days;

    // given to the tile in place of the name of the analysis
    @Input() title: string;

    // on the home page for everyone, whose own page is not the user's to open
    @Input() given: string;

    tile: InsightTiled;

    answer: any;

    asked: InsightQuery;

    empty: boolean;

    @Input() set data(tile: InsightTiled) {
        this.tile = tile;
        this.answer = counted(tile.answer);
        this.asked = tile.query;
        // a table of steps by groups has no room here: the steps alone
        if (tile.query.type === InsightType.FUNNEL) {
            this.answer = {...this.answer, groups: null};
            this.asked = {...tile.query, group: null};
        }
        this.empty = nobody(tile.query.type, this.answer);
    }

    get saved() {
        return this.tile.saved;
    }

}
