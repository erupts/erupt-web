import {ChangeDetectorRef, Component, ElementRef, HostListener, Inject, Input, OnDestroy, OnInit, TemplateRef, ViewChild, inject} from "@angular/core";
import {ReuseTabMatchMode, ReuseTabService} from "@delon/abc/reuse-tab";
import {loadTints, SheetTint, tintClasses} from "../../vis/sheet/sheet-tint";
import {ClipboardService} from '@shared/service/clipboard.service';
import {ScopeStore} from "@shared/service/scope.service";
import {ActivatedRoute, Router} from "@angular/router";
import {CdkDragDrop, moveItemInArray} from "@angular/cdk/drag-drop";
import {DataService, TableFormat} from "@shared/service/data.service";
import {Alert, Drill, DrillInput, EruptModel, FieldVisibility, Page, Power, Row, RowOperation, Vis, VisType, canPrint} from "../../model/erupt.model";

import {MenuService, SettingsService} from "@delon/theme";
import {EditTypeComponent} from "../../components/edit-type/edit-type.component";
import {EditComponent} from "../edit/edit.component";
import {stripPk, TYPE_ICONS, typeIconName} from "../../util/sub-row.util";
import {NzIconService} from "ng-zorro-antd/icon";
import {safeColor} from "../../util/choice-color";
import {SearchComponent} from "../../components/search/search.component";
import {TableViewsComponent} from "./table-views.component";
import {FormAction, FormModalService, FormNavigator} from "../../service/form-modal.service";
import {RecordCommentComponent} from "../../components/record-comment/record-comment.component";
import {RecordRevisionComponent} from "../../components/record-revision/record-revision.component";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {deepClone} from "@shared/util/erupt.util";
import {
    EditType,
    FormSize,
    OperationIfExprBehavior,
    OperationMode,
    OperationType,
    PagingType,
    RestPath,
    Scene,
    SelectMode,
    SortType,
    TableSize,
    ViewType,
    EruptTagEnum
} from "../../model/erupt.enum";
import {DataHandlerService, parseTags} from "../../service/data-handler.service";
import {ExcelImportComponent} from "../../components/excel-import/excel-import.component";
import {BatchEditComponent} from "../../components/batch-edit/batch-edit.component";
import {Status} from "../../model/erupt-api.model";
import {EruptFieldModel, View, VL} from "../../model/erupt-field.model";
import {Observable, Subscription} from "rxjs";
import {UiBuildService} from "../../service/ui-build.service";
import {LocalSettingsService} from "../../service/local-settings.service";
import {I18NService} from "@core";
import {NzMessageService} from "ng-zorro-antd/message";
import {ModalButtonOptions, NzModalRef, NzModalService} from "ng-zorro-antd/modal";
import {TreeSelectComponent} from "../../components/tree-select/tree-select.component";
import {
    STCellEditor,
    STChange,
    STColumn,
    STColumnButton,
    STColumnChoice,
    STColumnStore,
    STComponent,
    STDragOptions,
    STPage,
    STWidthMode,
    ST_FILL,
    ST_FIT,
    titleTextWidth
} from "@shared/component/st";
import {PageDescMode} from "@shared/component/page-desc/page-desc.component";
import {CodeEditorComponent} from "../../components/code-editor/code-editor.component";
import {NzDrawerRef, NzDrawerService} from "ng-zorro-antd/drawer";
import {openResizableDrawer} from "@shared/component/resizable-drawer.component";
import {AiChatComponent} from "../../../ai/view/ai-chat/ai-chat.component";
import {AI_ICON} from "@shared/util/ai-icon";
import {QueryCondition, QueryExpression, TableStyle} from "../../model/erupt.vo";
import {colRules} from "@shared/model/util.model";
import {EruptIframeComponent} from "@shared/component/iframe.component";
import {WindowModel} from "@shared/model/window.model";
import {PrintTypeComponent} from "../../components/print-type/print-type";
import {EruptAppData} from "@shared/model/erupt-app.model";
import {FlowModelComponent} from "../../components/flow-model/flow-model.component";
import {OperationService} from "../../service/operation.service";
import {SheetComponent} from "../../vis/sheet/sheet.component";
import {CardComponent} from "../../vis/card/card.component";
import {GanttComponent} from "../../vis/gantt/gantt.component";
import {TableGroupComponent} from "../../vis/table-group/table-group.component";
import {layoutVis} from "./table-layout";
import {TableView, TableViewConfig} from "../../model/table-view.model";
import {eruptToPrintVars, PrintTemplate, PrintVar} from "@shared/component/print-template/print-template";
import {printHtml, printPageCss} from "@shared/util/print.util";
import {StatusService} from "@shared/service/status.service";


// menu code of the erupt-atlas graph page (EruptAtlasAutoConfiguration)
const ATLAS_MENU = "erupt-atlas";
// the permissions the server checks (@EruptMenuAuth, by menu value): erupt-iam's extended fields, which
// add fields to an extensible model, and the designer, which changes a model built in it. Checked on all
// the menus held, as the extended fields are a tab of a tabs menu, never in the sidebar
const EXTEND_AUTH = "IamExtend";
const DESIGNER_AUTH = "DesignerEntity";

// edit types of a sub table, which a list never reads
const SUB_TABLE_TYPES: EditType[] = [EditType.TAB_TABLE_ADD, EditType.TAB_TABLE_REFER, EditType.TAB_TREE, EditType.MULTI_FORM];

@Component({
    standalone: false,
    selector: "erupt-table",
    templateUrl: "./table.component.html",
    styleUrls: ["./table.component.less"]
})
export class TableComponent implements OnInit, OnDestroy {

    private clipboard = inject(ClipboardService);

    private operation = inject(OperationService);

    private cdr = inject(ChangeDetectorRef);

    private host = inject(ElementRef);

    private iconSrv = inject(NzIconService);

    private statusService = inject(StatusService);

    // How many icon actions the operation column is sized for when cells wrap (@Layout
    // tableTruncate = false); the rest flow onto further lines.
    private static readonly ONE_LINE_OPERATORS = 5;

    // The least the operation column is ever given: a row with a single icon would otherwise leave a
    // sliver at the table's edge, too narrow to read as a column or to hit comfortably.
    private static readonly OPERATOR_MIN_WIDTH = 80;

    // The gear of the column settings after the operation column's title: its 6px gap and 14px icon
    private static readonly COL_CTRL_WIDTH = 20;

    // @Layout(tableTruncate = false): cells wrap instead of being cut off with an ellipsis.
    // Rows then vary in height, which rules out the fixed-height virtual scroller.
    wrapCells: boolean = false;

    widthMode: STWidthMode = {strictBehavior: "truncate"};

    readonly PageDescMode = PageDescMode;

    protected readonly VisType = VisType;

    constructor(
        public settingSrv: SettingsService,
        @Inject(NzMessageService)
        private msg: NzMessageService,
        @Inject(NzModalService)
        private modal: NzModalService,
        private reuseTab: ReuseTabService,

        public dataService: DataService,
        private dataHandler: DataHandlerService,
        private uiBuildService: UiBuildService,
        public i18n: I18NService,
        @Inject(NzDrawerService)
        private drawerService: NzDrawerService,
        private eruptLocalSettings: LocalSettingsService,
        private formModal: FormModalService,
        private el: ElementRef,
        private menuSrv: MenuService,
        protected router: Router,
        private route: ActivatedRoute
    ) {
        this.hideCondition = !!this.settingSrv.layout['searchCollapsed'];
    }

    @ViewChild("st", {static: false})
    st: STComponent;

    @ViewChild(TableViewsComponent) tableViews: TableViewsComponent;

    @ViewChild(SearchComponent)
    searchComponent: SearchComponent;

    // the views that hold a selection of their own
    @ViewChild(SheetComponent) sheetView: SheetComponent;

    @ViewChild(CardComponent) cardView: CardComponent;

    @ViewChild(GanttComponent) ganttView: GanttComponent;

    @ViewChild(TableGroupComponent) groupView: TableGroupComponent;

    private scopeFixed(eb: EruptBuildModel, field: string): boolean {
        if (eb.scope.bind.indexOf(field) === -1) return false;
        const value = ScopeStore.value(eb.scope.name, field);
        return value !== null && value !== undefined && value !== "" && !Array.isArray(value);
    }

    @ViewChild("cellEditTpl", {static: true})
    cellEditTpl: TemplateRef<any>;

    @ViewChild("printSelectTpl", {static: true})
    printSelectTpl: TemplateRef<any>;

    @ViewChild("printConfigListTpl", {static: true})
    printConfigListTpl: TemplateRef<any>;

    printSelectData: any[] = [];

    printConfigListData: any[] = [];

    private printConfigListRef: NzModalRef;

    extraRows: Row[];

    extraContent: string;

    operationMode = OperationMode;

    // the gear of the column settings, and the head of the last column that carries it
    @ViewChild("colCtrlBtn", {static: true})
    colCtrlBtn: TemplateRef<any>;

    @ViewChild("colCtrlHead", {static: true})
    colCtrlHead: TemplateRef<any>;

    deleting: boolean = false;

    clientWidth: number = document.body.clientWidth;

    clientHeight: number = document.body.clientHeight;

    // the scroll box depends on the viewport, so it must follow window resizes (mobile <-> desktop)
    @HostListener("window:resize")
    onWindowResize() {
        this.clientWidth = document.body.clientWidth;
        this.clientHeight = document.body.clientHeight;
    }

    // On a page of its own the table takes the room the page leaves it. In a dialog (a reference,
    // a drill) and on a phone nothing bounds the page, so the height follows the window there
    get tableScrollY(): string {
        if (this.clientWidth > 768) {
            if (!this._drill && !this._reference) return ST_FILL;
            return (this.clientHeight > 814 ? 525 + (this.clientHeight - 814) : 525) + 'px';
        }
        return Math.max(200, this.clientHeight - 290) + 'px';
    }

    // the rows (the first is the header) and the column widths of the page drawn before its model comes
    readonly skeletonRows = new Array(30);
    readonly skeletonCols = [2, 3, 2, 2.5, 2, 1.5];

    hideCondition: boolean = false;

    alert: Alert;

    searchErupt: EruptModel;

    hasSearchFields: boolean = false;

    eruptBuildModel: EruptBuildModel;

    selectedRows: any[] = [];

    columns: STColumn[];

    linkTree: boolean = false;

    dragSortField: string = null;

    showTable: boolean = true;

    downloading: boolean = false;

    // import/export formats offered by the server; Excel first, the rest behind the caret
    tableFormats: TableFormat[] = [];

    _drill: DrillInput;

    dataPage: {
        querying: boolean,
        showPagination: boolean
        pageSizes: number[],
        ps: number;
        pi: number;
        sort: Record<string, SortType>;
        total: number;
        data: any[];
        page: STPage;
        url: string
    } = {
        querying: false,
        showPagination: true,
        pageSizes: [10, 20, 50, 100, 300, 500],
        ps: 10,
        pi: 1,
        total: 0,
        data: [],
        sort: null,
        page: {
            show: false,
            toTop: false
        },
        url: null
    };

    vis: Vis[];

    // current search, forwarded to a CUBE view as chart filters and to a MATRIX view as what its cells are pinned to
    cubeConditions: QueryCondition[] = [];

    // server-side totals of the @View(statistic) columns, one chip per column; empty = none
    statChips: { title: string; value: string }[] = [];

    selectedVisIndex: number = 0;

    visOptions: any[] = [];

    adding: boolean = false; //debounce for add action

    header: object;

    refreshTimeInterval: any;

    // when the rows shown were read, and a clock that moves the "minutes ago" of the bottom bar on
    loadedAt: number = null;
    private clock: number = Date.now();
    private clockTimer = setInterval(() => this.clock = Date.now(), 20000);

    autoRefreshSeconds: number = 0;

    // the model's operations beside the rows: those that need none on the toolbar, those on checked rows on the selection bar
    toolbarOps: RowOperation[] = [];

    selectionOps: RowOperation[] = [];

    tableWidth: string;

    showSortPopover: boolean = false;

    // The coloring rules of the user for this model, and what they make of a row and of a cell of
    // the table. Made anew when the rules change: the table takes a new function as a new answer.
    private tintState: { name: string, tints: SheetTint[], row: (record: any) => string, cell: (record: any, col: STColumn) => string };

    get tint() {
        const name = this.eruptBuildModel?.eruptModel?.eruptName;
        if (this.tintState?.name !== name) {
            this.setTints(name ? loadTints(name) : []);
        }
        return this.tintState;
    }

    setTints(tints: SheetTint[]) {
        this.tintState = {
            name: this.eruptBuildModel?.eruptModel?.eruptName, tints,
            row: record => tintClasses(tints, record),
            // a column that shows no field (the checkbox, the operations) has no cell to color
            cell: (record, col) => col.index ? tintClasses(tints, record, this.colIndexStr(col)) : ""
        };
    }

    private static readonly BATCH_VIS = <Vis>{type: VisType.SHEET};

    // The records on screen are being edited in place: the page lays them out as a sheet whatever
    // view is chosen, under the search, order and page it had, until the user goes back.
    batch: boolean = false;

    // the rows checked when the sheet was opened, which it then shows alone; until other records are asked for
    private batchKeys: Set<any> = null;

    private batchRows: { from: any[], rows: any[] };

    // the view on screen
    get view(): Vis {
        return this.batch ? TableComponent.BATCH_VIS : this.customVis ?? this.vis?.[this.selectedVisIndex];
    }

    // the layout the active saved view carries, shown in place of the model's views
    customVis: Vis | null = null;

    // offered where records may be edited and the page is not a sheet already, nor a matrix, whose cells are the editing
    get batchable(): boolean {
        const power = this.eruptBuildModel.power;
        return !this.sheet && !this._reference && !!power.edit && !!power.sheetEdit && this.view?.type !== VisType.SHEET && !this.matrix;
    }

    // a matrix adds and edits its records in its cells: the toolbar offers neither beside it
    // @Layout(autoQuery), unless eruptSiteConfig.autoQuery turns it off for the whole site
    get autoQuery(): boolean {
        return WindowModel.autoQuery && !!this.eruptBuildModel.eruptModel.eruptJson.layout?.autoQuery;
    }

    get matrix(): boolean {
        return this.view?.type === VisType.MATRIX;
    }

    // what the sheet lays out: the page, or the rows of it the sheet was opened for
    get sheetData(): any[] {
        const data = this.dataPage.data;
        if (!this.batchKeys || !data) {
            return data;
        }
        if (this.batchRows?.from !== data) {
            const pk = this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
            this.batchRows = {from: data, rows: data.filter(row => this.batchKeys.has(row[pk]))};
        }
        return this.batchRows.rows;
    }

    enterBatch() {
        const pk = this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
        // a view that holds every record at once has no page to keep: the sheet starts at the first
        const paged = !this.fullLoadVis();
        this.batchKeys = paged && this.selectedRows.length ? new Set(this.selectedRows.map(row => row[pk])) : null;
        this.clearSelection();
        this.batch = true;
        if (!paged) {
            this.dataPage.data = [];
            this.query(1);
        }
    }

    async leaveBatch() {
        if (!await this.mayDrop(true)) {
            return;
        }
        this.clearSelection();
        this.batch = false;
        this.batchKeys = null;
        // the view that comes back reads its own records: what was saved, and all of them where it holds all
        this.dataPage.data = [];
        this.query(this.fullLoadVis() ? 1 : undefined);
    }

    // the views that lay the records out as rows and cells: the table (plain or grouped) and the sheet
    get tintable(): boolean {
        const vis = this.view;
        return !vis || vis.type === VisType.TABLE || vis.type === VisType.SHEET;
    }

    searchFieldsCollapsed: boolean = true;

    isFullscreen: boolean = false;

    treeWidth: number = 235;

    treeCollapsed: boolean = false;

    resizing: boolean = false;

    showAiPanel: boolean = false;

    aiPanelWidth: number = 420;

    aiContext: string = '';

    // the menu the context is about, shown in the chat
    aiContextName: string = '';

    aiResizing: boolean = false;

    private _aiResizeCleanup: (() => void) | null = null;

