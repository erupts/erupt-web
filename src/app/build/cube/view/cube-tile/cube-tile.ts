import {Component, inject, Injectable, Input, ViewChild} from "@angular/core";
import {_HttpClient} from "@delon/theme";
import {I18NService} from "@core";
import {EMPTY, Observable, of} from "rxjs";
import {catchError, filter, tap} from "rxjs/operators";
import {R} from "@shared/model/api.model";
import {WidgetHue} from "@shared/model/widget.model";
import {WidgetLoader} from "../../../../routes/home/widget-loader.service";
import {CubeMeta, indexMeta} from "../../model/cube.model";
import {CubeQuery} from "../../model/cube-query.model";
import {applyFilterDefaults, CubeTiled, DashboardDSL, isEmptyValue, ReportDSL, ReportType} from "../../model/dashboard.model";
import {CubeApiService} from "../../service/cube-api.service";
import {CubePuzzleReport} from "../cube-puzzle-report/cube-puzzle-report";

// px, of the number tiles
const FIGURE = 30;

/**
 * Answers a chart through its tile: the server holds the query to this chart, and to the menu that opens its dashboard.
 */
@Injectable()
export class TileApi extends CubeApiService {

    tile: CubeTiled;

    // the id of the tile on the home page, for who may not open the dashboard
    given: string;

    // when the data shown is from
    at: Date;

    // why the last query brought nothing
    failed: string;

    private loader = inject(WidgetLoader);

    constructor(http: _HttpClient) {
        super(http);
    }

    override cubeMetadata(): Observable<R<CubeMeta>> {
        return of({success: true, message: null, data: this.tile.meta});
    }

    // one that fails never reaches the chart, which keeps what it has drawn
    override query(query: CubeQuery): Observable<R<Record<string, any>[]>> {
        const failed = (message: string) => this.failed = message || "home.widget.failed";
        return this.loader.load("cube.chart", {chart: `${this.tile.dashboard.code}/${this.tile.report.id}`, query}, this.given).pipe(
            tap(res => res.success === false ? failed(res.message) : (this.failed = null, this.at = new Date())),
            filter(res => res.success !== false),
            catchError(() => {
                failed(null);
                return EMPTY;
            })) as Observable<R<Record<string, any>[]>>;
    }

}

/**
 * A chart of a dashboard on a workbench: its name, which opens the dashboard as the chart itself does, and the chart.
 */
@Component({
    selector: "cube-tile",
    standalone: false,
    template: `
      @if (single) {
        <widget-number [routerLink]="api.given ? null : link" [name]="title || tile.name" [icon]="icon" [hue]="hue" [move]="moved" [warn]="!!api.failed"
                       [note]="unasked ? ('cube.tile.required' | translate) : api.failed ? (api.at ? ('home.widget.from' | translate).replace('{time}', (api.at | date:'HH:mm')) : (api.failed | translate)) : tile.dashboard.name">
          @for (it of unasked ? [] : [drawn]; track it) {
            <ng-container [ngTemplateOutlet]="drawing"/>
          }
        </widget-number>
      } @else {
      <header>
        <a [routerLink]="api.given ? null : link" [title]="title || tile.name">{{ title || tile.name }}</a>
        @if (api.failed && api.at) {
          <span class="old">{{ ('home.widget.from' | translate).replace('{time}', (api.at | date:'HH:mm')) }}</span>
        } @else if (!tile.figure) {
          <span [title]="tile.dashboard.name">{{ tile.dashboard.name }}</span>
        }
      </header>
      @if (unasked) {
        <div class="none" [routerLink]="api.given ? null : link" tabindex="-1">{{ 'cube.tile.required' | translate }}</div>
      } @else {
        @if (api.failed && !api.at) {
          <div class="none">
            {{ api.failed | translate }}
            <button type="button" nz-button nzType="link" nzSize="small" (click)="chart.refresh()">{{ 'home.widget.retry' | translate }}</button>
          </div>
        }
        <!-- another chart starts over, the same one asks again -->
        @for (it of [drawn]; track it) {
          <div class="drawn" [hidden]="api.failed && !api.at" [routerLink]="api.given ? null : link" tabindex="-1"><ng-container [ngTemplateOutlet]="drawing"/></div>
        }
      }
      }
      <ng-template #drawing>
        <cube-puzzle-report [report]="report" [dsl]="dsl" [dashboard]="tile.dashboard" [filters]="tile.filters" [cubeMeta]="tile.meta" [enableDrill]="false"/>
      </ng-template>`,
    styleUrl: "./cube-tile.less",
    host: {"[class.single]": "single", "[class.given]": "!!api.given", "[class.group]": "tile.report.type === group"},
    providers: [TileApi, {provide: CubeApiService, useExisting: TileApi}]
})
export class CubeTile {

    group = ReportType.KPI_GROUP;

    // given to the tile in place of the name of the chart
    @Input() title: string;

    // of a number card
    @Input() icon: string;

    @Input() hue: WidgetHue;

    @Input() set given(given: string) {
        this.api.given = given;
    }

    @ViewChild(CubePuzzleReport) chart: CubePuzzleReport;

    tile: CubeTiled;

    report: ReportDSL;

    dsl: DashboardDSL;

    link: string[];

    // the chart as it was drawn, to tell another one by
    drawn: string;

    // a filter the dashboard insists on has no default: there is nothing to ask with
    unasked: boolean;

    constructor(public api: TileApi, private i18n: I18NService) {
    }

    // one number, drawn as the other number cards are
    get single(): boolean {
        return this.tile.figure && this.tile.report.type !== ReportType.KPI_GROUP;
    }

    // beside the period the dashboard compares it with
    get moved(): string {
        const percent = this.chart?.trend(this.chart.figureFields[0]);
        return percent ? `${percent > 0 ? "▲" : "▼"} ${Math.abs(percent).toFixed(1)}%` : null;
    }

    @Input() set data(tile: CubeTiled) {
        const drawn = JSON.stringify(tile), same = drawn === this.drawn;
        this.drawn = drawn;
        this.tile = this.api.tile = tile;
        this.link = ["/cube", tile.dashboard.code];
        // the name is written once, above
        this.report = {...tile.report, title: null, ui: {format: {thousands: true, locale: this.i18n.currentLang}, ...tile.report.ui, ...tile.figure && {fontSize: FIGURE}}};
        this.dsl = {settings: {}, subModels: tile.subModels, filters: tile.filters};
        indexMeta(tile.meta);
        applyFilterDefaults(tile.filters ??= []);
        this.unasked = tile.filters.some(it => it.notNull && !it.hidden && isEmptyValue(it.value));
        same ? setTimeout(() => this.chart?.refresh()) : this.api.at = this.api.failed = null;
    }

}
