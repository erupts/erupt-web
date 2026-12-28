import {NgModule} from '@angular/core';
import {CommonModule} from "@angular/common";
import {NzAutocompleteModule} from "ng-zorro-antd/auto-complete";
import {NzBadgeModule} from "ng-zorro-antd/badge";
import {NzCodeEditorModule} from "ng-zorro-antd/code-editor";
import {NzIconService} from "ng-zorro-antd/icon";
import {NzRateModule} from "ng-zorro-antd/rate";
import {
    AppstoreOutline,
    BarChartOutline,
    BgColorsOutline,
    CalendarOutline,
    CheckCircleOutline,
    CheckSquareOutline,
    CloudUploadOutline,
    CodeOutline,
    DownCircleOutline,
    DragOutline,
    EditOutline,
    EnvironmentOutline,
    FieldNumberOutline,
    FontSizeOutline,
    HighlightOutline,
    LayoutOutline,
    LineOutline,
    ProjectOutline,
    ReadOutline,
    SelectOutline,
    SlidersOutline,
    SmileOutline,
    StarOutline,
    TableOutline,
    TagsOutline,
    UploadOutline
} from "@ant-design/icons-angular/icons";
import {SharedModule} from "@shared/shared.module";
import {NzDatePickerModule} from "ng-zorro-antd/date-picker";
import {NzSliderModule} from "ng-zorro-antd/slider";
import {EruptModule} from "../erupt/erupt.module";
import {DesignerRoutingModule} from "./designer-routing.module";
import {DesignerComponent} from "./designer.component";
import {DesignerService} from "./service/designer.service";

@NgModule({
    declarations: [
        DesignerComponent
    ],
    providers: [
        DesignerService
    ],
    imports: [
        CommonModule,
        SharedModule,
        NzDatePickerModule,
        NzSliderModule,
        EruptModule,
        NzRateModule,
        NzBadgeModule,
        NzAutocompleteModule,
        NzCodeEditorModule,
        DesignerRoutingModule
    ]
})
export class DesignerModule {

    // Self-register designer icons inside the lazy module to avoid bloating the initial bundle
    constructor(iconService: NzIconService) {
        iconService.addIcon(AppstoreOutline, BarChartOutline, BgColorsOutline, CalendarOutline, CheckCircleOutline,
            CheckSquareOutline, CloudUploadOutline, CodeOutline, DownCircleOutline, DragOutline, EditOutline,
            EnvironmentOutline, FieldNumberOutline, FontSizeOutline, HighlightOutline, LayoutOutline, LineOutline,
            ProjectOutline, ReadOutline, SelectOutline, SlidersOutline, SmileOutline, StarOutline, TableOutline, TagsOutline, UploadOutline);
    }

}