    private fullscreenChange = () => {
        this.isFullscreen = !!document.fullscreenElement;
    };

    private _resizeCleanup: (() => void) | null = null;

    sortFields: View[] = [];

    selectedSorts: { field: View, direction: SortType }[] = [];

    tempSelectedField: View = null;

    // opened from a sheet menu: the page lays the records out as an editable sheet (VisType.SHEET)
    // and nothing else. Set before eruptName, whose setter builds the page.
    @Input() sheet: boolean = false;

    @Input() set drill(drill: DrillInput) {
        this._drill = drill;
        this.init(this.dataService.getEruptBuild(drill.erupt), {
            url: RestPath.data + "/table/" + drill.erupt,
            header: {
                erupt: drill.erupt,
                ...DataService.drillToHeader(drill)
            }
        });
    }

    _reference: { eruptBuild: EruptBuildModel, eruptField: EruptFieldModel, mode: SelectMode };

    @Input() set referenceTable(reference: {
        eruptBuild: EruptBuildModel,
        eruptField: EruptFieldModel, mode: SelectMode,
        parentEruptName?: string,
        dependVal?: any, tabRef: boolean
    }) {
        this._reference = reference;
        this.init(this.dataService.getEruptBuildByField(reference.eruptBuild.eruptModel.eruptName,
            reference.eruptField.fieldName, reference.parentEruptName), {
            url: RestPath.data + "/" + reference.eruptBuild.eruptModel.eruptName
                + "/reference-table/" + reference.eruptField.fieldName
                + "?tabRef=" + reference.tabRef
                + (reference.dependVal ? "&dependValue=" + reference.dependVal : ''),
            header: {
                erupt: reference.eruptBuild.eruptModel.eruptName,
                eruptParent: reference.parentEruptName || ''
            }
        }, (eb: EruptBuildModel) => {
            let erupt = eb.eruptModel.eruptJson;
            erupt.rowOperation = [];
            erupt.drills = [];
            erupt.power.add = false;
            erupt.power.delete = false;
            erupt.power.importable = false;
            erupt.power.edit = false;
            erupt.power.export = false;
            erupt.power.viewDetails = false;
            // a picker has no comment column, and the referenced model usually has no menu of its own,
            // so the counts request (sent under the referenced name, no parent header) would be a 403
            erupt.power.comment = false;
            // the picker is a lookup, not a workspace: no AI panel or AI toolbar button
            erupt.power.ai = false;
        });
    }


    @Input() set eruptName(value: string) {
        this.init(this.dataService.getEruptBuild(value), {
            url: RestPath.data + "/table/" + value,
            header: {
                erupt: value
            }
        });
    }

    ngOnInit() {
        document.addEventListener('fullscreenchange', this.fullscreenChange);
        // capture-phase filter so the CDK row drag (st has no drag handle support) only starts from the grip cell
        this.el.nativeElement.addEventListener('mousedown', this.dragHandleFilter, true);
        // reuse-tab reattaches a cached table instead of recreating it, so a deep link arriving on an
        // already open tab shows up here as a query-param change rather than through init()
        this.deepLink$ = this.route.queryParamMap.subscribe(q => {
            if (this.embedded) return;
            const id = q.get("id");
            if (id !== this.deepLinkId) {
                this.deepLinkId = id;
                this.openDeepLink();
            }
            // a link naming another view, opened while this table's tab is already there
            const index = this.visIndexOf(q.get(TableComponent.VIS_PARAM));
            if (index !== null && index !== this.selectedVisIndex) {
                this.selectedVisIndex = index;
                this.visChange(index);
            }
        });
    }

    get isEruptPrint(): boolean {
        return EruptAppData.get().properties["erupt-print"];
    }

    get hasPrintConfig(): boolean {
        // a model that withholds printing has no layout to configure either
        return !!(canPrint(this.eruptBuildModel?.eruptModel?.eruptJson?.power)
            && this.isEruptPrint && null != this.menuSrv.getItem("PRINT_CONFIG"));
    }

    ngOnDestroy(): void {
        this.deepLink$?.unsubscribe();
        this.refreshTimeInterval && clearInterval(this.refreshTimeInterval);
        clearInterval(this.clockTimer);
        document.removeEventListener('fullscreenchange', this.fullscreenChange);
        this.el.nativeElement.removeEventListener('mousedown', this.dragHandleFilter, true);
        this._resizeCleanup?.();
        this._aiResizeCleanup?.();
    }

