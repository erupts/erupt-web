import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';

import {BiRoutingModule} from './bi-routing.module';
import {SharedModule} from "@shared/shared.module";
import {NzDatePickerModule} from "ng-zorro-antd/date-picker";
import {NzTreeModule} from "ng-zorro-antd/tree";
import {NzTimePickerModule} from "ng-zorro-antd/time-picker";
import {DimensionComponent} from './dimension/dimension.component';
import {BiDataService} from "./service/data.service";
import {ChartComponent} from './chart/chart.component';
import {ChoiceComponent} from './components/choice/choice.component';
import {ReferenceComponent} from "./components/reference/reference.component";
import {CascadeComponent} from './components/cascade/cascade.component';
import {ChartTableComponent} from './chart-table/chart-table.component';
import {DrillComponent} from './drill/drill.component';
import {NzResultModule} from "ng-zorro-antd/result";
import {NzEmptyModule} from "ng-zorro-antd/empty";
import {NzStatisticModule} from "ng-zorro-antd/statistic";
import {NzCascaderModule} from "ng-zorro-antd/cascader";
import {SearchSeComponent} from "./components/search-se/search-se.component";
import {NzPipesModule} from "ng-zorro-antd/pipes";
import {SkeletonComponent} from "./skeleton/skeleton.component";
import {ReferenceTableComponent} from './components/reference-table/reference-table.component';

@NgModule({
    declarations: [SkeletonComponent, DimensionComponent, ReferenceComponent, ChartComponent,
        ChoiceComponent, CascadeComponent, ChartTableComponent, DrillComponent, SearchSeComponent,
        ReferenceComponent,
        DrillComponent,
        ReferenceTableComponent],
    imports: [
        CommonModule,
        BiRoutingModule,
        SharedModule,
        NzDatePickerModule,
        NzTreeModule,
        NzTimePickerModule,
        NzResultModule,
        NzEmptyModule,
        NzStatisticModule,
        NzCascaderModule,
        NzPipesModule
    ],
    providers: [
        BiDataService
    ]
})
export class BiModule {
}
