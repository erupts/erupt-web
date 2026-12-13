import {NgModule} from '@angular/core';

// ng-zorro modules
import {NzIconModule, NzIconService} from 'ng-zorro-antd/icon';
import {
    AlignCenterOutline,
    AlignLeftOutline,
    AlignRightOutline,
    AppstoreAddOutline,
    BorderOutline,
    ClockCircleOutline,
    DisconnectOutline,
    ExpandOutline,
    FontSizeOutline,
    GlobalOutline,
    LineOutline,
    PictureOutline,
    SelectOutline,
    SnippetsOutline,
    UndoOutline,
    UnlockOutline,
    VerticalAlignBottomOutline,
    VerticalAlignTopOutline,
    VideoCameraOutline
} from "@ant-design/icons-angular/icons";
import {NzCardModule} from 'ng-zorro-antd/card';
import {SharedModule} from "@shared/shared.module";
import {NzDatePickerModule} from "ng-zorro-antd/date-picker";
import {NzColorPickerModule} from "ng-zorro-antd/color-picker";
import {NzSliderModule} from "ng-zorro-antd/slider";
import {CommonModule} from "@angular/common";
import {CubeRoutingModule} from "./cube-routing.module";
import {CubePuzzleDashboardComponent} from './view/cube-puzzle-dashboard/cube-puzzle-dashboard.component';
import {AiChatComponent} from "../ai/view/ai-chat/ai-chat.component";
import {CubePuzzleReportConfig} from './view/cube-puzzle-report-config/cube-puzzle-report-config';
import {Gridster, GridsterItem} from "angular-gridster2";
import {NzTooltipDirective} from "ng-zorro-antd/tooltip";
import {CubeReportModule} from "./cube-report.module";
import {CubePuzzleFilterConfig} from "./view/cube-puzzle-filter-config/cube-puzzle-filter-config";
import {CubePuzzleFilterControl} from "./view/cube-puzzle-filter-control/cube-puzzle-filter-control";
import {CubePuzzleDashboardConfig} from "./view/cube-puzzle-dashboard-config/cube-puzzle-dashboard-config";
import {NzEmptyComponent} from "ng-zorro-antd/empty";
import {NzColorPickerComponent} from "ng-zorro-antd/color-picker";
import {CubePuzzleDashboardView} from "./view/cube-puzzle-dashboard-view/cube-puzzle-dashboard-view";
import {CubePuzzleSubModelConfig} from "./view/cube-puzzle-sub-model-config/cube-puzzle-sub-model-config";
import {CubeScreenWidget} from "./view/cube-screen-widget/cube-screen-widget";
import {CubeScreenProps} from "./view/cube-screen-props/cube-screen-props";


@NgModule({
    declarations: [
        CubePuzzleDashboardView,
        CubePuzzleDashboardComponent,
        CubePuzzleFilterConfig,
        CubePuzzleFilterControl,
        CubePuzzleReportConfig,
        CubePuzzleDashboardConfig,
        CubePuzzleSubModelConfig,
        CubeScreenWidget,
        CubeScreenProps,
    ],
    exports: [
        CubePuzzleDashboardComponent
    ],
    imports: [
        CubeReportModule,
        SharedModule,
        NzDatePickerModule,
        NzColorPickerModule,
        NzSliderModule,
        CubeRoutingModule,
        CommonModule,
        Gridster,
        GridsterItem,
        NzCardModule,
        NzIconModule,
        NzTooltipDirective,
        NzEmptyComponent,
        NzColorPickerComponent,
        AiChatComponent
    ]
})
export class CubeModule {

    // The icons of the data screen editor, registered with the lazy module rather than the initial bundle
    constructor(iconService: NzIconService) {
        iconService.addIcon(AlignCenterOutline, AlignLeftOutline, AlignRightOutline, AppstoreAddOutline, BorderOutline,
            ClockCircleOutline, DisconnectOutline, ExpandOutline, FontSizeOutline, GlobalOutline, LineOutline, PictureOutline, SelectOutline, SnippetsOutline, UndoOutline, UnlockOutline, VerticalAlignBottomOutline,
            VerticalAlignTopOutline, VideoCameraOutline);
    }
}
