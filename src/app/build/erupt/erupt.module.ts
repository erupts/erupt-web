import {NgModule} from "@angular/core";
import {CommonModule} from "@angular/common";
import {SharedModule} from "@shared/shared.module";
import {NzDatePickerModule} from "ng-zorro-antd/date-picker";
import {NzTreeModule} from "ng-zorro-antd/tree";
import {NzTimePickerModule} from "ng-zorro-antd/time-picker";
import {NzColorPickerModule} from "ng-zorro-antd/color-picker";
import {NzTransferModule} from "ng-zorro-antd/transfer";
import {NzSliderModule} from "ng-zorro-antd/slider";
import {NzAutocompleteModule} from "ng-zorro-antd/auto-complete";
import {NzCarouselModule} from "ng-zorro-antd/carousel";
import {NzMentionModule} from "ng-zorro-antd/mention";
import {NzCollapseModule} from "ng-zorro-antd/collapse";
import {NzAffixModule} from "ng-zorro-antd/affix";
import {HttpClientModule} from "@angular/common/http";
import {DragDropModule} from "@angular/cdk/drag-drop";
import {GanttHostComponent} from "./vis/gantt/gantt-host.component";
import {DataHandlerService} from "./service/data-handler.service";
import {EditTypeComponent} from "./components/edit-type/edit-type.component";
import {ScopeFormComponent} from "./components/scope-form/scope-form.component";
import {ScopeGateComponent} from "./view/scope-gate/scope-gate.component";
import {PrintTypeComponent} from "./components/print-type/print-type";
import {PrintConfigBarComponent} from "./components/print-type/print-config-bar";
import {ViewTypeComponent} from "./components/view-type/view-type.component";
import {TabTableComponent} from "./components/tab-table/tab-table.component";
import {TabGridComponent} from "./components/tab-grid/tab-grid.component";
import {RowGridComponent} from "./components/row-grid/row-grid.component";
import {KeepTypedDirective} from "./components/edit-type/keep-typed.directive";
import {MarksDirective, RowFormDirective, SeenDirective, FreshDirective} from "./components/row-grid/seen.directive";
import {SheetComponent} from "./vis/sheet/sheet.component";
import {SheetOpsComponent} from "./vis/sheet/sheet-ops.component";
import {SheetTintsComponent} from "./vis/sheet/sheet-tints.component";
import {TableViewsComponent} from "./view/table/table-views.component";
import {MultiFormComponent} from "./components/multi-form/multi-form.component";
import {TreeSelectComponent} from "./components/tree-select/tree-select.component";
import {ExcelImportComponent} from "./components/excel-import/excel-import.component";
import {BatchEditComponent} from "./components/batch-edit/batch-edit.component";
import {ReferenceTableComponent} from "./components/reference-table/reference-table.component";
import {MapEditComponent} from "./components/map-edit/map-edit.component";
import {EruptRoutingModule} from "./erupt-routing.module";
import {TreeComponent} from "./view/tree/tree.component";
import {FlowModelComponent} from "./components/flow-model/flow-model.component";
import {TableViewComponent} from "./view/table-view/table-view.component";
import {TabsPageComponent} from "./view/tabs-page/tabs-page.component";
import {EditComponent} from "./view/edit/edit.component";
import {FormModalService} from "./service/form-modal.service";
import {RecordCommentComponent} from "./components/record-comment/record-comment.component";
import {RecordRevisionComponent} from "./components/record-revision/record-revision.component";
import {TableComponent} from './view/table/table.component';
import {LayoutTreeComponent} from './view/layout-tree/layout-tree.component';
import {FormViewComponent} from './view/form-view/form-view.component';
import {CodeEditorComponent} from './components/code-editor/code-editor.component';
import {EruptUeditorComponent} from './components/ueditor/erupt-ueditor.component';
import {TabTreeComponent} from './components/tab-tree/tab-tree.component';
import {CheckboxComponent} from './components/checkbox/checkbox.component';
import {TransferComponent} from './components/transfer/transfer.component';
import {NzResizableModule} from 'ng-zorro-antd/resizable';
import {SafeTemplateComponent} from './components/safe-template/safe-template.component';
import {DateComponent} from './components/date/date.component';
import {MarkdownComponent} from './components/markdown/markdown.component';
import {AiAssistComponent} from './components/ai-assist/ai-assist.component';
import {UiBuildService} from "./service/ui-build.service";
import {OperationService} from "./service/operation.service";
import {ChoiceComponent} from "./components/choice/choice.component";
import {TagsComponent} from "./components/tags/tags.component";
import {KeyValueComponent} from "./components/key-value/key-value.component";
import {TextareaComponent} from "./components/textarea/textarea.component";
import {CardComponent} from './vis/card/card.component';
import {BoardComponent} from './vis/board/board.component';
import {NzCodeEditorModule} from "ng-zorro-antd/code-editor";
import {WidgetFormComponent} from "./components/widget-form/widget-form.component";
import {SearchComponent} from './components/search/search.component';
import {AutoCompleteComponent} from './components/auto-complete/auto-complete.component';
import {ReferenceComponent} from './components/reference/reference.component';
import {NzPipesModule} from "ng-zorro-antd/pipes";
import {NzHighlightPipe} from "ng-zorro-antd/core/highlight";
import {NzImageModule} from "ng-zorro-antd/image";
import {SearchSeComponent} from "./components/search-se/search-se.component";
import {NzQRCodeModule} from "ng-zorro-antd/qr-code";
import {NzRateModule} from "ng-zorro-antd/rate";
import {AttachmentSelectComponent} from './components/attachment-select/attachment-select.component';
import {NzEmptyModule} from "ng-zorro-antd/empty";
import {MultiChoiceComponent} from './components/multi-choice/multi-choice.component';
import {SignaturePadComponent} from './components/signature-pad/signature-pad.component';
import {SmartSearchComponent} from './components/smart-search/smart-search.component';
import {NzSegmentedModule} from "ng-zorro-antd/segmented";
import {CalendarComponent} from "./vis/calendar/calendar.component";
import {TimelineComponent} from "./vis/timeline/timeline.component";
import {MatrixComponent} from "./vis/matrix/matrix.component";
import {MapComponent} from "./vis/map/map.component";
import {TableGroupComponent} from "./vis/table-group/table-group.component";
import {CubeReportModule} from "../cube/cube-report.module";
import {NzCalendarModule} from "ng-zorro-antd/calendar";
import {NzTimelineModule} from "ng-zorro-antd/timeline";
import {NzButtonModule} from "ng-zorro-antd/button";
import {NzSpaceModule} from "ng-zorro-antd/space";
import {NzTooltipDirective} from "ng-zorro-antd/tooltip";
import {AiChatComponent} from "../ai/view/ai-chat/ai-chat.component";
import {NzMenuItemComponent} from "ng-zorro-antd/menu";
import {NzDropdownDirective, NzDropdownMenuComponent} from "ng-zorro-antd/dropdown";

