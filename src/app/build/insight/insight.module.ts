import {NgModule} from '@angular/core';
import {CommonModule} from "@angular/common";
import {NzDatePickerModule} from "ng-zorro-antd/date-picker";
import {SharedModule} from "@shared/shared.module";
import {InsightRoutingModule} from "./insight-routing.module";
import {InsightApiService} from "./service/insight-api.service";
import {InsightPage} from "./view/insight-page";
import {InsightAudience} from "./view/insight-audience";
import {InsightRuleEditor} from "./view/insight-rule-editor";
import {InsightPortrait} from "./view/insight-portrait";
import {InsightFilters} from "./view/insight-filters";
import {InsightEvent} from "./view/insight-event";
import {InsightTrend} from "./view/insight-trend";
import {InsightFunnel} from "./view/insight-funnel";
import {InsightCohorts} from "./view/insight-cohorts";
import {InsightHistogram} from "./view/insight-histogram";
import {InsightPath} from "./view/insight-path";
import {InsightJourney} from "./view/insight-journey";
import {InsightUser} from "./view/insight-user";
import {InsightValue} from "./view/insight-value";
import {InsightAttribution} from "./view/insight-attribution";
import {InsightExperiment} from "./view/insight-experiment";
import {InsightPeople} from "./view/insight-people";
import {InsightCount} from "./view/insight-count";
import {InsightValues} from "./view/insight-values";
import {InsightAnswered} from "./view/insight-answered";
import {InsightSample} from "./view/insight-sample";
import {InsightKeep} from "./view/insight-keep";
import {InsightTile} from "./view/insight-tile";
import {InsightDates} from "./view/insight-dates";
import {InsightProperty} from "./view/insight-property";
import {InsightWhy} from "./view/insight-why";
import {InsightKey} from "./view/insight-key";
import {InsightLines} from "./view/insight-lines";
import {InsightConversions} from "./view/insight-conversions";

@NgModule({
    declarations: [
        InsightPage,
        InsightAudience,
        InsightRuleEditor,
        InsightPortrait,
        InsightFilters,
        InsightEvent,
        InsightTrend,
        InsightFunnel,
        InsightCohorts,
        InsightHistogram,
        InsightPath,
        InsightJourney,
        InsightUser,
        InsightValue,
        InsightAttribution,
        InsightExperiment,
        InsightPeople,
        InsightCount,
        InsightValues,
        InsightAnswered,
        InsightSample,
        InsightKeep,
        InsightTile,
        InsightDates,
        InsightProperty,
        InsightWhy,
        InsightKey,
        InsightLines,
        InsightConversions,
    ],
    imports: [
        CommonModule,
        NzDatePickerModule,
        SharedModule,
        InsightRoutingModule
    ],
    providers: [InsightApiService]
})
export class InsightModule {
}

// what the home page draws the tiles of this module with
export {InsightTile as ModuleTile};