    onResizeDragStart(e: MouseEvent): void {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = this.treeWidth;
        this.resizing = true;

        const onMove = (ev: MouseEvent) => {
            const next = Math.max(120, Math.min(600, startWidth + ev.clientX - startX));
            this.treeWidth = next;
        };
        const onUp = () => {
            this.resizing = false;
            this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName, {treeWidth: this.treeWidth});
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        this._resizeCleanup = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
        };
    }

    toggleTreeCollapsed() {
        this.treeCollapsed = !this.treeCollapsed;
        this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName, {treeCollapsed: this.treeCollapsed});
    }

    readonly AI_ICON = AI_ICON;

    get isAiEnabled(): boolean {
        return EruptAppData.get().properties["erupt-ai"]
            && null != this.menuSrv.getItem("ai-chat")
            && this.eruptBuildModel.eruptModel.eruptJson.power.ai !== false;
    }

    // erupt-comment module present and the model has not opted out via @Power(comment = false)
    get isCommentEnabled(): boolean {
        return !!EruptAppData.get().properties["erupt-comment"]
            && this.eruptBuildModel.eruptModel.eruptJson.power.comment !== false;
    }

    // erupt-revision module present and the model has not opted out via @Power(revision = false)
    get isRevisionEnabled(): boolean {
        return !!EruptAppData.get().properties["erupt-revision"]
            && this.eruptBuildModel.eruptModel.eruptJson.power.revision !== false;
    }

    // comment count per record id of the current page, shown as a badge on the row button
    commentCounts: Record<string, number> = {};

    private loadCommentCounts() {
        if (!this.isCommentEnabled || !this.dataPage.data.length) return;
        const ids = this.dataPage.data.map(r => r[this.pkCol]).filter(id => id != null);
        this.dataService.commentCounts(this.eruptBuildModel.eruptModel.eruptName, ids).subscribe(res => {
            if (!res.success) return;
            this.commentCounts = res.data || {};
            // button texts are computed when st optimizes the rows, so re-run that over the current
            // page. Not resetColumns(): it rebuilds the columns from a deep copy, which drops the
            // header's sort state and makes the next click restart at "ascend" (#167).
            this.st?.reload();
        });
    }

    private aiDrawerRef: NzDrawerRef | null = null;

    toggleAiPanel() {
        // On phones the inline side panel is too narrow — open the AI chat in a drawer instead.
        if (window.innerWidth <= 768) {
            this.openAiDrawer();
            return;
        }
        this.showAiPanel = !this.showAiPanel;
        this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName, {aiPanelOpen: this.showAiPanel});
    }

    private openAiDrawer() {
        if (this.aiDrawerRef) {
            return;
        }
        this.aiDrawerRef = this.drawerService.create<AiChatComponent>({
            nzContent: AiChatComponent,
            nzContentParams: {collapseSidebar: true, embedded: true, context: this.aiContext, contextName: this.aiContextName},
            nzTitle: this.i18n.fanyi('ai.chat.title'),
            nzWidth: '100%',
            nzBodyStyle: {padding: '0', height: '100%'}
        });
        this.aiDrawerRef.afterClose.subscribe(() => this.aiDrawerRef = null);
    }

    onAiResizeDragStart(e: MouseEvent): void {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = this.aiPanelWidth;
        this.aiResizing = true;
        const onMove = (ev: MouseEvent) => {
            this.aiPanelWidth = Math.max(280, Math.min(800, startWidth + startX - ev.clientX));
        };
        const onUp = () => {
            this.aiResizing = false;
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName, {aiPanelWidth: this.aiPanelWidth});
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        this._aiResizeCleanup = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
        };
    }

    toggleFullscreen() {
        if (!document.fullscreenElement) {
            this.el.nativeElement.requestFullscreen();
        } else {
            document.exitFullscreen();
        }
    }


    init(observable: Observable<EruptBuildModel>, req: {
        url: string,
        header: any
    }, callback?: Function) {
        this.selectedRows = [];
        this.showTable = true;
        this.adding = false;
        this.eruptBuildModel = null;
        this.searchErupt = null;
        this.hasSearchFields = false;
        this.toolbarOps = [];
        this.selectionOps = [];
        this.sortFields = [];
        this.selectedSorts = [];
        this.tempSelectedField = null;
        this.showSortPopover = false;
        this.savedViews = [];
        this.activeView = null;
        this.customVis = null;
        this.viewColumns = null;
        this.viewModified = false;
        this.viewsReady = false;
        this.header = req.header;
        this.dataPage.url = req.url;
        observable.subscribe(eb => {
                // a sheet menu shows the model as a sheet alone, in place of the views it declares
                this.vis = this.sheet ? [<Vis>{type: VisType.SHEET}] : eb.eruptModel.eruptJson.vis || [];
                if (this.vis.length) {
                    // views lay the records out without the search open, but for a matrix, whose
                    // cells stand for one record each only once the search pins the other fields
                    this.hideCondition = !this.vis.some(it => it.type === VisType.MATRIX);
                    this.visOptions = this.vis.map((i, index) => ({
                        label: i.title,
                        value: index,
                        useTemplate: true
                    }))
                    if (eb.eruptModel.eruptJson.visRawTable) {
                        this.visOptions.push({
                            icon: 'table'
                        })
                    }
                    if (this.sheet) {
                        // the sheet is the page: no view to switch to
                        this.visOptions = [];
                    }
                }
                const ops = eb.eruptModel.eruptJson.rowOperation || [];
                this.toolbarOps = ops.filter(op => op.mode === OperationMode.BUTTON);
                this.selectionOps = ops.filter(op => op.mode === OperationMode.MULTI || op.mode === OperationMode.MULTI_ONLY);

                for (let eruptFieldModel of eb.eruptModel.eruptFieldModels) {
                    for (let view of eruptFieldModel.eruptFieldJson.views) {
                        if (view.sortable) {
                            this.sortFields.push(view);
                        }
                    }
                }

                let layout = eb.eruptModel.eruptJson.layout;
                if (layout) {
                    if (layout.pageSizes) {
                        this.dataPage.pageSizes = layout.pageSizes;
                    }
                    if (layout.pageSize) {
                        this.dataPage.ps = layout.pageSize;
                    }
                    if (layout.pagingType) {
                        if (layout.pagingType == PagingType.FRONT) {
                            let page = this.dataPage.page;
                            page.front = true;
                            page.show = true;
                            page.placement = "center";
                            page.showQuickJumper = true;
                            page.showSize = true;
                            page.pageSizes = layout.pageSizes;
                            this.dataPage.showPagination = false;
                        } else if (layout.pagingType == PagingType.NONE) {
                            this.dataPage.ps = layout.pageSizes[layout.pageSizes.length - 1] * 10;
                            this.dataPage.showPagination = false;
                            this.dataPage.page.show = false;
                        }
                    }
                    if (layout.refreshTime && layout.refreshTime > 0) {
                        this.refreshTimeInterval = setInterval(() => {
                            try {
                                this.query();
                            } catch (e) {
                                this.query(1)
                            }
                        }, layout.refreshTime);
                    }
                }
                let dt = eb.eruptModel.eruptJson.linkTree;
                this.linkTree = !!dt;
                this.dragSortField = (eb.power && eb.power.edit && eb.eruptModel.eruptJson.dragSort)
                    ? eb.eruptModel.eruptJson.dragSort.field : null;
                const savedSettings = this.eruptLocalSettings.get(eb.eruptModel.eruptName);
                if (this.linkTree && savedSettings.treeWidth) this.treeWidth = savedSettings.treeWidth;
                if (this.linkTree && savedSettings.treeCollapsed !== undefined) this.treeCollapsed = savedSettings.treeCollapsed;
                if (savedSettings.aiPanelOpen && window.innerWidth > 768) this.showAiPanel = true;
                if (savedSettings.aiPanelWidth) this.aiPanelWidth = savedSettings.aiPanelWidth;
                this.sized = savedSettings.tableSize;
                this.dataHandler.initErupt(eb);
                if (eb.scope) {
                    // a column the scope pins to one value would repeat it on every row
                    eb.eruptModel.tableColumns = eb.eruptModel.tableColumns
                        .filter(v => !this.scopeFixed(eb, v.eruptFieldModel.fieldName));
                }
                callback && callback(eb);
                this.eruptBuildModel = eb;
                if (eb.eruptModel.eruptJson.power.export) {
                    this.dataService.tableFormats(formats => this.tableFormats = formats);
                }
                const _m = eb.eruptModel;
                // The menu is found by the model it opens, not by router.url: the table is built while
                // the navigation is still under way, when the URL is the page the user came from
                let _menuName: string = null;
                this.menuSrv.visit(this.menuSrv.menus, i => {
                    if (!_menuName && i.link && i.link.split('?')[0].split('/').pop() === _m.eruptName) _menuName = i.text;
                });
                const _displayName = _menuName || _m.eruptJson.name || _m.eruptName;
                const _lines: string[] = [
                    `The user is currently viewing the data management module "${_displayName}".`,
                    `Technical model name: ${_m.eruptName}.`
                ];
                if (_m.eruptJson.desc) _lines.push(`Module description: ${_m.eruptJson.desc}`);
                _lines.push(`Always refer to this module as "${_displayName}" in your responses, never use the technical model name directly.`);
                this.aiContext = _lines.join('\n');
                this.aiContextName = _displayName;
                // first: a model declaring @EruptFlow is known to be one before the row operations are built
                this.operatorSlots = 0;
                this.flow.load(this.eruptBuildModel);
                this.buildTableConfig();
                this.searchErupt = <EruptModel>deepClone(this.eruptBuildModel.eruptModel);
                for (let fieldModel of this.searchErupt.eruptFieldModels) {
                    let edit = fieldModel.eruptFieldJson.edit;
                    // the header scope decides a bound field, so it is not searched here too
                    if (edit && eb.scope && eb.scope.bind.indexOf(fieldModel.fieldName) !== -1) {
                        edit.search.value = false;
                    }
                    if (edit) {
                        if (edit.search.value) {
                            this.hasSearchFields = true;
                            fieldModel.eruptFieldJson.edit.$value = this.searchErupt.searchCondition[fieldModel.fieldName]
                        }
                    }
                }
                this.dataHandler.initSearchOperators(this.searchErupt);
                if (!this.vis.length) {
                    this.hideCondition = savedSettings.searchCollapsed !== undefined
                        ? savedSettings.searchCollapsed
                        : !!this.settingSrv.layout['searchCollapsed'];
                }
                if (savedSettings.searchOperators) {
                    for (const field of this.searchErupt.eruptFieldModels) {
                        const edit = field.eruptFieldJson.edit;
                        if (!edit?.search?.value) continue;
                        const op = savedSettings.searchOperators[field.fieldName];
                        if (op !== undefined) edit.$operator = op as any;
                    }
                }
                if (savedSettings.pageSize && this.dataPage.showPagination) {
                    this.dataPage.ps = savedSettings.pageSize;
                }
                // a link that carries a search opens on it, with the search bar open to show why
                // the list is narrowed
                if (this.routed() && this.dataHandler.applySearchState(this.searchErupt, this.urlSearchState())) {
                    this.hideCondition = false;
                }
                this.urlTreeNode = this.routed() ? this.route.snapshot.queryParamMap.get(TableComponent.NODE_PARAM) : null;
                // the view the URL names comes before the one this browser remembers
                const urlVis = this.visIndexOf(this.embedded ? this.visCode : this.route.snapshot.queryParamMap.get(TableComponent.VIS_PARAM));
                if (urlVis !== null) {
                    this.selectedVisIndex = urlVis;
                } else if (savedSettings.visIndex !== undefined && savedSettings.visIndex < this.vis.length) {
                    this.selectedVisIndex = savedSettings.visIndex;
                }
                this.searchFieldsCollapsed = savedSettings.searchFieldsCollapsed ?? true;
                if (dt) {
                    this.showTable = !dt.dependNode;
                    if (dt.dependNode) {
                        this.loadViews(eb.eruptModel.eruptName, () => null);
                        return;
                    }
                }
                this.loadViews(eb.eruptModel.eruptName, () => {
                    this.query(1);
                    this.openDeepLink();
                });
            }
        );
    }

    // `?vis=` names the view on screen, so a view can be linked to and survives a reload
    private static readonly VIS_PARAM = "vis";

    // `?q=` holds the search form (DataHandlerService.searchState) as JSON
    private static readonly SEARCH_PARAM = "q";

    // `?node=` holds the node picked in the link tree
    private static readonly NODE_PARAM = "node";

    // the `?node=` this page was opened with, handed to the tree to pick once it has loaded
    urlTreeNode: string | null = null;

    // The table a route shows owns the URL; one in a drill or a reference dialog sits on another page's
    private routed(): boolean {
        return !this._drill && !this._reference && !this.embedded;
    }

    // a table placed in a page of its own (a tab of a tabs menu): the URL is that page's, not the table's
    @Input() embedded: boolean = false;

    // the view an embedded table opens on, by its code (the `?vis=` of its menu value)
    @Input() visCode: string;

    private urlSearchState(): { [field: string]: any } | null {
        try {
            return JSON.parse(this.route.snapshot.queryParamMap.get(TableComponent.SEARCH_PARAM));
        } catch (e) {
            return null;
        }
    }

    // Writes what narrows the list (search, tree node) to the URL, so the page can be linked to and
    // reloaded as it is. Deferred: the first query runs while the navigation that built this table is
    // still under way, and navigating again right then would cancel it
    private syncUrl() {
        if (!this.routed()) return;
        const state = this.dataHandler.searchState(this.searchErupt);
        const node = this.eruptBuildModel.eruptModel.eruptJson.linkTree?.value;
        setTimeout(() => this.router.navigate([], {
            relativeTo: this.route,
            queryParams: {
                [TableComponent.SEARCH_PARAM]: state ? JSON.stringify(state) : null,
                [TableComponent.NODE_PARAM]: node?.length ? node[0] : null,
                [TableComponent.VIEW_PARAM]: this.activeView ? String(this.activeView.id) : null
            },
            queryParamsHandling: "merge",
            replaceUrl: true
        }));
    }

    // what `?vis=` holds for the plain table, which has no @Vis code of its own
    private static readonly VIS_RAW_TABLE = "_table";

    // The view a `?vis=` value names: its index, undefined for the plain table, null when the value
    // names none (or the table is not the routed one, whose URL belongs to another page)
    private visIndexOf(code: string | null): number | undefined | null {
        if (!code || this._drill || this._reference || !this.vis?.length) return null;
        if (code === TableComponent.VIS_RAW_TABLE) {
            return this.eruptBuildModel?.eruptModel.eruptJson.visRawTable ? undefined : null;
        }
        const index = this.vis.findIndex(v => v.code === code);
        return index === -1 ? null : index;
    }

    visChange(e: number) {
        // a tab that names its view opens on it every time: what is picked there is not the model's last view
        if (!(this.embedded && this.visCode)) {
            this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName, {visIndex: e});
        }
        if (this.routed()) {
            this.router.navigate([], {
                relativeTo: this.route,
                queryParams: {[TableComponent.VIS_PARAM]: this.vis[e]?.code ?? TableComponent.VIS_RAW_TABLE},
                queryParamsHandling: "merge",
                replaceUrl: true
            });
        }
        // The rows on screen belong to the view being left. A board or a calendar holds up to a
        // thousand of them, and the next view would lay them all out before its own page arrives
        this.dataPage.data = [];
        this.st?.resetColumns();
        this.query(1);
    }

    // Views that lay every row out at once (board columns, calendar cells, map markers) fetch
    // one big page and hide the pager; cube charts query the cube instead of the rows.
    private static readonly FULL_LOAD_VIS = [VisType.BOARD, VisType.CALENDAR, VisType.MAP, VisType.MATRIX, VisType.CUBE];

    fullLoadVis(): boolean {
        const vis = this.view;
        // a grouped table splits rows by field, which only makes sense over the whole result
        return TableComponent.FULL_LOAD_VIS.includes(vis?.type) || (vis?.type === VisType.TABLE && !!vis.tableView?.groupField);
    }

    toggleCondition() {
        this.hideCondition = !this.hideCondition;
        this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName, {searchCollapsed: this.hideCondition});
    }

    private buildQueryBody(): Page {
        const body: any = {
            condition: this.dataHandler.buildSearchConditions(this.searchErupt),
            pageIndex: this.dataPage.pi,
            pageSize: this.fullLoadVis() ? 1000 : this.dataPage.ps,
            // a saved view's own layout is no @Vis: the model's view filters stay out of it
            vis: this.customVis ? undefined : this.vis[this.selectedVisIndex]?.code,
            sort: null
        };
        const linkTree = this.eruptBuildModel.eruptModel.eruptJson.linkTree;
        if (linkTree && linkTree.field) {
            body.linkTreeVal = linkTree.value;
        }
        if (this.dataPage.sort) {
            body.sort = Object.entries(this.dataPage.sort).map(([field, dir]) => ({
                field,
                direction: (dir as string).toUpperCase() as SortType
            }));
        }
        return body;
    }

    // set by ask(): the next query is the user's own
    private asked = false;

    // a @Search(notNull) condition holds no value yet
    private get unmetSearch(): boolean {
        const filled = (v: any) => Array.isArray(v) ? v.length > 0 : v != null && v !== '';
        return !!this.searchErupt?.eruptFieldModels.some(f => {
            const edit = f.eruptFieldJson.edit;
            // a null test carries no value and is a condition all the same
            return edit?.search?.value && edit.search.notNull
                && edit.$operator !== QueryExpression.NULL && edit.$operator !== QueryExpression.NOT_NULL
                && !(filled(edit.$value) || filled(edit.$l_val) || filled(edit.$r_val));
        });
    }

    // Resolves with the loaded rows so callers (record browsing) can wait for the page.
    query(page?: number, size?: number, sort?: Record<string, SortType>): Promise<any[]> {
        if (!this.eruptBuildModel.power.query) {
            return Promise.resolve([]);
        }
        if (!this.vis.length && !this.customVis && this.eruptBuildModel.eruptModel.eruptJson.visRawTable === false) {
            return Promise.resolve([]);
        }
        // a required condition still empty: only a query the user asked for goes out and is told so,
        // entering the page or a refresh just shows no rows
        const asked = this.asked;
        this.asked = false;
        if (!asked && this.unmetSearch) {
            this.dataPage.data = [];
            this.dataPage.total = 0;
            return Promise.resolve([]);
        }
        this.dataPage.pi = page || this.dataPage.pi;
        this.dataPage.ps = size || this.dataPage.ps;
        this.dataPage.sort = sort || this.dataPage.sort;
        this.selectedRows = [];
        this.flow.refresh();
        this.dataPage.querying = true;
        this.syncUrl();
        this.refreshViewModified();
        this.setVisTplData(null)
        // a fresh array each query so the cube view re-runs its charts on the new search
        this.cubeConditions = this.dataHandler.buildSearchConditions(this.searchErupt);
        const loaded = new Promise<any[]>(resolve => {
            this.dataService.queryEruptTableData(this.eruptBuildModel.eruptModel.eruptName, this.dataPage.url,
                this.buildQueryBody(), this.header).subscribe(page => {
                this.dataPage.querying = false;
                this.loadedAt = this.clock = Date.now();
                this.dataPage.data = page.list || [];
                this.dataPage.total = page.total;
                this.alert = page.alert;
                this.extraContent = page.extraContent;
                if (this.view?.type == VisType.TPL) {
                    this.setVisTplData(this.dataPage.data);
                }
                this.fitOperatorColumn();
                this.loadCommentCounts();
                this.loadFlowMarks();
                resolve(this.dataPage.data);
            }, () => {
                this.dataPage.querying = false;
                resolve([]);
            });
        });
        this.extraRowFun(this.buildQueryBody());
        this.loadAggregate(this.buildQueryBody());
        return loaded;
    }

    // Totals cover every row the query matches, not the page, so they come from the server;
    // the chips are prepared here once per response, never recomputed during change detection.
    private loadAggregate(query: Page) {
        const statColumns = (this.columns || []).filter(c => !!c[UiBuildService.STATISTIC_KEY]);
        if (!statColumns.length) {
            this.statChips = [];
            return;
        }
        this.dataService.aggregate(this.eruptBuildModel.eruptModel.eruptName, query, this.header).subscribe(result => {
            this.statChips = statColumns.map(col => {
                const index = Array.isArray(col.index) ? col.index[0] : col.index as string;
                const value = result?.[index];
                return {
                    title: typeof col.title === 'string' ? col.title : (col.title as any)?.text ?? index,
                    value: value == null ? '-' : typeof value === 'number'
                        ? value.toLocaleString(undefined, {maximumFractionDigits: 2}) : String(value)
                };
            });
        }, () => this.statChips = []);
    }

    setVisTplData(data: any[]) {
        window[WindowModel.VIS_TPL_DATA_KEY] = data;
    }

    getVisTplData(): any[] {
        return window[WindowModel.VIS_TPL_DATA_KEY];
    }

    buildTableConfig() {
        // @Layout(tableTruncate = false) trades st's ellipsis for wrapping, which is also what
        // lets a crowded operation column show every action instead of hiding the tail behind "..."
        const wrapCells = this.eruptBuildModel.eruptModel.eruptJson.layout?.tableTruncate === false;
        this.wrapCells = wrapCells;
        this.widthMode = {strictBehavior: wrapCells ? "wrap" : "truncate"};
        const _columns: STColumn[] = [];
        if (this._reference) {
            _columns.push({
                title: "",
                type: this._reference.mode,
                fixed: "left",
                resizable: false,
                width: "50px",
                className: {"text-center": true},
                index: this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol
            });
        } else {
            _columns.push({
                title: "",
                // wider when the drag grip shares the cell with the checkbox
                width: this.dragSortField ? "60px" : "50px",
                resizable: false,
                type: "checkbox",
                fixed: "left",
                className: {"text-center": true},
                index: this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol
            });
        }
        let viewCols = this.uiBuildService.viewToAlainTableConfig(this.eruptBuildModel, true,
            this.cellEditPower() ? this.cellEditTpl : undefined);
        for (let viewCol of viewCols) {
            // (whether a column shows at all is its user's to say, and st's to keep: see columnStore)
            viewCol.iif = () => this.visFieldVisible(this.colIndexStr(viewCol));
        }
        _columns.push(...viewCols, ...this.subTableColumns());
        const tableOperators: STColumnButton[] = [];
        const collapseAction = this.eruptBuildModel.eruptModel.eruptJson.layout?.collapseActionButton;
        const collapsedStd: STColumnButton[] = [];
        if (this.eruptBuildModel.eruptModel.eruptJson.power.viewDetails) {
            const _viewClick = (record: any) => this.openView(record);
            const _viewIif = (item) => {
                if (item[TableStyle.power]) {
                    return (<Power>item[TableStyle.power]).viewDetails !== false
                }
                return true;
            };
            this.viewAllowed = _viewIif;
            this.viewRecord = record => _viewIif(record) && _viewClick(record);
            if (collapseAction) {
                collapsedStd.push({text: this.i18n.fanyi("global.view"), click: _viewClick, iif: _viewIif});
            } else {
                tableOperators.push({
                    icon: "eye",
                    tooltip: this.i18n.fanyi("global.view"),
                    click: _viewClick,
                    iif: _viewIif
                });
            }
        }
        let tableButtons: STColumnButton[] = []
        let editButtons: ModalButtonOptions[] = [];
        const that = this;
        let exprEval = (expr, item) => {
            try {
                if (expr) {
                    return new Function("item", "return " + expr)(item);
                } else {
                    return true;
                }
            } catch (e) {
                // this.msg.error(e);
                return false;
            }
        }
        let isFoldButtons = false;
        for (let i in this.eruptBuildModel.eruptModel.eruptJson.rowOperation) {
            let ro = this.eruptBuildModel.eruptModel.eruptJson.rowOperation[i];
            if (ro.mode !== OperationMode.BUTTON && ro.mode !== OperationMode.MULTI_ONLY) {
                if (ro.fold) {
                    isFoldButtons = true;
                } else {
                    let text = "";
                    if (ro.icon) {
                        text = `<i class=\"${ro.icon}\"></i>`;
                    } else {
                        text = ro.title;
                    }
                    tableButtons.push({
                        type: 'link',
                        text: text,
                        tooltip: ro.title + (ro.tip && "(" + ro.tip + ")"),
                        click: (record: any, modal: any) => {
                            that.createOperator(ro, record);
                        },
                        iifBehavior: ro.ifExprBehavior == OperationIfExprBehavior.DISABLE ? "disabled" : "hide",
                        iif: (item) => {
                            return exprEval(ro.ifExpr, item);
                        }
                    });
                }
            }
        }

        //drill
        const eruptJson = this.eruptBuildModel.eruptModel.eruptJson;

        let createDrillModel = (drill: Drill, id: any) => {
            let ref = this.modal.create({
                nzDraggable: true,
                nzWrapClassName: "modal-xxl",
                nzStyle: {top: "30px"},
                // definite body height so the inner height:100% chain (table/AI panel) can fill the modal
                nzBodyStyle: {padding: "0", height: "calc(100vh - 115px)", overflow: "hidden"},
                nzMaskClosable: false,
                nzKeyboard: false,
                nzTitle: drill.title,
                nzFooter: null,
                nzContent: TableComponent
            });
            // a sheet drills into a sheet: the rows under a record are typed in the same way
            ref.getContentComponent().sheet = this.sheet;
            ref.getContentComponent().drill = {
                code: drill.code,
                val: id,
                erupt: drill.link.linkErupt,
                eruptParent: this.eruptBuildModel.eruptModel.eruptName
            }
        }

        for (let i in eruptJson.drills) {
            let drill = eruptJson.drills[i];
            if (drill.fold) {
                isFoldButtons = true;
            } else {
                tableButtons.push({
                    type: 'link',
                    tooltip: drill.title,
                    text: `<i class="${drill.icon}"></i>`,
                    click: (record) => {
                        createDrillModel(drill, record[eruptJson.primaryKeyCol]);
                    }
                });
            }
            editButtons.push({
                label: drill.title,
                type: 'dashed',
                onClick(options: ModalButtonOptions<any>) {
                    createDrillModel(drill, options[eruptJson.primaryKeyCol]);
                }
            })
        }

        let getEditButtons = (record: any): ModalButtonOptions[] => {
            for (let editButton of editButtons) {
                editButton['id'] = record[this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol]
                editButton['data'] = record
            }
            const roButtons: ModalButtonOptions[] = this.eruptBuildModel.eruptModel.eruptJson.rowOperation
                .filter(ro => ro.mode !== OperationMode.BUTTON && ro.mode !== OperationMode.MULTI_ONLY)
                .map(ro => {
                    const enabled = exprEval(ro.ifExpr, record);
                    return {
                        label: ro.title,
                        type: 'dashed' as const,
                        show: enabled || ro.ifExprBehavior === OperationIfExprBehavior.DISABLE,
                        disabled: !enabled && ro.ifExprBehavior === OperationIfExprBehavior.DISABLE,
                        onClick: (comp: any) => that.createOperator(ro, {[eruptJson.primaryKeyCol]: comp.id})
                    };
                });
            return [...roButtons, ...editButtons];
        }
        this.recordButtons = getEditButtons;

        if (this.eruptBuildModel.eruptModel.eruptJson.power.edit) {
            const _editClick = (record: any) => this.openEdit(record);
            const _editIif = (item) => {
                if (item[TableStyle.power]) {
                    return (<Power>item[TableStyle.power]).edit !== false
                }
                return true;
            };
            this.editAllowed = _editIif;
            if (collapseAction) {
                collapsedStd.push({text: this.i18n.fanyi("global.editor"), click: _editClick, iif: _editIif});
            } else {
                tableOperators.push({
                    icon: "edit",
                    tooltip: this.i18n.fanyi("global.editor"),
                    click: _editClick,
                    iif: _editIif
                });
            }
        }
        if (this.eruptBuildModel.eruptModel.eruptJson.power.delete) {
            const _delClick = async (record) => {
                const flow = await this.flow.header("DELETE");
                if (!flow) return;
                this.dataService.deleteEruptData(this.eruptBuildModel.eruptModel.eruptName,
                    record[this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol], flow)
                    .subscribe(result => {
                        if (this.submittedForApproval(result)) return;
                        if (result.status === Status.SUCCESS) {
                            if (this.dataPage.data.length <= 1) {
                                this.query(this.dataPage.pi == 1 ? 1 : this.dataPage.pi - 1);
                            } else {
                                this.query(this.dataPage.pi);
                            }
                            this.msg.success(this.i18n.fanyi('global.delete.success'));
                        }
                    });
            };
            const _delIif = (item) => {
                if (item[TableStyle.power]) {
                    return (<Power>item[TableStyle.power]).delete !== false
                }
                return true;
            };
            this.deleteAllowed = _delIif;
            if (collapseAction) {
                collapsedStd.push({
                    text: this.i18n.fanyi("global.delete"),
                    pop: this.i18n.fanyi("table.delete.hint"),
                    type: "del",
                    click: _delClick,
                    iif: _delIif
                });
            } else {
                tableOperators.push({
                    icon: {type: "delete", theme: "twotone", twoToneColor: "#f00"},
                    tooltip: this.i18n.fanyi("global.delete"),
                    pop: this.i18n.fanyi("table.delete.hint"),
                    type: "del",
                    click: _delClick,
                    iif: _delIif
                });
            }
        }
        tableOperators.push(...tableButtons);
        // comment stream of the row, in a drawer; same entry the record panel's title bar offers.
        // The count badge tells which rows carry a discussion.
        if (this.isCommentEnabled) {
            const commentClick = (record: any) => this.recordComment(record)?.(null);
            const badge = (record: any) => {
                const n = this.commentCounts[String(record[this.pkCol])];
                return n > 0 ? `<span class="erupt-comment-badge">${n > 99 ? "99+" : n}</span>` : "";
            };
            if (collapseAction) {
                collapsedStd.push({
                    text: record => this.i18n.fanyi("form.comments") + badge(record),
                    click: commentClick
                });
            } else {
                tableOperators.push({
                    icon: "message",
                    // the count rides on the icon as a superscript, so the button stays one icon wide
                    className: "erupt-comment-btn",
                    text: badge,
                    tooltip: this.i18n.fanyi("form.comments"),
                    click: commentClick
                });
            }
        }
        if (this.flow.active) {
            tableOperators.push({
                // a row whose edit or deletion awaits approval shows it on the flow button
                icon: (record: any) => this.flow.mark(record[this.pkCol])?.pending ? {type: "clock-circle"} : {type: "node-index"},
                className: (record: any) => this.flow.mark(record[this.pkCol])?.pending ? "erupt-flow-pending-btn" : null,
                tooltip: this.i18n.fanyi("VIEW_FLOW"),
                // one approval opens directly; several list the row's history to pick from
                click: (record: any) => this.flow.openMark(record[this.pkCol]),
                iif: (item) => !!this.flow.mark(item[this.pkCol])
            });
        }
        if (collapsedStd.length > 0) isFoldButtons = true;
        if (isFoldButtons) {
            let children: STColumnButton[] = [...collapsedStd];
            eruptJson.rowOperation.forEach(ro => {
                if (ro.mode !== OperationMode.BUTTON && ro.mode !== OperationMode.MULTI_ONLY) {
                    ro.fold && children.push({
                        text: (ro.icon && `<i class=\"${ro.icon}\"></i> &nbsp;`) + ro.title,
                        iifBehavior: 'disabled',
                        tooltip: ro.tip,
                        iif: (item) => exprEval(ro.ifExpr, item),
                        click: (record) => that.createOperator(ro, record)
                    })
                }
            });
            eruptJson.drills.forEach(drill => {
                drill.fold && children.push({
                    text: (drill.icon && `<i class=\"${drill.icon}\"></i> &nbsp;`) + drill.title,
                    iifBehavior: 'disabled',
                    // tooltip: drill.title,
                    click: (record) => createDrillModel(drill, record[eruptJson.primaryKeyCol])
                })
            });
            tableOperators.push({
                text: this.i18n.fanyi("global.more") + " ",
                children: children
            });
        }
        this.rowButtons = tableOperators;
        if (tableOperators.length > 0) {
            this.operators = {buttons: tableOperators, fold: isFoldButtons, wrap: wrapCells};
            _columns.push({
                title: this.i18n.fanyi("table.operation"),
                fixed: "right",
                width: eruptJson.layout.tableOperatorWidth || this.operatorWidth(),
                className: wrapCells ? ["text-center", "erupt-ops", "erupt-op-col"] : ["text-center", "erupt-ops"],
                buttons: tableOperators,
                resizable: false
            });
        }
        // the column settings open from the head of the last column, which is the operation column where there is one
        const last = _columns[_columns.length - 1];
        if (last) {
            const title = typeof last.title === "string" ? {text: last.title} : {...(last.title || {})};
            last.title = {...title, render: this.colCtrlHead};
        }
        this.columns = _columns;
        // a width set on the model stays as it is; otherwise the table is as wide as its columns ask for
        this.tableWidth = eruptJson.layout.tableWidth || ST_FIT;
    }

    // ---------- operation column width ----------

    // the row buttons of the operation column, kept to size it by the rows on screen
    private operators?: { buttons: STColumnButton[], fold: boolean, wrap: boolean };

    // the buttons of the operation column, for a view that draws its own rows (the sheet) to offer
    // exactly what the table does: view, edit, delete, row operations, drills, comments, flow
    rowButtons: STColumnButton[] = [];

    // The most buttons a row has shown since the table opened. A button hidden by its condition on every row
    // (a custom operation's ifExpr, a row power, a flow mark) takes no room; the column only ever grows while
    // the table stays open, so paging back and forth does not make it jump.
    private operatorSlots = 0;

    private operatorWidth(): number {
        const {buttons, fold, wrap} = this.operators;
        // the "more" dropdown is counted apart
        const plain = buttons.filter(b => !b.children);
        const shown = (b: STColumnButton, row: any): boolean => {
            // a disabled button still takes its place
            if (!b.iif || b.iifBehavior === "disabled") return true;
            try {
                return !!b.iif(row, b, null);
            } catch (e) {
                return true;
            }
        };
        const rows = this.dataPage.data || [];
        // Until rows have been seen (loading, or nothing found) every button is counted, the room the
        // rows will most likely ask for; it is not kept, so the first rows size the column for good
        const widest = rows.length ? Math.max(...rows.map(row => plain.filter(b => shown(b, row)).length))
            : this.operatorSlots || plain.length;
        rows.length && (this.operatorSlots = Math.max(this.operatorSlots, widest));
        const seen = rows.length ? this.operatorSlots : widest;
        // 27px per icon button (the icon and the room to the next), 60px more for the "more" dropdown, which holds a slot of its own unless cells wrap;
        // when cells wrap the column only has to fit one line of icons, the rest flow down, while truncating
        // tables keep the full row width or they would lose actions to the ellipsis
        const slots = wrap ? Math.min(seen, TableComponent.ONE_LINE_OPERATORS)
            : seen + (fold ? 1 : 0) + (this.eruptBuildModel.eruptModel.tags?.size || 0);
        // never narrower than its floor, nor than its title in the language shown with the gear after it
        return Math.max(Math.max(slots, 1) * 27 + 19 + (fold ? 60 : 0), TableComponent.OPERATOR_MIN_WIDTH,
            titleTextWidth(this.i18n.fanyi("table.operation")) + 26 + TableComponent.COL_CTRL_WIDTH);
    }

    // Resize the operation column to the rows now on screen; a width set on the model stays as it is
    private fitOperatorColumn() {
        const layout = this.eruptBuildModel.eruptModel.eruptJson.layout;
        const column = this.operators && this.columns?.find(col => col.buttons === this.operators.buttons);
        if (!column || layout.tableOperatorWidth) return;
        const width = this.operatorWidth();
        if (width === column.width) return;
        column.width = width;
        this.st?.remeasure();
    }

    // ---------- record form panel (view / edit) ----------

    // Row-level permission checks and the per-record footer buttons, set while building the
    // table config; view / edit are absent when the model lacks the power.
    private viewAllowed?: (record: any) => boolean;

    private editAllowed?: (record: any) => boolean;

    private deleteAllowed?: (record: any) => boolean;

    private recordButtons: (record: any) => ModalButtonOptions[] = () => [];

    private get pkCol(): string {
        return this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
    }

    private get fullLineForm(): boolean {
        return this.eruptBuildModel.eruptModel.eruptJson.layout?.formSize == FormSize.FULL_LINE;
    }

    // Vis components (card / board / calendar) only know the primary key.
    onEdit(pk: any) {
        this.openEdit(this.dataPage.data.find(r => r[this.pkCol] === pk) ?? {[this.pkCol]: pk});
    }

    // Read-only detail panel; `into` reloads an open panel (record browsing, leaving edit mode).
    // A sub table the list has no column for: the list does not read it, so each row holding
    // anything there only gets a mark of the field, which opens the record on the field's tab
    private subTableColumns(): STColumn[] {
        this.iconSrv.addIcon(...Object.values(TYPE_ICONS));
        return this.eruptBuildModel.eruptModel.eruptFieldModels.filter(field => {
            const edit = field.eruptFieldJson.edit;
            return edit?.title && edit.show && !field.eruptFieldJson.views?.length && SUB_TABLE_TYPES.includes(edit.type);
        }).map(field => ({
            title: {text: field.eruptFieldJson.edit.title},
            index: field.fieldName,
            width: Math.max(80, UiBuildService.measureTitle(field.eruptFieldJson.edit.title) + 26),
            className: "text-center",
            buttons: [{
                // a button's text is sanitized (an inline svg would be stripped): draw the mark with nz-icon
                icon: typeIconName(field.eruptFieldJson.edit.type),
                // the server flags a row with nothing there (false); a source that cannot tell leaves the flag out
                iif: (record: any) => record[field.fieldName] !== false,
                click: (record: any) => this.editAllowed?.(record)
                    ? this.openEdit(record, undefined, field.fieldName)
                    : this.openView(record, undefined, field.fieldName)
            }],
            iif: () => this.visFieldVisible(field.fieldName)
        }));
    }

    openView(record: any, into?: NzModalRef<EditComponent>, tab?: string) {
        this.formModal.open({
            owner: this,
            into,
            title: this.i18n.fanyi("global.view"),
            fullLine: this.fullLineForm,
            params: {
                readonly: true,
                eruptBuildModel: this.eruptBuildModel,
                behavior: Scene.EDIT,
                id: record[this.pkCol],
                tab
            },
            navigator: this.recordNavigator(record, (r, ref) => this.openView(r, ref)),
            toggleEdit: this.editAllowed?.(record) ? ref => this.openEdit(record, ref) : undefined,
            link: this.recordLink(record),
            ai: this.recordAi(),
            comment: this.recordComment(record),
            revision: this.recordRevision(record),
            remove: this.recordRemove(record, (r, ref) => this.openView(r, ref)),
            more: this.recordActions(record),
            footer: ref => [
                ...this.recordButtons(record),
                {
                    label: this.i18n.fanyi("global.refresh"),
                    onClick: () => ref.getContentComponent().reload()
                },
                {
                    label: this.i18n.fanyi("global.close"),
                    onClick: () => ref.close()
                }
            ]
        });
    }

    openEdit(record: any, into?: NzModalRef<EditComponent>, tab?: string) {
        const pk = record[this.pkCol];
        const doSave = async (ref: NzModalRef<EditComponent>): Promise<boolean> => {
            if (!ref.getContentComponent().beforeSaveValidate()) return false;
            return this.updateRecord(this.dataHandler.eruptValueToObject(this.eruptBuildModel));
        };
        this.formModal.open({
            owner: this,
            into,
            title: this.i18n.fanyi("global.editor"),
            fullLine: this.fullLineForm,
            params: {
                eruptBuildModel: this.eruptBuildModel,
                id: pk,
                behavior: Scene.EDIT,
                tab
            },
            navigator: this.recordNavigator(record, (r, ref) => this.openEdit(r, ref)),
            toggleEdit: this.viewAllowed?.(record) ? ref => this.openView(record, ref) : undefined,
            link: this.recordLink(record),
            ai: this.recordAi(),
            comment: this.recordComment(record),
            revision: this.recordRevision(record),
            remove: this.recordRemove(record, (r, ref) => this.openEdit(r, ref)),
            more: this.recordActions(record),
            footer: ref => [
                {
                    label: this.i18n.fanyi("global.cancel"),
                    // through nzOnCancel, so unsaved input is confirmed first
                    onClick: () => ref.triggerCancel()
                },
                {
                    label: this.i18n.fanyi("global.refresh"),
                    onClick: () => ref.getContentComponent().reload()
                },
                ...this.recordButtons(record),
                {
                    label: this.i18n.fanyi("global.save_only"),
                    onClick: async () => {
                        // reload after save: unsaved sub-table rows hold temp ids, the form
                        // must be rebuilt from backend data to pick up the persisted ids
                        if (await doSave(ref)) {
                            ref.getContentComponent().reload();
                        }
                    }
                },
                {
                    label: this.i18n.fanyi("global.save_close"),
                    type: "primary",
                    // runs through nzOnOk, whose progress nz-modal tracks on the config
                    loading: () => ref.getConfig().nzOkLoading,
                    onClick: () => ref.triggerOk()
                },
            ],
            onOk: ref => doSave(ref)
        });
    }

    // Previous / next within the current page; steps onto the neighbouring page at its edges.
    private recordNavigator(record: any, reopen: (r: any, ref: NzModalRef<EditComponent>) => void): FormNavigator {
        const indexOf = () => this.dataPage.data.findIndex(r => r[this.pkCol] === record[this.pkCol]);
        const lastPage = () => Math.max(1, Math.ceil(this.dataPage.total / this.dataPage.ps));
        return {
            position: () => {
                const i = indexOf();
                if (i < 0) return undefined;
                // front / no paging keeps every row in data; backend paging offsets by the page
                const paged = this.dataPage.total > this.dataPage.data.length;
                return {
                    index: (paged ? (this.dataPage.pi - 1) * this.dataPage.ps : 0) + i + 1,
                    total: paged ? this.dataPage.total : this.dataPage.data.length
                };
            },
            canStep: step => {
                const i = indexOf();
                if (i < 0) return false;
                return step > 0
                    ? i < this.dataPage.data.length - 1 || this.dataPage.pi < lastPage()
                    : i > 0 || this.dataPage.pi > 1;
            },
            step: async step => {
                const i = indexOf();
                if (i < 0) return undefined;
                const j = i + step;
                if (j >= 0 && j < this.dataPage.data.length) return this.dataPage.data[j];
                if (step > 0 ? this.dataPage.pi >= lastPage() : this.dataPage.pi <= 1) return undefined;
                const list = await this.query(this.dataPage.pi + step);
                return step > 0 ? list[0] : list[list.length - 1];
            },
            open: reopen
        };
    }

    // "More" menu of the panel: printing when the print module is on and the model allows it.
    private recordActions(record: any): FormAction[] {
        const actions: FormAction[] = [];
        if (this.isEruptPrint && canPrint(this.eruptBuildModel?.eruptModel?.eruptJson?.power)) {
            actions.push({label: this.i18n.fanyi("global.print"), icon: "printer", run: () => this.printRecord(record[this.pkCol])});
        }
        return actions;
    }

    // Comment stream of the record in a drawer; only when the erupt-comment module is present.
    private recordComment(record: any): ((ref: NzModalRef<EditComponent>) => void) | undefined {
        if (!this.isCommentEnabled) return undefined;
        return () => openResizableDrawer(this.drawerService, {
            nzContent: RecordCommentComponent,
            nzContentParams: {eruptName: this.eruptBuildModel.eruptModel.eruptName, id: record[this.pkCol]},
            nzTitle: this.i18n.fanyi("form.comments"),
            nzWidth: window.innerWidth <= 768 ? "100%" : 420,
            nzBodyStyle: {padding: "0", height: "100%"}
        }, "form-comment").afterClose.subscribe(() => this.loadCommentCounts());
    }

    // Change history of the record in a drawer, opened from the record panel's title bar only (the
    // table rows carry no entry); only when the erupt-revision module is present. A rollback edits
    // the record, so the page is re-queried afterwards.
    private recordRevision(record: any): ((ref: NzModalRef<EditComponent>) => void) | undefined {
        if (!this.isRevisionEnabled) return undefined;
        return () => openResizableDrawer(this.drawerService, {
            nzContent: RecordRevisionComponent,
            nzContentParams: {
                eruptName: this.eruptBuildModel.eruptModel.eruptName,
                id: record[this.pkCol],
                canRollback: !!this.eruptBuildModel.eruptModel.eruptJson.power.edit,
                onRolledBack: () => this.query()
            },
            nzTitle: this.i18n.fanyi("form.revisions"),
            nzWidth: window.innerWidth <= 768 ? "100%" : 460,
            nzBodyStyle: {padding: "0", height: "100%"}
        }, "form-revision");
    }

    // AI chat in a drawer, primed with the module context plus the record currently in the panel.
    private recordAi(): ((ref: NzModalRef<EditComponent>) => void) | undefined {
        if (!this.isAiEnabled) return undefined;
        return ref => {
            const comp = ref.getContentComponent();
            const data = this.dataHandler.eruptValueToObject(comp.eruptBuildModel);
            const context = [
                this.aiContext,
                `The user has a single record open in the ${comp.readonly ? "detail view" : "edit form"}.`,
                `Current record data (JSON): ${JSON.stringify(data)}`,
                `Help with this record: summarize it, check the filled values for problems, or answer questions about it.`
            ].join("\n");
            openResizableDrawer(this.drawerService, {
                nzContent: AiChatComponent,
                nzContentParams: {collapseSidebar: true, embedded: true, context, contextName: this.aiContextName},
                nzTitle: this.i18n.fanyi("form.ai_assistant"),
                nzWidth: window.innerWidth <= 768 ? "100%" : 480,
                nzBodyStyle: {padding: "0", height: "100%"}
            }, "form-ai");
        };
    }

    // ── Flows of the model ─────────────────────────────────────────────────────
    @ViewChild("flow", {static: true})
    flow: FlowModelComponent;

    // the flow button joins the row operations
    onFlowReady() {
        this.buildTableConfig();
        this.loadFlowMarks();
    }

    // which rows of the current page approvals concern; buttons are computed when st optimizes the rows,
    // so that is re-run once the marks are in (as the comment counts do)
    private loadFlowMarks() {
        this.flow.loadMarks(this.dataPage.data.map(r => r[this.pkCol]), () => {
            // a row with an approval shows the flow button, which may ask for room
            this.fitOperatorColumn();
            this.st?.reload();
        });
    }

    // A delete an approval flow took over answers INFO: its dialog told the user, the rows stay and show it pending
    private submittedForApproval(res: { status: Status }): boolean {
        if (!this.flow.submitted(res)) return false;
        this.query(this.dataPage.pi);
        return true;
    }

    // Delete action of the panel, when the model and the row allow it; `reopen` keeps the
    // panel's role (view / edit) for the neighbouring record.
    private recordRemove(record: any, reopen: (r: any, ref: NzModalRef<EditComponent>) => void) {
        if (!this.deleteAllowed?.(record)) return undefined;
        return {confirm: this.i18n.fanyi("table.delete.hint"), run: ref => this.deleteFromPanel(record, ref, reopen)};
    }

    // Delete the record shown in the panel, then move the panel to its neighbour (or close it).
    private async deleteFromPanel(record: any, ref: NzModalRef<EditComponent>,
                                  reopen: (r: any, ref: NzModalRef<EditComponent>) => void) {
        const pk = record[this.pkCol];
        const i = this.dataPage.data.findIndex(r => r[this.pkCol] === pk);
        const neighbour = i < 0 ? undefined : (this.dataPage.data[i + 1] ?? this.dataPage.data[i - 1]);
        const flow = await this.flow.header("DELETE");
        if (!flow) return;
        const res = await this.dataService.deleteEruptData(this.eruptBuildModel.eruptModel.eruptName, pk, flow).toPromise();
        if (this.submittedForApproval(res)) {
            ref.close();
            return;
        }
        if (res.status !== Status.SUCCESS) return;
        this.msg.success(this.i18n.fanyi("global.delete.success"));
        // last row of a later page: fall back to the previous page
        const pi = this.dataPage.data.length <= 1 && this.dataPage.pi > 1 ? this.dataPage.pi - 1 : this.dataPage.pi;
        await this.query(pi);
        if (neighbour) {
            reopen(neighbour, ref);
        } else {
            ref.close();
        }
    }

    // Shareable url that opens this record's detail panel (only for the routed table itself).
    private recordLink(record: any): string | undefined {
        if (this._drill || this._reference) return undefined;
        const path = this.router.url.split("?")[0];
        return `${location.origin}${location.pathname}#${path}?id=${encodeURIComponent(record[this.pkCol])}`;
    }

    private deepLink$?: Subscription;

    // last `?id=` handled, so re-emissions of the same query params do not reopen the panel
    private deepLinkId: string | null = null;

    // `?id=` in the route opens that record's detail panel; called once the table is ready
    // (end of init) and whenever the query params change on an already open tab.
    private openDeepLink() {
        const id = this.deepLinkId;
        if (!id || this._drill || this._reference || !this.eruptBuildModel || !this.viewRecord) return;
        this.dataService.queryEruptDataById(this.eruptBuildModel.eruptModel.eruptName, id)
            .subscribe(data => data && this.openView(data));
    }


    /**
     * Trigger a custom row operation
     * @param rowOperation row operation button object
     * @param data data (used when executing a single row action)
     */
    createOperator(rowOperation: RowOperation, data?: object) {
        const eruptModel = this.eruptBuildModel.eruptModel;
        const ro = rowOperation;
        let ids = [];
        if (data) {
            ids = [data[eruptModel.eruptJson.primaryKeyCol]];
        } else {
            if ((ro.mode === OperationMode.MULTI || ro.mode === OperationMode.MULTI_ONLY) && this.selectedRows.length === 0) {
                this.msg.warning(this.i18n.fanyi("table.require.select_one"));
                return;
            }
            this.selectedRows.forEach(e => {
                ids.push(e[eruptModel.eruptJson.primaryKeyCol]);
            });
        }
        this.operation.run(this.eruptBuildModel, ro, ids, {
            row: data,
            started: () => this.selectedRows = [],
            done: () => this.query()
        });
    }

    // Opens the detail panel of a record (set while building the view column); undefined when the
    // model has no viewDetails power.
    private viewRecord?: (record: any) => void;

    private rowClickTimer: any;

    // rows read as clickable (pointer cursor) only while a click actually opens the panel
    get rowClickViewEnabled(): boolean {
        return !!this.viewRecord && !!this.settingSrv.layout['rowClickView'];
    }

    // Clicking anywhere on a row opens its detail panel. Interactive cells and text selection are
    // skipped, and the open is deferred so a double click (inline cell edit) can cancel it.
    private rowClickView(click: { e?: Event; item?: any }) {
        if (!this.viewRecord || this.editingCell || !this.settingSrv.layout['rowClickView']) return;
        const target = click.e?.target as HTMLElement;
        if (target?.closest("a, button, input, label, .ant-checkbox-wrapper, .ant-radio-wrapper")) return;
        if (window.getSelection()?.toString()) return;
        clearTimeout(this.rowClickTimer);
        this.rowClickTimer = setTimeout(() => this.viewRecord(click.item), 250);
    }

    //add new record
    addData() {
        let fullLine = false;
        let layout = this.eruptBuildModel.eruptModel.eruptJson.layout;
        if (layout && layout.formSize == FormSize.FULL_LINE) {
            fullLine = true;
        }
        this.formModal.open({
            owner: this,
            title: this.i18n.fanyi("global.new"),
            fullLine,
            okText: this.i18n.fanyi("global.add"),
            params: {
                eruptBuildModel: this.eruptBuildModel,
                behavior: Scene.ADD,
                fillData: this.dataHandler.searchFillValues(this.searchErupt),
                header: this._drill ? DataService.drillToHeader(this._drill) : {}
            },
            onOk: async ref => {
                if (!this.adding) {
                    this.adding = true;
                    setTimeout(() => {
                        this.adding = false;
                    }, 500);
                    if (ref.getContentComponent().beforeSaveValidate()) {
                        return this.addRecord(this.dataHandler.eruptValueToObject(this.eruptBuildModel));
                    }
                }
                return false;
            }
        });
    }

    /**
     * Creates a record from its values, the one way every entry point does (the add dialog, a
     * draft row of the sheet view): under the selected tree node and the drill it was opened
     * from, and through an approval flow when one serves adding. An arrow, so a view can be
     * handed it as it is; resolves to whether the record went through.
     */
    addRecord = async (data: any, quiet = false): Promise<boolean> => {
        let header = {};
        if (this.linkTree) {
            let lt = this.eruptBuildModel.eruptModel.eruptJson.linkTree;
            if (lt.dependNode && lt.value) {
                header["link"] = this.eruptBuildModel.eruptModel.eruptJson.linkTree.value;
            }
        }
        if (this._drill) {
            Object.assign(header, DataService.drillToHeader(this._drill));
        }
        const flow = await this.flow.header("ADD");
        if (!flow) return false;
        Object.assign(header, flow);
        const res = await this.dataService.addEruptData(this.eruptBuildModel.eruptModel.eruptName, data, header).toPromise();
        if (res?.status === Status.ERROR) return false;
        // INFO: taken over by an approval flow, whose dialog already told the user
        // quiet: one of a run of records, whose caller tells and reads the rows once at its end
        if (quiet) return true;
        if (res?.status !== Status.INFO) this.msg.success(this.i18n.fanyi("global.add.success"));
        this.query();
        return true;
    };

    // Saves a record from its values, the one way every entry point does (the edit dialog, a row
    // of the sheet view): through an approval flow when one serves editing. An arrow, so a view
    // can be handed it as it is; resolves to whether the change went through.
    updateRecord = async (data: any): Promise<boolean> => {
        const flow = await this.flow.header("EDIT");
        if (!flow) return false;
        const res = await this.dataService.updateEruptData(this.eruptBuildModel.eruptModel.eruptName, data, flow).toPromise();
        // INFO: taken over by an approval flow, whose dialog already told the user
        if (res.status === Status.INFO) {
            this.query();
            return true;
        }
        if (res.status === Status.SUCCESS) {
            this.msg.success(this.i18n.fanyi("global.update.success"));
            this.query();
            return true;
        }
        return false;
    };

    pageIndexChange(index) {
        this.turnPage(index, this.dataPage.ps, () => {
            this.batchKeys = null;
            this.query(index, this.dataPage.ps);
        });
    }

    pageSizeChange(size) {
        this.turnPage(1, size, () => {
            this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName, {pageSize: size});
            this.batchKeys = null;
            this.query(1, size);
        });
    }

    // rows of the sheet view holding changes not saved yet
    get unsaved(): number {
        return this.sheetView?.unsaved.length || 0;
    }

    // How fresh the rows are: refreshed on its own every so often, or read so long ago
    get freshness(): string {
        if (this.autoRefreshSeconds) {
            const every = this.refreshEvery(this.autoRefreshSeconds);
            return this.i18n.fanyi("table.fresh.auto").replace("{}", every);
        }
        const minutes = Math.floor((this.clock - this.loadedAt) / 60000);
        if (minutes < 1) {
            return this.i18n.fanyi("table.fresh.now");
        }
        return minutes < 60 ? this.i18n.fanyi("table.fresh.minutes").replace("{}", minutes + "")
            : this.i18n.fanyi("table.fresh.at").replace("{}", new Date(this.loadedAt).toTimeString().slice(0, 5));
    }

    pagerShown(): boolean {
        return this.dataPage.showPagination && this.dataPage?.total > 0 && !this.fullLoadVis()
            && (this.vis.length > 0 || this.eruptBuildModel.eruptModel.eruptJson.visRawTable !== false);
    }

    // unchecks the rows in whichever view holds the selection; each view then reports its empty selection
    clearSelection() {
        this.st?.clearCheck();
        this.st?.clearRadio();
        this.sheetView?.grid.clearSelection();
        this.cardView?.clearSelection();
        this.ganttView?.clearSelection();
        this.groupView?.clearSelection();
        this.handleVisSelectionChange([]);
    }

    // Another page takes the records of this one off the screen, and with them what the sheet
    // view has not saved (a draft stays): the user is asked first.
    private async turnPage(pi: number, ps: number, go: () => void) {
        // a new page size may report a new page index too: one question for both
        if (this.turning) {
            return;
        }
        this.turning = true;
        const leave = await this.mayDrop();
        this.turning = false;
        if (leave) {
            return go();
        }
        // the pager already shows where it was sent: hand it that, then the page still in force
        const {pi: stayPi, ps: stayPs} = this.dataPage;
        this.dataPage.pi = pi;
        this.dataPage.ps = ps;
        setTimeout(() => {
            this.dataPage.pi = stayPi;
            this.dataPage.ps = stayPs;
        });
    }

    private turning: boolean = false;

    private dropping: Promise<boolean>;

    /**
     * Something is about to take what the sheet view has not saved off the screen: the user is
     * asked first, once however many things ask at a time. A draft belongs to no page of the
     * list, so reading the list anew leaves it where it is; it goes only with the sheet itself
     * (`drafts`). Resolves to whether to go on.
     */
    mayDrop(drafts: boolean = false): Promise<boolean> {
        if (!this.sheetView?.unsaved.some(row => drafts || row.pk != null)) {
            return Promise.resolve(true);
        }
        return this.dropping ??= new Promise<boolean>(resolve => this.modal.confirm({
            nzTitle: this.i18n.fanyi("form.unsaved.confirm"),
            nzOkText: this.i18n.fanyi("form.unsaved.discard"),
            nzOkDanger: true,
            nzOnOk: () => resolve(true),
            nzOnCancel: () => resolve(false)
        })).finally(() => this.dropping = null);
    }

    // the list is read anew because the user asked for other records (a search, an order)
    async ask(page?: number, sort?: Record<string, SortType>, quiet = false) {
        if (await this.mayDrop()) {
            this.batchKeys = null;
            this.asked = !quiet;
            this.query(page, undefined, sort);
        }
    }

    // The view picker has moved already. Staying means handing it the view it shows, then the
    // one still in force, or it would not move back.
    async pickVis(index: number) {
        if (await this.mayDrop(true)) {
            this.selectedVisIndex = index;
            this.visChange(index);
            return;
        }
        const stay = this.selectedVisIndex;
        this.selectedVisIndex = index;
        setTimeout(() => this.selectedVisIndex = stay);
    }

    // Leaving the page. With page tabs on (any mode but URL) the page is kept alive and still
    // there on return, so nothing is asked.
    canLeave(): boolean | Promise<boolean> {
        return this.reuseTab.mode !== ReuseTabMatchMode.URL || this.mayDrop(true);
    }

    // closing or reloading the browser tab: the browser asks, in its own words
    @HostListener("window:beforeunload", ["$event"])
    beforeUnload(event: BeforeUnloadEvent) {
        if (this.unsaved > 0) {
            event.preventDefault();
        }
    }

    onSearchFieldsCollapsedChange(collapsed: boolean) {
        this.searchFieldsCollapsed = collapsed;
        this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName, {searchFieldsCollapsed: collapsed});
    }

    saveSearchOperators() {
        if (!this.searchErupt || !this.eruptBuildModel) return;
        const ops: Record<string, string> = {};
        for (const field of this.searchErupt.eruptFieldModels) {
            const edit = field.eruptFieldJson.edit;
            if (!edit?.search?.value || edit.$operator == null) continue;
            ops[field.fieldName] = edit.$operator;
        }
        this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName, {searchOperators: ops});
    }

    // on by default: every row runs the cell edit pipeline, so a table that may be edited
    // offers it unless @Power(batchEdit = false) withdraws it
    // the downloads the import/export menu lists: one per format where the server offers several
    exportFormats(): { format?: string, name?: string }[] {
        return this.tableFormats.length > 1 ? this.tableFormats : [{}];
    }

    hasFold(ops: RowOperation[]): boolean {
        return ops.some(op => op.fold);
    }

    batchEditPower(): boolean {
        const power = this.eruptBuildModel.eruptModel.eruptJson.power;
        return power.edit && power.batchEdit;
    }

    // one field of the selected rows set to the same value; a row that withdrew edit via __power__ is left out
    batchEdit() {
        const pk = this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
        const ids = this.selectedRows.filter(row => this.cellEditAllowed(row)).map(row => row[pk]);
        if (ids.length === 0) {
            this.msg.warning(this.i18n.fanyi("table.batch_edit.select"));
            return;
        }
        const ref: NzModalRef = this.modal.create({
            nzDraggable: true,
            nzKeyboard: true,
            nzMaskClosable: false,
            nzTitle: this.i18n.fanyi("table.batch_set"),
            nzOkText: this.i18n.fanyi("global.ok"),
            nzCancelText: this.i18n.fanyi("global.cancel"),
            nzContent: BatchEditComponent,
            nzOnOk: async () => {
                const content = ref.getContentComponent();
                if (!content.model) {
                    this.msg.warning(this.i18n.fanyi("table.batch_edit.field"));
                    return false;
                }
                if (!content.form.numbersValid()) {
                    return false;
                }
                content.saving = true;
                try {
                    const res = await this.dataService.updateEruptCells(this.eruptBuildModel.eruptModel.eruptName,
                        ids, content.fieldName, content.value()).toPromise();
                    if (res.status !== Status.SUCCESS) {
                        return false;
                    }
                } finally {
                    content.saving = false;
                }
                this.msg.success(this.i18n.fanyi("table.batch_edit.success").replace("{}", ids.length + ""));
                this.selectedRows = [];
                this.query();
                return true;
            }
        });
        ref.getContentComponent().eruptBuildModel = this.eruptBuildModel;
        ref.getContentComponent().count = ids.length;
    }

    //batch delete
    delRows() {
        if (!this.selectedRows || this.selectedRows.length === 0) {
            this.msg.warning(this.i18n.fanyi("table.select_delete_item"));
            return;
        }
        const ids = [];
        this.selectedRows.forEach(e => {
            ids.push(e[this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol]);
        });
        if (ids.length > 0) {
            this.modal.confirm(
                {
                    nzTitle: this.i18n.fanyi("table.hint_delete_number").replace("{}", ids.length + ""),
                    nzContent: "",
                    nzOkDanger: true,
                    nzOnOk: async () => {
                        this.deleting = true;
                        try {
                            const flow = await this.flow.header("DELETE");
                            if (!flow) {
                                this.deleting = false;
                                return;
                            }
                            let res = await this.dataService.deleteEruptDataList(this.eruptBuildModel.eruptModel.eruptName, ids, flow).toPromise().then(res => res);
                            this.deleting = false;
                            if (this.submittedForApproval(res)) {
                                this.selectedRows = [];
                            } else if (res.status == Status.SUCCESS) {
                                if (this.selectedRows.length == this.dataPage.data.length) {
                                    this.query(this.dataPage.pi == 1 ? 1 : this.dataPage.pi - 1);
                                } else {
                                    this.query(this.dataPage.pi);
                                }
                                this.selectedRows = [];
                                this.msg.success(this.i18n.fanyi("global.delete.success"));
                            }
                        } catch (e) {
                            this.deleting = false;
                        }
                    }
                }
            );
        } else {
            this.msg.error(this.i18n.fanyi("table.select_delete_item"));
        }
    }

    async clearCondition() {
        if (!await this.mayDrop()) {
            return;
        }
        // under a view the conditions go back to the view's own, else they are cleared
        this.layConditions(this.activeView?.config ?? {});
        this.query(1);
    }

    // table checkbox change event
    tableDataChange(event: STChange) {
        if (this._reference) {
            if (this._reference.mode == SelectMode.radio) {
                if (event.type === "click") {
                    this.st.clearRadio();
                    this.st.setRow(event.click.index, {checked: true})
                    this._reference.eruptField.eruptFieldJson.edit.$tempValue = event.click.item;
                } else if (event.type === "radio") {
                    this._reference.eruptField.eruptFieldJson.edit.$tempValue = event.radio;
                }
            } else if (this._reference.mode == SelectMode.checkbox) {
                // this.st.setRow(event.click.index, {checked: !event.click.item.checked})
                if (event.type === "checkbox") {
                    this._reference.eruptField.eruptFieldJson.edit.$tempValue = event.checkbox;
                }
            }
        } else {
            if (event.type === "checkbox") {
                this.selectedRows = event.checkbox;
            } else if (event.type === "click") {
                this.rowClickView(event.click);
            } else if (event.type === "dblClick") {
                // a double click (cell edit) must not open the panel
                clearTimeout(this.rowClickTimer);
            }
        }
        if (event.type == "sort") {
            let layout = this.eruptBuildModel.eruptModel.eruptJson.layout
            if (layout && layout.pagingType && layout.pagingType != PagingType.BACKEND) {
                return;
            }
            this.query(1, this.dataPage.ps, (event.sort.map as Record<string, SortType>));
        }
    }

    // handle selection change from vis components (gantt, card)
    handleVisSelectionChange(selectedRows: any[]) {
        this.selectedRows = selectedRows;

        // if in reference table mode, store the selected data into $tempValue
        if (this._reference) {
            if (selectedRows && selectedRows.length > 0) {
                // check whether it is single-select or multi-select mode
                if (this._reference.mode === SelectMode.radio) {
                    // single-select mode: take the first item
                    this._reference.eruptField.eruptFieldJson.edit.$tempValue = selectedRows[0];
                } else {
                    // multi-select mode: save the entire array
                    this._reference.eruptField.eruptFieldJson.edit.$tempValue = selectedRows;
                }
            } else {
                this._reference.eruptField.eruptFieldJson.edit.$tempValue = null;
            }
        }
    }

    downloadExcelTemplate() {
        this.dataService.downloadExcelTemplate(this.eruptBuildModel.eruptModel.eruptName);
    }

    // export in a server format; Excel when none is given
    exportExcel(format?: string) {
        const ids = this.selectedRows.length > 0
            ? this.selectedRows.map(r => r[this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol])
            : null;
        this.downloading = true;
        this.dataService.downloadExcel(this.eruptBuildModel.eruptModel.eruptName, this.buildQueryBody(),
            this._drill ? DataService.drillToHeader(this._drill) : {},
            (err?) => {
                this.downloading = false;
                if (err?.message) this.msg.warning(err.message);
            },
            ids,
            format
        );
    }


    clickTreeNode(event: string[]) {
        this.showTable = true;
        this.eruptBuildModel.eruptModel.eruptJson.linkTree.value = event;
        this.searchErupt.eruptJson.linkTree.value = event;
        this.query(1);
    }

    extraRowFun(condition: any) {
        this.extraRows = null;
        if (this.eruptBuildModel.eruptModel.extraRow) {
            this.dataService.extraRow(this.eruptBuildModel.eruptModel.eruptName, condition).subscribe(res => {
                this.extraRows = res;
            });
        }
    }

    // import from Excel
    importableExcel() {
        let model = this.modal.create({
            nzDraggable: true,
            nzKeyboard: true,
            nzTitle: "Excel " + this.i18n.fanyi("table.import"),
            nzOkText: null,
            nzCancelText: this.i18n.fanyi("global.close") + "（ESC）",
            nzWrapClassName: "modal-lg",
            nzContent: ExcelImportComponent,
            nzOnCancel: () => {
                if (model.getContentComponent().upload) {
                    this.query();
                }
            }
        });
        model.getContentComponent().eruptModel = this.eruptBuildModel.eruptModel;
        model.getContentComponent().drillInput = this._drill;
    }

    // runs the script an operation answered with
    execExpr(expr: string) {
        this.operation.execExpr(expr);
    }


    // the conditions on screen are worth keeping: they changed the active view, or narrow a table no view holds
    get saveViewShown(): boolean {
        if (!this.viewsReady) return false;
        return this.activeView ? this.viewModified : this.hasActiveConditions;
    }

    // a view the user may change is saved over, any other starts a new one
    get saveOverView(): boolean {
        return !!this.activeView?.editable && this.viewModified;
    }

    saveView() {
        this.saveOverView ? this.tableViews.saveOver() : this.tableViews.saveAs();
    }

    get hasActiveConditions(): boolean {
        if (!this.searchErupt) return false;
        return this.searchErupt.eruptFieldModels.some(f => {
            const v = f.eruptFieldJson.edit?.$value;
            return v !== null && v !== undefined && v !== '';
        });
    }

    // ─── In-place cell editing ────────────────────────────────────────────────

    // on by default: a cell runs the same pipeline as the edit form, so a table that may be
    // edited offers it unless @Power(cellEdit = false) withdraws it
    private cellEditPower(): boolean {
        const power = this.eruptBuildModel.eruptModel.eruptJson.power;
        return power.edit && power.cellEdit;
    }

    Scene = Scene;

    // a cell editor is always a single full-width control
    cellEditCol = colRules[1];

    // the cell open for editing, which the table (st) tells of: it owns the editor, this the value
    editingCell: { id: any, field: string, row: any } = null;

    // single-field build model driving the editor; a clone, so the row form's own
    // state on eruptBuildModel is never touched by an inline edit
    cellEditModel: EruptBuildModel = null;

    @ViewChild("cellForm") cellForm: EditTypeComponent;

    cellSaving: boolean = false;

    // heading of the floating editor, so a panel outside the column still names its field
    cellEditTitle: string = "";

    // what st asks of this table while a cell is edited
    readonly cellEditor: STCellEditor = {
        allow: record => this.cellEditAllowed(record),
        open: edit => this.beginCellEdit(edit.record, edit.column),
        commit: (_, done) => this.commitCellEdit(done),
        close: () => {
            this.editingCell = null;
            this.cellEditModel = null;
        }
    };

    private cellFieldModel(fieldName: string): EruptFieldModel {
        return this.eruptBuildModel.eruptModel.eruptFieldModels.find(f => f.fieldName === fieldName);
    }

    // the erupt field a column edits, which is its index for every column except a reference
    // projection, where the index names the projected column instead
    private colFieldName(col: STColumn): string {
        return col[UiBuildService.FIELD_NAME_KEY] || this.colIndexStr(col);
    }

    // a row may withdraw edit permission on its own via __power__, as the row edit button does
    cellEditAllowed(item: any): boolean {
        if (item[TableStyle.power]) {
            return (<Power>item[TableStyle.power]).edit !== false;
        }
        return true;
    }

    // readies the editor of a cell; false when no panel is to open (a reference goes to its picker)
    private beginCellEdit(item: any, col: STColumn): boolean {
        if (this.cellSaving) {
            return false;
        }
        const fieldName = this.colFieldName(col);
        const field = this.cellFieldModel(fieldName);
        if (!field) {
            return false;
        }
        if (UiBuildService.isReferenceEdit(field.eruptFieldJson.edit.type)) {
            this.pickReferenceCell(item, field);
            return false;
        }
        // the editor is the very same component the row form uses, fed a one-field model
        const clone: EruptFieldModel = deepClone(field);
        this.cellEditModel = {
            eruptModel: {
                ...this.eruptBuildModel.eruptModel,
                eruptFieldModels: [clone]
            }
        } as EruptBuildModel;
        this.dataHandler.objectToEruptValue({[fieldName]: item[fieldName]}, this.cellEditModel);
        this.cellEditTitle = clone.eruptFieldJson.edit.title;
        this.editingCell = {
            id: item[this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol],
            field: fieldName,
            row: item
        };
        return true;
    }

    // saves the open cell, then tells st whether its editor may close
    private commitCellEdit(done: (saved?: boolean) => void): void {
        if (!this.cellForm.numbersValid()) {
            done(false);
            return;
        }
        const {id, field, row: item} = this.editingCell;
        // reuse the form's own value conversion, so dates, choices and prefixes behave identically
        const value = this.dataHandler.eruptValueToObject(this.cellEditModel)[field] ?? null;
        if (value === item[field] || (this.blankCell(value) && this.blankCell(item[field]))) {
            done();
            return;
        }
        this.saveCell(id, field, value, done);
    }

    /**
     * A reference is chosen in the very modal the row form opens, so the cell goes straight to it
     * rather than to a panel whose only control opens that same modal. The row carries the
     * projected label and not the referenced id, so the picker starts empty: whatever is chosen
     * replaces the reference, and an existing one cannot be cleared this way.
     */
    private pickReferenceCell(item: any, field: EruptFieldModel): void {
        if (this.cellSaving) {
            return;
        }
        const id = item[this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol];
        // the picker writes its selection onto the field it is handed, so it gets a blank clone
        const clone: EruptFieldModel = deepClone(field);
        clone.eruptFieldJson.edit.$value = null;
        clone.eruptFieldJson.edit.$tempValue = null;
        if (clone.eruptFieldJson.edit.type === EditType.REFERENCE_TREE) {
            this.pickReferenceTree(id, field.fieldName, clone);
        } else {
            this.pickReferenceRow(id, field.fieldName, clone);
        }
    }

    private pickReferenceTree(id: any, fieldName: string, clone: EruptFieldModel): void {
        const treeType = clone.eruptFieldJson.edit.referenceTreeType;
        const ref = this.modal.create({
            nzWrapClassName: "modal-xs",
            nzKeyboard: true,
            nzDraggable: true,
            nzStyle: {top: "30px"},
            nzTitle: clone.eruptFieldJson.edit.title,
            nzCancelText: this.i18n.fanyi("global.close") + "（ESC）",
            nzContent: TreeSelectComponent,
            nzOnOk: () => {
                const picked = clone.eruptFieldJson.edit.$tempValue;
                if (!picked) {
                    this.msg.warning(this.i18n.fanyi("global.select.one"));
                    return false;
                }
                this.saveCell(id, fieldName, {
                    [treeType.id]: picked.id,
                    [treeType.label]: picked.label
                });
                return true;
            }
        });
        Object.assign(ref.getContentComponent(), {
            eruptModel: this.eruptBuildModel.eruptModel,
            eruptField: clone,
            dependVal: null,
            multiple: false
        });
    }

    private pickReferenceRow(id: any, fieldName: string, clone: EruptFieldModel): void {
        const tableType = clone.eruptFieldJson.edit.referenceTableType;
        const ref = this.modal.create({
            nzWrapClassName: "modal-xxl",
            nzKeyboard: true,
            nzDraggable: true,
            nzStyle: {top: "24px"},
            nzBodyStyle: {padding: "0"},
            nzTitle: clone.eruptFieldJson.edit.title,
            nzCancelText: this.i18n.fanyi("global.close") + "（ESC）",
            nzContent: TableComponent,
            nzOnOk: () => {
                const picked = clone.eruptFieldJson.edit.$tempValue;
                if (!picked) {
                    this.msg.warning(this.i18n.fanyi("global.select.one"));
                    return false;
                }
                this.saveCell(id, fieldName, {
                    [tableType.id]: picked[tableType.id],
                    // the picker's rows are flat, so a nested label reaches it with "_" separators
                    [tableType.label]: picked[tableType.label.replace(".", "_")] || "-----"
                });
                return true;
            }
        });
        ref.getContentComponent().referenceTable = {
            eruptBuild: {eruptModel: this.eruptBuildModel.eruptModel} as EruptBuildModel,
            eruptField: clone,
            mode: SelectMode.radio,
            dependVal: null,
            parentEruptName: null,
            tabRef: false
        };
    }

    private saveCell(id: any, field: string, value: any, done?: (saved: boolean) => void): void {
        this.cellSaving = true;
        this.dataService.updateEruptCell(this.eruptBuildModel.eruptModel.eruptName, id, field, value)
            .subscribe({
                next: res => {
                    this.cellSaving = false;
                    if (res.status === Status.SUCCESS) {
                        this.msg.success(this.i18n.fanyi("global.update.success"));
                        done?.(true);
                        // the server may have derived other columns of the row, so re-read the page
                        this.query();
                    } else {
                        // a rejected edit keeps the editor open so the value can be corrected
                        done?.(false);
                    }
                },
                error: () => {
                    this.cellSaving = false;
                    done?.(false);
                }
            });
    }

    // Columns with a render template bypass the column format, so the read-only text of an
    // editable cell is produced here. Only the types the grid offers inline need covering.
    cellDisplay(item: any, col: STColumn): string {
        const fieldName = this.colIndexStr(col);
        const value = item[fieldName];
        if (this.blankCell(value)) {
            return "";
        }
        const edit = this.cellFieldModel(fieldName)?.eruptFieldJson.edit;
        switch (edit?.type) {
            case EditType.BOOLEAN:
                return value === true || value === "true"
                    ? (edit.boolType.trueText || this.i18n.fanyi("Y"))
                    : (edit.boolType.falseText || this.i18n.fanyi("N"));
            case EditType.CHOICE:
                return this.cellChoice(fieldName, value)?.label ?? String(value);
            case EditType.NUMBER:
            case EditType.SLIDER:
                return isNaN(Number(value)) ? String(value) : Number(value).toLocaleString();
            default:
                return this.cellDateDisplay(col, value);
        }
    }

    // dates reach the client as ISO text, which is unreadable raw; mirror what the DATE and
    // DATE_TIME columns render through their format
    private cellDateDisplay(col: STColumn, value: any): string {
        const viewType = col[UiBuildService.VIEW_TYPE_KEY];
        if (viewType !== ViewType.DATE && viewType !== ViewType.DATE_TIME) {
            return String(value);
        }
        const text = String(value);
        if (viewType === ViewType.DATE && text.startsWith("<") && text.endsWith(">")) {
            return text;
        }
        const date = new Date(text);
        if (isNaN(date.getTime())) {
            return text;
        }
        return viewType === ViewType.DATE ? date.toLocaleDateString() : date.toLocaleString();
    }

    /**
     * A column with a render template bypasses the column format and its click handler, so an
     * editable cell has to paint itself. This says which shape to paint; the
     * editable view types are limited to the ones covered here.
     */
    cellKind(col: STColumn): string {
        const viewType = col[UiBuildService.VIEW_TYPE_KEY];
        if (viewType === ViewType.PROGRESS) {
            return "progress";
        }
        if (viewType === ViewType.COLOR) {
            return "color";
        }
        if (viewType === ViewType.ICON) {
            return "icon";
        }
        const editType = this.cellFieldModel(this.colIndexStr(col))?.eruptFieldJson.edit?.type;
        if (editType === EditType.BOOLEAN) {
            return "bool";
        }
        if (editType === EditType.TAGS) {
            return "tags";
        }
        // Without a render template these columns go through ST's default `safeHtml`, so a
        // backend value like `<span style='color:#09f'>…</span>` paints as markup; keep that.
        // SAFE_TEXT exists precisely to escape (its column sets safeType "text"), and a NUMBER
        // is formatted from the raw value, so both stay plain text.
        if (viewType === ViewType.SAFE_TEXT || viewType === ViewType.NUMBER) {
            return "text";
        }
        return "html";
    }

    // tags are stored joined by a separator, as a JSON array string when the separator is "[]", or as an array
    cellTags(item: any, col: STColumn): string[] {
        const fieldName = this.colIndexStr(col);
        const value = item[fieldName];
        if (this.blankCell(value)) {
            return [];
        }
        return parseTags(value, this.cellFieldModel(fieldName)?.eruptFieldJson.edit?.tagsType?.joinSeparator);
    }

    // percentage a PROGRESS column would fill, using the slider bounds when the field has them
    cellProgress(item: any, col: STColumn): number {
        const fieldName = this.colIndexStr(col);
        const num = Number(item[fieldName]);
        if (isNaN(num)) {
            return 0;
        }
        const edit = this.cellFieldModel(fieldName)?.eruptFieldJson.edit;
        const slider = edit?.type === EditType.SLIDER ? edit.sliderType : null;
        const min = slider?.min || 0;
        const max = slider ? slider.max : 100;
        const range = max - min;
        return range > 0 ? Math.round(Math.min(Math.max((num - min) / range * 100, 0), 100)) : 0;
    }

    cellTagColor(item: any, col: STColumn): string {
        const value = item[this.colIndexStr(col)];
        if (this.blankCell(value)) {
            return null;
        }
        return value === true || value === "true" ? "green" : "red";
    }

    // the column asked for centred content (BOOLEAN, TAGS ...), which the cell's flex row
    // would otherwise override
    cellCentered(col: STColumn): boolean {
        const cls = col.className;
        if (!cls) {
            return false;
        }
        return Array.isArray(cls) ? cls.indexOf("text-center") !== -1 : String(cls).indexOf("text-center") !== -1;
    }

    // keeps the colour a CHOICE column would normally paint, without going through innerHTML
    cellColor(item: any, col: STColumn): string {
        const fieldName = this.colIndexStr(col);
        const edit = this.cellFieldModel(fieldName)?.eruptFieldJson.edit;
        if (edit?.type !== EditType.CHOICE) {
            return null;
        }
        const vl = this.cellChoice(fieldName, item[fieldName]);
        return safeColor(vl?.color);
    }

    // options may be declared inline or produced by a fetch handler, and choiceMap holds both
    private cellChoice(fieldName: string, value: any): VL {
        return this.cellFieldModel(fieldName)?.choiceMap?.get(value + "");
    }

    private blankCell(value: any): boolean {
        return value === null || value === undefined || value === "";
    }

    private colIndexStr(col: STColumn): string {
        return (Array.isArray(col.index) ? col.index[0] : col.index) as string;
    }

    // column index uses "_" instead of "." for nested paths, so normalize vis fields the same way
    private visFieldVisible(colIndex: string): boolean {
        const vis = this.view;
        if (!vis || vis.type !== VisType.TABLE || !vis.fields || !vis.fields.length) {
            return true;
        }
        const hit = vis.fields.some(f => f.replace(/\./g, "_") === colIndex);
        return vis.fieldVisibility === FieldVisibility.INCLUDE ? hit : !hit;
    }

    // ---------- column settings ----------

    // What the user makes of the columns (which show, how wide, pinned where, in which order) is
    // st's to apply; it is kept here, with the other settings of the model, in the browser
    // While a saved view is on, the columns are the view's: changes to them stay with the page until the
    // view is saved, and the columns this browser keeps for the model come back once it is left
    readonly columnStore: STColumnStore = {
        load: () => {
            if (this.viewColumns) return {columns: this.viewColumns.columns, order: this.viewColumns.order};
            const saved = this.eruptLocalSettings.get(this.eruptBuildModel.eruptModel.eruptName);
            return {columns: saved.columns, order: saved.columnOrder};
        },
        save: state => {
            if (this.activeView) {
                this.viewColumns = {columns: state.columns, order: state.order};
                this.refreshViewModified();
                return;
            }
            this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName,
                {columns: state.columns, columnOrder: state.order});
        }
    };

    // ---------- saved views

    // `?view=` holds the saved view on screen
    private static readonly VIEW_PARAM = "view";

    savedViews: TableView[] = [];

    activeView: TableView | null = null;

    viewModified: boolean = false;

    // the views can be saved here: the routed table of an application that has erupt-upms
    viewsReady: boolean = false;

    private viewColumns: { columns?: any, order?: string[] } | null = null;

    // the code a saved view's layout goes by, which its writes send back (EruptTableViewService.VIS_PREFIX)
    private static readonly LAYOUT_PREFIX = "view.";

    // a model of an erupt-cloud node writes through its node, which knows its declared views alone
    get layoutable(): boolean {
        return this.routed() && this.eruptBuildModel?.eruptModel.eruptName.indexOf(".") === -1;
    }

    // the table as it is now, as a view would keep it
    readonly viewSnapshot = (): TableViewConfig => {
        const saved = this.viewColumns ?? (() => {
            const local = this.eruptLocalSettings.get(this.eruptBuildModel.eruptModel.eruptName);
            return {columns: local.columns, order: local.columnOrder};
        })();
        return {
            vis: this.vis.length ? (this.vis[this.selectedVisIndex]?.code ?? TableComponent.VIS_RAW_TABLE) : undefined,
            sort: this.dataPage.sort ? Object.entries(this.dataPage.sort).map(([field, direction]) =>
                ({field, direction: direction as SortType})) : [],
            search: this.dataHandler.searchState(this.searchErupt),
            columns: saved.columns ?? {},
            columnOrder: saved.order ?? [],
            // the layout is set in the view's dialog alone: the table carries the active view's
            layout: this.activeView?.config?.layout ?? null
        };
    };

    private refreshViewModified() {
        this.viewModified = !!this.activeView
            && TableComponent.viewKey(this.viewSnapshot()) !== TableComponent.viewKey(this.activeView.config);
    }

    // what tells two views apart: absent parts read as empty ones
    private static viewKey(config: TableViewConfig): string {
        return JSON.stringify({
            vis: config?.vis ?? null, sort: config?.sort ?? [],
            search: config?.search ?? null, columns: config?.columns ?? {}, order: config?.columnOrder ?? [],
            layout: config?.layout ?? null
        });
    }

    // The saved views of the model, and the one to open on: the URL's, else the one last used here.
    // The first query waits for the list only when there is a view to open on.
    private loadViews(eruptName: string, then: () => void) {
        if (!this.routed() || this.sheet) {
            then();
            return;
        }
        const wanted = this.route.snapshot.queryParamMap.get(TableComponent.VIEW_PARAM)
            ?? this.eruptLocalSettings.get(eruptName).viewId;
        let started = false;
        const start = () => {
            if (started) return;
            started = true;
            then();
        };
        if (wanted == null) start();
        this.dataService.tableViews(eruptName).subscribe({
            next: res => {
                if (eruptName !== this.eruptBuildModel?.eruptModel.eruptName) return;
                this.viewsReady = !!res?.success;
                this.savedViews = res?.data || [];
                const view = wanted == null ? null : this.savedViews.find(v => String(v.id) === String(wanted));
                if (view && !started) {
                    this.layView(view);
                    // a link carrying a search opens on it, over the view
                    if (this.dataHandler.applySearchState(this.searchErupt, this.urlSearchState())) this.hideCondition = false;
                }
                start();
                this.refreshViewModified();
            },
            error: () => start()
        });
    }

    async pickView(view: TableView | null) {
        if (!await this.mayDrop()) return;
        this.layView(view);
        this.query(1);
    }

    // Lays a view over the table, or with null takes the table back to how the model declares it
    private layView(view: TableView | null) {
        const config: TableViewConfig = view?.config ?? {};
        this.activeView = view;
        this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName, {viewId: view ? String(view.id) : undefined});
        if (this.layConditions(config)) this.hideCondition = false;
        const vis = config.vis ? this.visIndexOf(config.vis) : null;
        if (vis !== null && vis !== this.selectedVisIndex) {
            this.selectedVisIndex = vis;
            this.dataPage.data = [];
        }
        const customVis = view && config.layout && this.layoutable
            ? layoutVis(config.layout, TableComponent.LAYOUT_PREFIX + view.id, view.name, this.eruptBuildModel.eruptModel) : null;
        if (JSON.stringify(customVis) !== JSON.stringify(this.customVis)) {
            this.customVis = customVis;
            this.dataPage.data = [];
        }
        this.viewColumns = view ? {columns: config.columns ?? {}, order: config.columnOrder ?? []} : null;
        // the tables read the column settings again
        this.columns = [...(this.columns || [])];
        this.viewModified = false;
    }

    // The search and the sort of a view (or, with an empty config, none); true when a search was laid
    private layConditions(config: TableViewConfig): boolean {
        // the sort: the view's, of the fields that can still be sorted by
        const sorts = (config.sort ?? []).filter(s => this.sortFields.some(f => f.column === s.field));
        this.dataPage.sort = sorts.length ? Object.fromEntries(sorts.map(s => [s.field, s.direction])) : null;
        this.selectedSorts = sorts.map(s => ({field: this.sortFields.find(f => f.column === s.field), direction: s.direction}));
        this.dataHandler.emptyEruptValue({eruptModel: this.searchErupt}, true);
        this.dataHandler.resetSearchOperators(this.searchErupt);
        const searched = this.dataHandler.applySearchState(this.searchErupt, config.search);
        this.searchComponent?.sync();
        return searched;
    }

    viewsChange(views: TableView[]) {
        this.savedViews = views;
    }

    // the table the settings act on: the plain one, the first of a grouped view, or the sheet's
    // (which keeps its own settings: its columns are the fields edited, not the ones shown)
    private get columnSt(): STComponent | undefined {
        return this.st ?? this.groupView?.st ?? this.sheetView?.grid.st;
    }

    // the tables of a grouped view each read the settings for themselves: they are handed the columns again
    private columnsChanged() {
        if (!this.st) this.columns = [...this.columns];
    }

    get columnListForCtrl(): STColumnChoice[] {
        return this.columnSt?.columnChoices ?? [];
    }

    showColumn(col: STColumnChoice, show: boolean) {
        this.columnSt?.showColumn(col.key, show);
        this.columnsChanged();
    }

    onColumnDrop(event: CdkDragDrop<STColumnChoice[]>) {
        const list = this.columnListForCtrl;
        if (event.previousIndex === event.currentIndex) return;
        this.columnSt?.moveColumn(list[event.previousIndex].key, list[event.currentIndex].key);
        this.columnsChanged();
    }

    cycleColumnPin(col: STColumnChoice) {
        this.columnSt?.pinColumn(col.key);
        this.columnsChanged();
    }

    getColumnPinTooltip(col: STColumnChoice): string {
        if (!col.fixed) return this.i18n.fanyi('table.column.pin.left');
        if (col.fixed === 'left') return this.i18n.fanyi('table.column.pin.right');
        return this.i18n.fanyi('table.column.unpin');
    }

    // an auto-refresh interval as it reads: 30s, 5min
    refreshEvery(seconds: number): string {
        return seconds < 60 ? seconds + "s" : seconds / 60 + "min";
    }

    setAutoRefresh(seconds: number) {
        this.autoRefreshSeconds = seconds;
        if (this.refreshTimeInterval) {
            clearInterval(this.refreshTimeInterval);
            this.refreshTimeInterval = null;
        }
        if (seconds > 0) {
            this.refreshTimeInterval = setInterval(() => this.query(), seconds * 1000);
        }
    }

    duplicateRow() {
        const selectedRow = this.selectedRows[0];
        const pkCol = this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
        const id = selectedRow[pkCol];
        const eruptName = this.eruptBuildModel.eruptModel.eruptName;
        this.dataService.queryEruptDataById(eruptName, id).subscribe(data => {
            // the copy is a new record all the way down: its one-to-many rows and one-to-one record too
            stripPk(data, this.eruptBuildModel);
            let fullLine = false;
            const layout = this.eruptBuildModel.eruptModel.eruptJson.layout;
            if (layout && layout.formSize == FormSize.FULL_LINE) fullLine = true;
            this.formModal.open({
                owner: this,
                title: this.i18n.fanyi("global.copy"),
                fullLine,
                okText: this.i18n.fanyi("global.add"),
                params: {
                    eruptBuildModel: this.eruptBuildModel,
                    behavior: Scene.ADD,
                    prefillData: data,
                    header: this._drill ? DataService.drillToHeader(this._drill) : {}
                },
                onOk: async ref => {
                    if (!this.adding) {
                        this.adding = true;
                        setTimeout(() => this.adding = false, 500);
                        if (ref.getContentComponent().beforeSaveValidate()) {
                            let header: any = {};
                            if (this.linkTree) {
                                const lt = this.eruptBuildModel.eruptModel.eruptJson.linkTree;
                                if (lt.dependNode && lt.value) header["link"] = lt.value;
                            }
                            if (this._drill) Object.assign(header, DataService.drillToHeader(this._drill));
                            const flow = await this.flow.header("ADD");
                            if (!flow) return false;
                            Object.assign(header, flow);
                            const res = await this.dataService.addEruptData(
                                eruptName,
                                this.dataHandler.eruptValueToObject(this.eruptBuildModel),
                                header
                            ).toPromise();
                            if (res?.status !== Status.INFO) this.msg.success(this.i18n.fanyi("global.add.success"));
                            this.query();
                            return true;
                        }
                    }
                    return false;
                }
            });
        });
    }

    resetColumnWidths() {
        this.columnSt?.resetColumnWidths();
        this.columnsChanged();
    }


    //---------- row drag sort ----------

    dragOptions: STDragOptions = {
        dropped: (e: CdkDragDrop<any>) => {
            let offset = 0;
            let layout = this.eruptBuildModel.eruptModel.eruptJson.layout;
            // with front paging the CDK indexes are relative to the current page
            if (layout && layout.pagingType == PagingType.FRONT) {
                offset = (this.st.pi - 1) * this.st.ps;
            }
            this.applyDragSort(offset + e.previousIndex, offset + e.currentIndex);
        }
    };

    // The sheet (a view of its own, or batch edit) drags its rows. It may hold some of the page (the
    // rows picked for a batch edit), and drafts below them: a move is told by the records it lands between.
    private sheetDragOptions: STDragOptions = {
        handle: true,
        dropped: (e: CdkDragDrop<any>) => {
            const shown = this.sheetData || [];
            const from = shown[e.previousIndex], to = shown[e.currentIndex];
            if (from && to) {
                this.applyDragSort(this.dataPage.data.indexOf(from), this.dataPage.data.indexOf(to));
            }
        }
    };

    get sheetDrag(): STDragOptions {
        return this.view?.type === VisType.SHEET && this.dragSortAllowed() ? this.sheetDragOptions : null;
    }

    // drag is disallowed when user sorted by a column other than the drag sort field
    dragSortAllowed(): boolean {
        if (!this.dragSortField || this._reference) return false;
        return !this.dataPage.sort || Object.keys(this.dataPage.sort).every(f => f === this.dragSortField);
    }

    // blocks the mousedown from reaching the row's CdkDrag unless it starts on the grip cell
    private dragHandleFilter = (e: MouseEvent) => {
        if (!this.dragSortAllowed()) return;
        let target = e.target as HTMLElement;
        // (only the rows of the table: the sheet of a batch edit has a grip of its own, and its
        // cells hold controls that must have their mousedown)
        let tr = target.closest(".erupt-drag-sort tbody tr.cdk-drag");
        if (!tr || !this.el.nativeElement.contains(tr)) return;
        let td = target.closest("td") as HTMLTableCellElement;
        if (td && td.cellIndex === 0 && !target.closest("label,input,.ant-checkbox-wrapper")) {
            this.freezeRowStylesForDragPreview(tr as HTMLTableRowElement);
            return;
        }
        e.stopPropagation();
    };

    // CDK builds the drag preview by cloning the <tr> into the overlay, where table layout and
    // ant-table cell padding no longer apply; pin them inline before the clone happens
    private freezeRowStylesForDragPreview(tr: HTMLTableRowElement) {
        let cells = Array.from(tr.cells);
        let styles = cells.map(cell => {
            let s = getComputedStyle(cell);
            return {width: s.width, padding: s.padding, textAlign: s.textAlign};
        });
        cells.forEach((cell, i) => {
            cell.style.width = styles[i].width;
            cell.style.padding = styles[i].padding;
            cell.style.textAlign = styles[i].textAlign;
        });
        document.addEventListener("mouseup", () => cells.forEach(cell => {
            cell.style.width = cell.style.padding = cell.style.textAlign = "";
        }), {once: true});
    }

    private applyDragSort(from: number, to: number) {
        if (from === to) return;
        let field = this.dragSortField;
        let data = [...this.dataPage.data];
        let values = data.map(row => row[field]);
        let allNumeric = values.every(v => typeof v === "number") && new Set(values).size === values.length;
        let sorted: number[];
        if (allNumeric) {
            let desc = this.dataPage.sort && (this.dataPage.sort[field] + "").toUpperCase().startsWith("DESC");
            sorted = [...values].sort((a, b) => desc ? b - a : a - b);
        } else {
            // initialize sequential order values when current values are absent or duplicated
            let base = (this.dataPage.pi - 1) * this.dataPage.ps;
            sorted = values.map((_, i) => base + i + 1);
        }
        let moved = data.splice(from, 1)[0];
        data.splice(to, 0, moved);
        let pk = this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
        let sortData: { [id: string]: number } = {};
        data.forEach((row, i) => {
            if (row[field] !== sorted[i]) {
                sortData[row[pk]] = sorted[i];
                row[field] = sorted[i];
            }
        });
        this.dataPage.data = data;
        if (Object.keys(sortData).length) {
            this.dataService.dragSortEruptData(this.eruptBuildModel.eruptModel.eruptName, sortData).subscribe(res => {
                if (res.status == Status.SUCCESS) {
                    // the rows of a batch edit hold the order too: saving one must not take it back
                    this.sheetView?.takeStored(field, sortData);
                    this.msg.success(this.i18n.fanyi("global.update.success"));
                } else {
                    this.query();
                }
            });
        }
    }

    protected readonly SortType = SortType;

    // determine whether a field is a numeric or date type
    isNumericOrDateType(field: View): boolean {
        return field.type === ViewType.NUMBER ||
            field.type === ViewType.PROGRESS ||
            field.type === ViewType.DATE ||
            field.type === ViewType.DATE_TIME;
    }

    // get the list of available fields (excluding already selected ones)
    getAvailableFields(): View[] {
        return this.sortFields.filter(f => !this.selectedSorts.some(s => s.field.column === f.column));
    }

    // add a sort field
    addSortField(field: View) {
        if (!this.selectedSorts.some(s => s.field.column === field.column)) {
            this.selectedSorts.push({
                field: field,
                direction: SortType.ASC
            });
        }
    }

    // remove a sort field
    removeSortField(index: number) {
        this.selectedSorts.splice(index, 1);
    }

    // drag-and-drop sort
    onSortDrop(event: CdkDragDrop<Array<{ field: View, direction: SortType }>>) {
        moveItemInArray(this.selectedSorts, event.previousIndex, event.currentIndex);
    }

    // apply sort
    async applySort() {
        if (!await this.mayDrop()) {
            return;
        }
        if (this.selectedSorts.length === 0) {
            this.dataPage.sort = null;
        } else {
            let sortObj = {};
            this.selectedSorts.forEach(sort => {
                sortObj[sort.field.column] = sort.direction;
            });
            this.dataPage.sort = sortObj;
        }
        this.showSortPopover = false;
        this.query(1, this.dataPage.ps, this.dataPage.sort);
    }

    // handle field selection change
    onFieldSelectChange(field: View) {
        if (field) {
            this.addSortField(field);
            // clear the selection so the same field can be selected again
            setTimeout(() => {
                this.tempSelectedField = null;
            }, 0);
        }
    }

    private _printPk: any;
    private _printSelectRef: NzModalRef;
    printLoading: boolean = false;

    readonly canPrint = canPrint;
    printConfigLoading: boolean = false;

    printSelectedRows() {
        this.printRecord(this.selectedRows[0][this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol]);
    }

    // Print one record: pick a layout when print templates exist, otherwise the built-in preview.
    printRecord(pk: any) {
        const eruptName = this.eruptBuildModel.eruptModel.eruptName;
        this._printPk = pk;
        this.printLoading = true;
        this.dataService.printConfigList(eruptName).subscribe({
            next: res => {
                this.printLoading = false;
                const configs = res.data || [];
                if (configs.length === 0) {
                    this.builtinPrint(this._printPk);
                } else {
                    this.printSelectData = configs;
                    this._printSelectRef = this.modal.create({
                        nzTitle: this.i18n.fanyi("print.select_layout"),
                        nzContent: this.printSelectTpl,
                        nzDraggable: true,
                        nzWidth: 400,
                        nzBodyStyle: {padding: '0'},
                        nzFooter: null
                    });
                }
            },
            error: () => {
                this.printLoading = false;
                this.builtinPrint(this._printPk);
            }
        });
    }

    onPrintSelect(cfg: any) {
        const eruptName = this.eruptBuildModel.eruptModel.eruptName;
        // go on only once the picker is gone: the print dialog blocks the page, and a modal still
        // animating out when it opens never finishes, leaving its mask behind
        this._printSelectRef.afterClose.subscribe(() => {
            if (!cfg) {
                this.builtinPrint(this._printPk);
            } else {
                this.doTemplatePrint(eruptName, this._printPk, cfg);
            }
        });
        this._printSelectRef.close();
    }

    private builtinPrint(pk: any) {
        const msgLoading = this.msg.loading(this.i18n.fanyi("global.print"), {nzDuration: 0});
        this.dataService.queryEruptDataById(this.eruptBuildModel.eruptModel.eruptName, pk).subscribe({
            next: data => {
                this.msg.remove(msgLoading.messageId);
                this.openBuiltinPrintModal(data);
            },
            error: () => this.msg.remove(msgLoading.messageId)
        });
    }

    private openBuiltinPrintModal(data: any) {
        const printBuildModel = deepClone(this.eruptBuildModel);
        this.dataHandler.objectToEruptValue(data, printBuildModel);
        const modal = this.modal.create({
            nzTitle: this.i18n.fanyi("print.preview"),
            nzContent: PrintTypeComponent,
            nzWidth: 700,
            nzStyle: {top: '30px'},
            nzBodyStyle: {maxHeight: '75vh', overflow: 'auto'},
            nzMaskClosable: false,
            nzDraggable: true,
            nzOkText: this.i18n.fanyi("global.print"),
            nzOnOk: () => {
                modal.getContentComponent().print();
                return false;
            }
        });
        modal.getContentComponent().eruptBuildModel = printBuildModel;
    }

    private doTemplatePrint(eruptName: string, pk: any, config: { id: number, pageConfig: any }) {
        const msgLoading = this.msg.loading(this.i18n.fanyi("global.print"), {nzDuration: 0});
        this.dataService.renderPrint(eruptName, pk, config.id).subscribe({
            next: res => {
                this.msg.remove(msgLoading.messageId);
                const pc = config.pageConfig || {};
                printHtml(res.data, printPageCss(pc.paperSize, pc.orientation || 'portrait',
                    `${pc.marginTop ?? 10}mm ${pc.marginRight ?? 10}mm ${pc.marginBottom ?? 10}mm ${pc.marginLeft ?? 10}mm`));
            },
            error: () => this.msg.remove(msgLoading.messageId)
        });
    }

    // ── Config: template list CRUD ──
    // the model's node in erupt-atlas, for whoever has the graph in their menu; a drill or a picker
    // is a lookup inside another page, not the model's own page
    get atlasRoute(): string | null {
        const link = this._drill || this._reference ? null : this.menuSrv.getItem(ATLAS_MENU)?.link;
        return link ? `${link}?erupt=${encodeURIComponent(this.eruptBuildModel.eruptModel.eruptName)}` : null;
    }

    // the designer on this model, for whoever may design it: a model built in the designer opens its
    // design, a code model that allows added fields (@EruptExtensible) the design of those fields
    get designRoute(): string | null {
        const model = this.eruptBuildModel.eruptModel;
        if (this._drill || this._reference) return null;
        const name = encodeURIComponent(model.eruptName);
        if (model.tags?.[EruptTagEnum.DESIGNED]) return this.statusService.hasMenuValue(DESIGNER_AUTH) ? "/designer/" + name : null;
        if (model.tags?.[EruptTagEnum.EXTENSIBLE]) return this.statusService.hasMenuValue(EXTEND_AUTH) ? "/designer/extend/" + name : null;
        return null;
    }

    managePrintConfig() {
        const eruptName = this.eruptBuildModel.eruptModel.eruptName;
        this.printConfigLoading = true;
        this.dataService.printConfigList(eruptName).subscribe({
            next: res => {
                this.printConfigLoading = false;
                this.showPrintConfigList(eruptName, res.data || []);
            },
            error: () => this.printConfigLoading = false
        });
    }

    private showPrintConfigList(eruptName: string, configs: any[]) {
        this.printConfigListData = configs;
        this.printConfigListRef = this.modal.create({
            nzTitle: this.i18n.fanyi("print.layout"),
            nzContent: this.printConfigListTpl,
            nzDraggable: true,
            nzBodyStyle: {
                padding: '0'
            },
            nzWidth: 420,
            nzFooter: [{
                label: this.i18n.fanyi("table.add"),
                type: 'primary',
                onClick: () => {
                    this.printConfigListRef.close();
                    this.editPrintConfig(this.eruptBuildModel.eruptModel.eruptName,
                        {erupt: this.eruptBuildModel.eruptModel.eruptName, title: '', content: '', pageConfig: null});
                }
            }]
        });
    }

    deletePrintConfig(cfg: any) {
        const eruptName = this.eruptBuildModel.eruptModel.eruptName;
        this.dataService.printConfigDelete(eruptName, cfg.id).subscribe(() => {
            this.msg.success(this.i18n.fanyi("global.delete.success"));
            this.printConfigListData = this.printConfigListData.filter(c => c.id !== cfg.id);
        });
    }

    editPrintConfig(eruptName: string, cfg: any) {
        this.printConfigListRef?.close();
        const vars: PrintVar[] = eruptToPrintVars(this.eruptBuildModel);
        const isNew = !cfg.id;
        const ref = this.modal.create({
            nzTitle: isNew ? this.i18n.fanyi("global.new") : cfg.title,
            nzDraggable: true,
            nzContent: PrintTemplate,
            nzWidth: '900px',
            nzStyle: {top: '30px'},
            nzMaskClosable: false,
            nzKeyboard: false,
            nzOnOk: () => {
                const comp = ref.getContentComponent();
                const title = comp.getTitle()?.trim();
                if (!title) {
                    this.msg.warning(this.i18n.fanyi("print.input_title"));
                    return false as any;
                }
                const content = comp.getContent();
                const pageConfig = comp.getPageConfig();
                const data = {erupt: eruptName, title, content, pageConfig};
                const api = isNew
                    ? this.dataService.printConfigAdd(eruptName, data)
                    : this.dataService.printConfigUpdate(eruptName, {...data, id: cfg.id});
                api.subscribe(() => {
                    this.msg.success(this.i18n.fanyi(isNew ? "global.add.success" : "global.update.success"));
                    this.managePrintConfig();
                });
            }
        });
        const comp = ref.getContentComponent();
        comp.height = 460;
        comp.vars = vars;
        comp.value = cfg.content || '';
        comp.showTitle = true;
        comp.configTitle = cfg.title || '';
        comp.pageConfig = cfg.pageConfig || {
            paperSize: 'A4', orientation: 'portrait',
            marginTop: 10, marginRight: 10, marginBottom: 10, marginLeft: 10
        };
    }

    protected readonly TableSize = TableSize;

    // the row heights on offer in the toolbar, worded as the settings panel words them;
    // `height` is what the table's look (st-look.less) gives a row of that density
    protected readonly tableSizes = [
        {value: TableSize.SMALL, label: "global.density.small", height: 37},
        {value: TableSize.MIDDLE, label: "global.density.middle", height: 56},
        {value: TableSize.DEFAULT, label: "global.density.large", height: 96}
    ];

    // the height of a row is the table's and the sheet's: a card, a board or a matrix does not follow it
    get dense(): boolean {
        return !this.view || this.view.type === VisType.TABLE || this.view.type === VisType.SHEET;
    }

    // the height picked on this model; unset: what the settings panel says
    private sized: TableSize;

    get tableSize(): TableSize {
        return this.sized ?? this.settingSrv.layout["tableSize"] ?? TableSize.SMALL;
    }

    // the toolbar's pick stays with the model, the settings panel's is every model's default
    resize(size: TableSize): void {
        this.eruptLocalSettings.patch(this.eruptBuildModel.eruptModel.eruptName, {tableSize: this.sized = size});
    }

    // what the virtual scroller starts from before it has measured a row, and what the sheet gives a row
    get rowHeight(): number {
        return this.tableSizes.find(it => it.value === this.tableSize)?.height ?? this.tableSizes[0].height;
    }
}