@NgModule({
    imports: [
        NzResizableModule,
        CommonModule,
        SharedModule,
        NzDatePickerModule,
        NzTreeModule,
        NzTimePickerModule,
        NzColorPickerModule,
        NzTransferModule,
        NzSliderModule,
        NzAutocompleteModule,
        NzCarouselModule,
        NzMentionModule,
        NzCollapseModule,
        HttpClientModule,
        EruptRoutingModule,
        DragDropModule,
        NzCodeEditorModule,
        NzPipesModule,
        NzHighlightPipe,
        NzImageModule,
        NzQRCodeModule,
        NzRateModule,
        NzEmptyModule,
        NzSegmentedModule,
        NzCalendarModule,
        NzTimelineModule,
        CubeReportModule,
        NzButtonModule,
        NzSpaceModule,
        NzTooltipDirective,
        NzAffixModule,
        AiChatComponent,
        NzMenuItemComponent,
        NzDropdownMenuComponent,
        NzDropdownDirective,
        GanttHostComponent
    ],
    providers: [
        DataHandlerService,
        UiBuildService,
        OperationService,
        FormModalService
    ],
    exports: [
        EditTypeComponent,
        PrintTypeComponent,
        PrintConfigBarComponent,
        ViewTypeComponent,
        TabTableComponent,
        SmartSearchComponent
    ],
    declarations: [
        ScopeFormComponent,
        ScopeGateComponent,
        RecordCommentComponent,
        RecordRevisionComponent,
        EditTypeComponent,
        PrintTypeComponent,
        PrintConfigBarComponent,
        TreeSelectComponent,
        TabTableComponent,
        TabGridComponent,
        RowGridComponent,
        SeenDirective,
        RowFormDirective,
        KeepTypedDirective,
        MarksDirective,
        FreshDirective,
        SheetComponent,
        SheetOpsComponent,
        SheetTintsComponent,
        TableViewsComponent,
        MultiFormComponent,
        MapEditComponent,
        ExcelImportComponent,
        BatchEditComponent,
        ReferenceTableComponent,
        ViewTypeComponent,
        EditComponent,
        TreeComponent,
        FlowModelComponent,
        TableViewComponent,
        TabsPageComponent,
        TableComponent,
        LayoutTreeComponent,
        CodeEditorComponent,
        EruptUeditorComponent,
        TabTreeComponent,
        CheckboxComponent,
        TransferComponent,
        SafeTemplateComponent,
        DateComponent,
        MarkdownComponent,
        AiAssistComponent,
        ChoiceComponent,
        TagsComponent,
        KeyValueComponent,
        TextareaComponent,
        CardComponent,
        BoardComponent,
        SearchComponent,
        WidgetFormComponent,
        AutoCompleteComponent,
        ReferenceComponent,
        SearchSeComponent,

        EditTypeComponent,
        ViewTypeComponent,
        TreeSelectComponent,
        ExcelImportComponent,
        ReferenceTableComponent,
        TableComponent,
        EditComponent,
        CodeEditorComponent,
        SafeTemplateComponent,
        MarkdownComponent,
        AiAssistComponent,
        AttachmentSelectComponent,
        MultiChoiceComponent,
        SignaturePadComponent,
        SmartSearchComponent,
        CalendarComponent,
        TimelineComponent,
        MatrixComponent,
        MapComponent,
        TableGroupComponent,
        FormViewComponent
    ]
})
export class EruptModule {
}
