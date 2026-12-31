import {openResizableDrawer} from "@shared/component/resizable-drawer.component";
import {
    Component,
    ElementRef,
    EventEmitter,
    HostListener,
    Input,
    NgZone,
    OnDestroy,
    OnInit,
    Output,
    ViewChild
} from '@angular/core';
import {
    CubeKey,
    Dashboard,
    DashboardDSL,
    DashboardTheme,
    FilterDSL,
    isFigure,
    isMeasureOnly,
    ReportDSL,
    ReportType,
    SubModelDSL
} from "../../model/dashboard.model";
import {isScreen, screenOf} from "../../model/screen.util";
import {paletteColors} from "../../model/screen-palette";
import {formatNumber, rollFrame} from "../../model/number-format";
import {CubeApiService} from "../../service/cube-api.service";
import {PivotSheet} from '@antv/s2';
import {CubeFilter, CubeOperator, DimensionFormat, Direction} from "../../model/cube-query.model";
import {WindowModel} from "@shared/model/window.model";
import {
    Area,
    Bar,
    Chord,
    Column,
    Funnel,
    G2,
    Gauge,
    Heatmap,
    Line,
    Liquid,
    Pie,
    Progress,
    Radar,
    RadialBar,
    RingProgress,
    Rose,
    Sankey,
    SankeyOptions,
    Scatter,
    TinyArea,
    TinyColumn,
    TinyLine,
    Treemap,
    Waterfall,
    WordCloud
} from "@antv/g2plot";
import * as echarts from 'echarts/core';
import {MapChart} from 'echarts/charts';
import {TooltipComponent, VisualMapComponent} from 'echarts/components';
import {CanvasRenderer} from 'echarts/renderers';
import {BaseField, CubeMeta, FieldType} from "../../model/cube.model";
import {RestPath} from "../../../erupt/model/erupt.enum";
import {STColumn, STComponent} from "@shared/component/st";
import {NzDrawerService} from "ng-zorro-antd/drawer";
import {CubeDrillDetailComponent} from "../cube-drill-detail/cube-drill-detail.component";
import {forkJoin} from "rxjs";
import {addMonths} from 'date-fns';
import {localDateTime, toDate} from "@shared/util/date.util";
import {finalize} from "rxjs/operators";

echarts.use([MapChart, TooltipComponent, VisualMapComponent, CanvasRenderer]);

/** How long a KPI on a data screen takes to roll to a new figure */
const KPI_ROLL_MS = 1200;

/** The speed a table scrolls its rows at, in pixels a second, and how long it rests at either end */
const TABLE_SCROLL_SPEED = 30;
const TABLE_SCROLL_REST_MS = 2000;

/**
 * The dark G2 theme without its opaque canvas, so a chart sits on the panel of a data screen, with axis
 * labels and legends at the size the screen asks for. One theme per size, registered when first needed.
 */
function screenTheme(fontSize: number): string {
    const name = 'erupt-screen-' + fontSize;
    if (!SCREEN_THEMES.has(name)) {
        const theme = JSON.parse(JSON.stringify(G2.getTheme(DashboardTheme.DARK)));
        theme.background = 'transparent';
        const sized = (style: any) => style && (style.fontSize = fontSize);
        for (const axis of Object.values<any>(theme.components?.axis || {})) {
            sized(axis?.label?.style);
            sized(axis?.title?.style);
        }
        for (const legend of Object.values<any>(theme.components?.legend || {})) {
            sized(legend?.itemName?.style);
            sized(legend?.itemValue?.style);
        }
        sized(theme.labels?.style);
        sized(theme.innerLabels?.style);
        sized(theme.pieLabels?.style);
        G2.registerTheme(name, theme);
        SCREEN_THEMES.add(name);
    }
    return name;
}

const SCREEN_THEMES = new Set<string>();

/** How many rows a ranking asks for when the report names no number */
const RANKING_TOP = 10;

/** Types the template writes in HTML; every other one is drawn on a canvas */
const HTML_TYPES = new Set([
    ReportType.TABLE, ReportType.TEXT, ReportType.KPI, ReportType.FLIP, ReportType.KPI_GROUP, ReportType.RANKING,
]);

/** Chart types that draw a single series when no series field is set */
const SINGLE_SERIES = [
    ReportType.LINE, ReportType.AREA, ReportType.COLUMN, ReportType.BAR, ReportType.RADIAL_BAR, ReportType.RADAR,
    ReportType.SCATTER, ReportType.TINY_LINE, ReportType.TINY_AREA, ReportType.TINY_COLUMN,
];

@Component({
    selector: 'cube-puzzle-report',
    standalone: false,
    templateUrl: './cube-puzzle-report.html',
    styleUrl: './cube-puzzle-report.less'
})
export class CubePuzzleReport implements OnInit, OnDestroy {

    @Input() report: ReportDSL;

    @Input() dashboard: Dashboard;
    @Input() dsl: DashboardDSL;
    @Input() filters: FilterDSL[] = [];

    @Input() cubeMeta: CubeMeta;

    /** Triggered when a chart element (e.g., the bar/point corresponding to the X axis) is clicked to activate linkage filtering */
    @Output() filterLink = new EventEmitter<{ field: string; value: any }>();

    @ViewChild('chartContainer', {static: false}) chartContainer: ElementRef;

    @ViewChild('st', {static: false}) st: STComponent;

    @ViewChild('tableContainer', {static: false}) tableContainer: ElementRef;

    @ViewChild('pivotContainer', {static: false}) pivotContainer: ElementRef;

    @ViewChild('kpiValue', {static: false}) kpiValue: ElementRef<HTMLElement>;

    @ViewChild('rankingList', {static: false}) rankingList: ElementRef<HTMLElement>;

    // The rows of a ranking: a value of the dimension, its measure and the share of the largest one its bar takes
    ranking: { name: any; value: any; percent: number }[] = [];

    readonly digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

    // A KPI on a data screen rolls to each new figure. The frames run outside Angular and write the text node
    // the template owns, so a screen full of KPIs does not run change detection sixty times a second.
    private kpiRoll: number | null = null;     // the figure shown while rolling, null when at rest
    private kpiLast: number | null = null;     // the figure last landed on, rolled from at the next refresh
    private kpiFrame = 0;

    // A table may scroll its rows by itself (report.ui.autoScroll), pausing under the mouse
    tableHovered = false;
    private scrollFrame = 0;

    querying: boolean = false;

    requiredUnfilled: boolean = false;

    chartData: Record<string, any>[] = [];

    chart: any;

    // The row of the comparison period (year over year, month over month) a figure is set against
    private compareRow: Record<string, any> | null = null;

    private _compareSeriesOverride: string | null = null;

    private observer: IntersectionObserver;

    private resizeObserver: ResizeObserver;

    private visible: boolean = false;

    private s2: PivotSheet;

    // ST component configuration
    stColumns: STColumn[] = [];

    virtualScroll: boolean = false;

    scrollConfig: any = {x: '100%'};

    @Input() enableDrill: boolean = true; // whether drill-down is enabled

    // table filtering
    activeFilters: Map<string, any> = new Map(); // currently active filter conditions

    private subMetaCache: { [key: string]: CubeMeta } = {};

    // Dashboard-level theme wins; otherwise follow the global dark theme (html.dark).
    private get effectiveTheme(): DashboardTheme {
        return (this.isScreen ? DashboardTheme.DARK : this.dsl?.settings?.theme)
            || (document.documentElement.classList.contains("dark") ? DashboardTheme.DARK : DashboardTheme.LIGHT);
    }

    get dark(): boolean {
        return this.isScreen || this.dsl?.settings?.theme === DashboardTheme.DARK;
    }

    private get isScreen(): boolean {
        return isScreen(this.dashboard);
    }

    private getSubModelDSL(): SubModelDSL | null {
        if (!this.report?.subModel || !this.dsl?.subModels) return null;
        return this.dsl.subModels.find(m => m.id === this.report.subModel) || null;
    }

    private getCachedSubMeta(subModelDSL: SubModelDSL): CubeMeta | null {
        return this.subMetaCache[`${subModelDSL.source || 'local'}/${subModelDSL.cube}/${subModelDSL.explore}`] || null;
    }

    private loadAndCacheSubMeta(subModelDSL: SubModelDSL, callback: (meta: CubeMeta) => void) {
        const key = `${subModelDSL.source || 'local'}/${subModelDSL.cube}/${subModelDSL.explore}`;
        this.cubeApiService.cubeMetadata(subModelDSL.cube, subModelDSL.explore, subModelDSL.source).subscribe(res => {
            const meta = res.data;
            const fieldTitleMap = new Map<string, string>();
            const fieldMap = new Map<string, BaseField>();
            [...(meta.dimensions || []), ...(meta.measures || []), ...(meta.parameters || [])].forEach(it => {
                fieldTitleMap.set(it.code, it.title);
                fieldMap.set(it.code, it);
            });
            meta.fieldTitleMap = fieldTitleMap;
            meta.fieldMap = fieldMap;
            this.subMetaCache[key] = meta;
            callback(meta);
        });
    }

    /**
     * Get field title by field code
     */
    getFieldTitle(field: string): string {
        const subModelDSL = this.getSubModelDSL();
        if (subModelDSL) {
            const subMeta = this.getCachedSubMeta(subModelDSL);
            if (subMeta) return subMeta.fieldTitleMap?.get(field) || field;
        }
        return this.cubeMeta?.fieldTitleMap?.get(field) || field;
    }

    /**
     * Get field title by field code and return G2Plot meta configuration
     */
    private getFieldMeta(fields: string | string[]): Record<string, any> {
        const meta = {};
        const fieldArray = Array.isArray(fields) ? fields : [fields];
        fieldArray.forEach(f => {
            if (f) {
                meta[f] = {
                    alias: this.getFieldTitle(f),
                    // measures alone are written by a number format
                    ...(this.report.ui?.['format'] && f === this.report.cube[CubeKey.yField] ? {formatter: (value: any) => this.format(value)} : {})
                };
            }
        });
        return meta;
    }

    constructor(private cubeApiService: CubeApiService,
                public el: ElementRef,
                private drawerService: NzDrawerService,
                private zone: NgZone) {

    }

    @HostListener('window:resize')
    onResize() {
        if (this.report.type === ReportType.TABLE) {
            this.updateTableHeight();
        } else if (this.report.type === ReportType.PIVOT_TABLE) {
            if (this.s2) {
                this.s2.changeSheetSize(this.pivotContainer.nativeElement.clientWidth, this.pivotContainer.nativeElement.clientHeight);
                this.s2.render(false);
            }
        } else if (this.report.type === ReportType.MAP) {
            this.chart?.resize?.();
        }
    }

    ngOnInit(): void {
        this.querying = true;
        this.observer = new IntersectionObserver((entries) => {
            if (entries.some(entry => entry.isIntersecting || entry.intersectionRatio > 0)) {
                if (!this.visible) {
                    this.visible = true;
                    this.refresh();
                    if (this.observer) {
                        this.observer.disconnect();
                    }
                }
            }
        }, {
            rootMargin: '100px',
        });
        this.observer.observe(this.el.nativeElement);

        this.resizeObserver = new ResizeObserver(() => {
            if (this.visible) {
                this.onResize()
            }
        });
        this.resizeObserver.observe(this.el.nativeElement);
    }

    /**
     * Update table height
     */
    private updateTableHeight(): void {
        if (this.tableContainer && this.tableContainer.nativeElement) {
            const containerHeight = this.tableContainer.nativeElement.clientHeight;
            if (containerHeight > 0) {
                this.scrollConfig = {
                    x: '100%',
                    y: `${containerHeight - 40}px`
                };
                if (this.st) {
                    this.st.cd();
                }
            }
        }
    }

    download() {
        if (this.report.type == ReportType.TABLE) {
            let csv = [];
            let header = [];
            if (this.report.cube[CubeKey.xField]) {
                header.push(...(Array.isArray(this.report.cube[CubeKey.xField]) ? this.report.cube[CubeKey.xField] : [this.report.cube[CubeKey.xField]]));
            }
            if (this.report.cube[CubeKey.yField]) {
                header.push(...(Array.isArray(this.report.cube[CubeKey.yField]) ? this.report.cube[CubeKey.yField] : [this.report.cube[CubeKey.yField]]));
            }
            csv.push(header.map(it => '"' + it.replace(/"/g, '""') + '"').join(','));
            for (let row of this.chartData) {
                let values = [];
                for (let col of header) {
                    let val = row[col];
                    if (val === null || val === undefined) {
                        val = '';
                    } else if (typeof val === 'string') {
                        val = '"' + val.replace(/"/g, '""') + '"';
                    }
                    values.push(val);
                }
                csv.push(values.join(','));
            }
            let csvContent = csv.join('\n');
            let blob = new Blob(['\ufeff' + csvContent], {type: 'text/csv;charset=utf-8;'});
            let url = URL.createObjectURL(blob);
            let anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = this.report.title + '.csv';
            anchor.click();
            URL.revokeObjectURL(url);
        } else {
            if (this.chart) {
                let canvas = this.chartContainer.nativeElement.querySelector("canvas");
                let src = canvas.toDataURL("image/png");
                let anchor = document.createElement('a');
                if ('download' in anchor) {
                    anchor.style.visibility = 'hidden';
                    anchor.href = src;
                    anchor.download = this.report.title;
                    document.body.appendChild(anchor);
                    let evt = document.createEvent('MouseEvents');
                    evt.initEvent('click', true, true);
                    anchor.dispatchEvent(evt);
                    document.body.removeChild(anchor);
                } else {
                    window.open(src);
                }
            }
        }
    }

    refresh(): void {
        if (!this.visible) {
            return;
        }
        // required filter validation: if any required fields are unfilled, do not send the query
        if (this.filters) {
            for (const f of this.filters) {
                if (f.notNull && !f.hidden) {
                    const v = f.value;
                    const empty = v === null || v === undefined || v === ''
                        || (Array.isArray(v) && v.every(i => i === null || i === undefined));
                    if (empty) {
                        this.requiredUnfilled = true;
                        this.chartData = [];
                        this.querying = false;
                        return;
                    }
                }
            }
        }
        this.requiredUnfilled = false;

        if (this.report.type === ReportType.TEXT) {
            this.querying = false;
            return;
        }

        // Sub-model: ensure meta is loaded before querying
        const subModelDSL = this.getSubModelDSL();
        if (subModelDSL && !this.getCachedSubMeta(subModelDSL)) {
            this.loadAndCacheSubMeta(subModelDSL, () => this.refresh());
            return;
        }

        this.querying = true;
        // a table knows its columns before its rows: it draws where they will be while they are read
        if (this.report.type == ReportType.TABLE && !this.stColumns?.length) {
            this.buildStColumns();
        }
        let dimensions = [];
        let measures = [];

        if (this.report.type === ReportType.PIVOT_TABLE) {
            if (this.report.cube[CubeKey.rowsField]) {
                dimensions = [...this.report.cube[CubeKey.rowsField] as string[]];
            }
            if (this.report.cube[CubeKey.columnsField]) {
                if (this.report.cube[CubeKey.columnsField]) {
                    dimensions.push(...this.report.cube[CubeKey.columnsField] as string[]);
                }
            }
            if (this.report.cube[CubeKey.valuesField]) {
                measures = this.report.cube[CubeKey.valuesField] as string[];
            }
        } else if (this.report.type === ReportType.HEATMAP) {
            if (this.report.cube[CubeKey.xField]) dimensions = [this.report.cube[CubeKey.xField] as string];
            if (this.report.cube[CubeKey.yField]) dimensions.push(this.report.cube[CubeKey.yField] as string);
            if (this.report.cube[CubeKey.colorField]) measures = [this.report.cube[CubeKey.colorField] as string];
        } else {
            // For other chart types
            if (this.report.cube[CubeKey.xField]) {
                if (Array.isArray(this.report.cube[CubeKey.xField])) {
                    dimensions = this.report.cube[CubeKey.xField];
                } else {
                    dimensions = [this.report.cube[CubeKey.xField]];
                }
            }
            if (this.report.cube[CubeKey.yField]) {
                if (Array.isArray(this.report.cube[CubeKey.yField])) {
                    measures = this.report.cube[CubeKey.yField];
                } else {
                    measures = [this.report.cube[CubeKey.yField]];
                }
            }
            if (this.report.cube[CubeKey.seriesField]) {
                if (Array.isArray(this.report.cube[CubeKey.seriesField])) {
                    dimensions.push(...this.report.cube[CubeKey.seriesField]);
                } else {
                    dimensions.push(this.report.cube[CubeKey.seriesField]);
                }
            }
        }

        // a report of measures alone is one row: a dimension left behind by another chart type would split it
        if (isMeasureOnly(this.report.type)) {
            dimensions = [];
        }

        // TABLE can be configured with dimensions only; other component types require at least one measure before sending a request
        const noFields = measures.length === 0 && dimensions.length === 0;
        if (noFields || (measures.length === 0 && this.report.type !== ReportType.TABLE)) {
            this.chartData = [];
            this.querying = false;
            this.render();
            return;
        }

        const activeMeta = subModelDSL ? this.getCachedSubMeta(subModelDSL) : this.cubeMeta;
        const queryCube = subModelDSL ? subModelDSL.cube : this.dashboard.cuber;
        const queryExplore = subModelDSL ? subModelDSL.explore : this.dashboard.explore;
        const querySource = subModelDSL ? subModelDSL.source : this.dashboard.source;

        let parameters: Record<string, any> = {};
        let cf: CubeFilter[] = [];

        if (subModelDSL) {
            // sub-model: convert dashboard filter values to sub-model field filters via fieldMappings
            for (const mapping of subModelDSL.fieldMappings || []) {
                const filter = this.filters?.find(f => f.field === mapping.dashboardField);
                if (filter?.value != null && filter.value !== '') {
                    const isParam = activeMeta?.parameters?.some(p => p.code === mapping.subField);
                    if (isParam) {
                        parameters[mapping.subField] = filter.value;
                    } else {
                        cf.push({field: mapping.subField, operator: filter.operator, value: filter.value});
                    }
                }
            }
        } else {
            // main model: merge external filters and dimension filters from user clicks
            if (this.filters) {
                for (let f of this.filters) {
                    if (f.value === null && !f.hidden && (f.operator === CubeOperator.EQ || f.operator === CubeOperator.NEQ)) {
                        cf.push({field: f.field, operator: f.operator === CubeOperator.EQ ? CubeOperator.NULL : CubeOperator.NOT_NULL, value: null});
                    } else if (f.value != null && f.value != "") {
                        if (this.cubeMeta.parameters.filter(it => it.code === f.field).length > 0) {
                            parameters[f.field] = f.value;
                        } else {
                            cf.push({field: f.field, operator: f.operator, value: f.value});
                        }
                    }
                }
            }
            for (let [field, value] of this.activeFilters) {
                cf.push({field, operator: CubeOperator.EQ, value});
            }
        }

        let sorts = [];
        if (this.report.sorts) {
            for (let sort of this.report.sorts) {
                if (sort.field) {
                    sorts.push(sort)
                }
            }
        }

        // a ranking is ordered by its measure unless the report says otherwise, and asks for its top rows only
        const topOnly = this.report.type === ReportType.RANKING;
        if (topOnly && !sorts.length) {
            sorts.push({field: measures[0], direction: Direction.DESC});
        }

        let formats: Record<string, DimensionFormat> = {};
        for (let dim of activeMeta?.dimensions || []) {
            dimensions.forEach(field => {
                if (field == dim.code && dim.type == FieldType.DATE) {
                    formats[field] = DimensionFormat.DAY;
                }
            });
        }

        const reportFilterGroup = this.report.filterGroups?.length > 0
            ? this.report.filterGroups
            : undefined;

        const baseQuery = {
            cube: queryCube,
            explore: queryExplore,
            dimensions: dimensions,
            measures: measures,
            sorts: sorts,
            filters: cf,
            filterGroups: reportFilterGroup,
            parameter: parameters,
            dimensionFormat: formats,
            limit: topOnly ? Number(this.report.ui?.['top']) || RANKING_TOP : 5000
        };

        // Year-over-year / month-over-month: only applies to the main model when configured
        const compare = this.report.compare;
        const COMPARE_SUPPORTED = [
            ReportType.LINE, ReportType.AREA, ReportType.COLUMN, ReportType.BAR,
            ReportType.SCATTER, ReportType.RADAR, ReportType.WATERFALL, ReportType.ROSE, ReportType.RADIAL_BAR
        ];
        const previous = !subModelDSL && compare?.enabled && compare?.filterField
            ? this.compareQuery(baseQuery, compare.filterField, compare.type === 'YOY' ? -12 : -1) : null;
        if (previous && COMPARE_SUPPORTED.includes(this.report.type)) {
            const currentLabel = compare.currentLabel || 'Current period';
            const compareLabel = compare.compareLabel || (compare.type === 'YOY' ? 'Same period last year' : 'Same period last month');
            this._compareSeriesOverride = '_period';
            forkJoin([
                this.cubeApiService.query(baseQuery, querySource),
                this.cubeApiService.query(previous, querySource)
            ]).pipe(finalize(() => { this.querying = false; })).subscribe({
                next: ([curr, prev]) => {
                    this.chartData = [
                        ...curr.data.map(row => ({...row, _period: currentLabel})),
                        ...prev.data.map(row => ({...row, _period: compareLabel}))
                    ];
                    this.render();
                },
                error: () => {}
            });
            return;
        }
        this._compareSeriesOverride = null;

        // A figure's period-over-period / year-over-year: no seriesField needed, the comparison period's row is kept
        if (previous && isFigure(this.report.type)) {
            forkJoin([
                this.cubeApiService.query(baseQuery, querySource),
                this.cubeApiService.query(previous, querySource)
            ]).pipe(finalize(() => { this.querying = false; })).subscribe({
                next: ([curr, prev]) => {
                    this.chartData = curr.data;
                    this.compareRow = prev.data[0] ?? null;
                    this.render();
                },
                error: () => {}
            });
            return;
        }
        this.compareRow = null;

        this.cubeApiService.query(baseQuery, querySource).subscribe({
            next: (response) => {
                this.chartData = response.data;
                if (this.report.type == ReportType.TABLE) {
                    this.buildStColumns();
                    // enable virtual scrolling when data exceeds 200 rows
                    this.virtualScroll = this.chartData.length > 200;
                    // delay table height update to ensure the DOM has rendered
                    setTimeout(() => {
                        this.updateTableHeight();
                        this.startAutoScroll();
                    }, 100);
                }
                this.render();
            },
            complete: () => {
                this.querying = false;
            }
        })
    }

    render() {
        if (!this.visible) {
            return;
        }
        if (this.chart) {
            this.chart.destroy();
            this.chart = null;
        }
        if (this.s2) {
            this.s2.destroy();
            this.s2 = null;
        }
        if (HTML_TYPES.has(this.report.type)) {
            if (this.report.type == ReportType.KPI) this.rollKpi();
            if (this.report.type == ReportType.RANKING) this.rank();
            return;
        } else if (this.report.type == ReportType.PIVOT_TABLE) {
            const dataConfig = {
                fields: {
                    rows: this.report.cube[CubeKey.rowsField] as string[],
                    columns: this.report.cube[CubeKey.columnsField] as string[],
                    values: this.report.cube[CubeKey.valuesField] as string[],
                },
                meta: [
                    ...Object.entries(this.getFieldMeta(this.report.cube[CubeKey.rowsField])).map(([key, value]) => ({
                        field: key,
                        name: value.alias
                    })),
                    ...Object.entries(this.getFieldMeta(this.report.cube[CubeKey.columnsField])).map(([key, value]) => ({
                        field: key,
                        name: value.alias
                    })),
                    ...Object.entries(this.getFieldMeta(this.report.cube[CubeKey.valuesField])).map(([key, value]) => ({
                        field: key,
                        name: value.alias
                    })),
                ],
                data: this.chartData,
            };
            const ele = this.pivotContainer.nativeElement;
            this.s2 = new PivotSheet(ele, dataConfig, {
                width: this.pivotContainer.nativeElement.clientWidth,
                height: this.pivotContainer.nativeElement.clientHeight,
                transformCanvasConfig: () => ({supportsCSSTransform: true})
            });
            this.s2.setThemeCfg({name: this.effectiveTheme === DashboardTheme.DARK ? 'dark' : (this.report.ui['pivotTheme'] || 'gray')});
            this.s2.render();
        } else if (this.report.type == ReportType.MAP) {
            this.renderMap(this.chartData);
        } else {
            this.chart = this.renderChart(this.chartData)
        }
    }

    /** GeoJSON cache shared across all map reports, keyed by URL */
    private static geoJsonCache: { [url: string]: Promise<any> } = {};

    /** Guards async map rendering: only the latest render() call may attach a chart */
    private mapRenderSeq = 0;

    /**
     * Render a choropleth map: xField = region dimension, yField = measure.
     * The GeoJSON is fetched from report.ui['geoUrl'] (e.g. downloaded from the
     * Alibaba DataV atlas and self-hosted) and registered with ECharts by URL.
     */
    private renderMap(data: Record<string, any>[]): void {
        const url = this.report.ui['geoUrl'];
        if (!url) {
            return;
        }
        const seq = ++this.mapRenderSeq;
        // maps managed by the CubeMap registry are stored as site-relative attachment paths
        const fetchUrl = url.startsWith('/erupt-attachment/')
            ? RestPath.eruptAttachment + url.substring('/erupt-attachment'.length)
            : url;
        if (!CubePuzzleReport.geoJsonCache[url]) {
            CubePuzzleReport.geoJsonCache[url] = fetch(fetchUrl).then(res => {
                if (!res.ok) throw new Error(res.statusText);
                return res.json();
            }).catch(err => {
                delete CubePuzzleReport.geoJsonCache[url];
                throw err;
            });
        }
        CubePuzzleReport.geoJsonCache[url].then(geoJson => {
            if (seq !== this.mapRenderSeq || !this.chartContainer) {
                return;
            }
            echarts.registerMap(url, geoJson);
            const xF = this.report.cube[CubeKey.xField] as string;
            const yF = this.report.cube[CubeKey.yField] as string;
            const features: any[] = geoJson.features || [];
            const geoNames: string[] = features.map(f => f.properties?.name).filter(Boolean);
            // ui.matchBy decides how rows join regions: 'adcode' = exact administrative code,
            // 'name' (default) tolerates short names in data ("浙江") vs full GeoJSON names ("浙江省")
            const byAdcode = this.report.ui['matchBy'] === 'adcode';
            const adcodeNames: { [adcode: string]: string } = {};
            features.forEach(f => f.properties?.adcode != null && (adcodeNames[String(f.properties.adcode)] = f.properties.name));
            const seriesData = data.map(row => {
                const v = String(row[xF] ?? '');
                const name = byAdcode ? (adcodeNames[v] || v)
                    : geoNames.includes(v) ? v
                        : geoNames.find(n => n.startsWith(v) || v.startsWith(n)) || v;
                return {name, value: Number(row[yF] ?? 0), raw: row[xF]};
            });
            const values = seriesData.map(d => d.value).filter(v => !isNaN(v));
            const dark = this.effectiveTheme === DashboardTheme.DARK;
            const chart = echarts.init(this.chartContainer.nativeElement, dark ? 'dark' : null);
            chart.setOption({
                backgroundColor: 'transparent',
                tooltip: {
                    formatter: (p: any) => `${p.name}<br/>${this.getFieldTitle(yF)}: ${isNaN(p.value) ? '-' : p.value}`
                },
                visualMap: {
                    min: Math.min(0, ...values),
                    max: Math.max(1, ...values),
                    calculable: true,
                    left: 8,
                    bottom: 8,
                    inRange: {
                        color: this.report.ui['color']?.length > 1 ? this.report.ui['color'] : ['#e0ecff', '#1c63b6']
                    }
                },
                series: [{
                    type: 'map',
                    map: url,
                    roam: !!this.report.ui['roam'],
                    label: {show: !!this.report.ui['showLabel']},
                    emphasis: {label: {show: true}},
                    data: seriesData
                }]
            });
            chart.on('click', (p: any) => {
                const raw = p.data?.raw;
                if (raw !== undefined && raw !== null) {
                    this.filterLink.emit({field: xF, value: raw});
                }
            });
            // render()/ngOnDestroy call chart.destroy(); align the ECharts instance with that contract
            (chart as any).destroy = () => chart.dispose();
            this.chart = chart;
        }).catch(() => {
        });
    }

    /** The series colors the place it is drawn in has for every chart there (a workbench), null for the theme's own */
    private get placeColors(): string[] | null {
        const css = getComputedStyle(this.el.nativeElement);
        const colors = [1, 2, 3, 4, 5, 6].map(i => css.getPropertyValue('--insight-' + i).trim()).filter(it => it);
        // a heatmap runs from light to dark, it has no series to tell apart
        return colors.length && this.report.type !== ReportType.HEATMAP ? colors : null;
    }

    renderChart(data: Record<string, any>[]): any {
        let reportDSL = this.report;
        let chartContainer = this.chartContainer;
        const screen = screenOf(this.dashboard, this.dsl);
        const colors = screen ? paletteColors(screen.palette, screen.accent) : this.placeColors;
        const commonConfig: any = {
            data: data,
            ...this.report.cube,
            ...this.report.ui,
            autoFit: true,
            // a data screen scales its stage with a CSS transform; pointer positions must follow it
            supportCSSTransform: true,
            margin: 12,
            theme: screen ? screenTheme(screen.chartFontSize) : this.effectiveTheme,
            ...(colors ? {color: colors} : {}),
            meta: {
                ...this.getFieldMeta(this.report.cube[CubeKey.xField]),
                ...this.getFieldMeta(this.report.cube[CubeKey.yField]),
                ...this.getFieldMeta(this.report.cube[CubeKey.seriesField]),
                ...this.getFieldMeta(this.report.cube[CubeKey.colorField]),
            }
        };
        if (this._compareSeriesOverride) {
            commonConfig.seriesField = this._compareSeriesOverride;
        }
        if (WindowModel.theme.primaryColor) {
            // commonConfig.color = WindowModel.theme.primaryColor
        }
        if (reportDSL.ui["legendPosition"]) {
            commonConfig["legend"] = {
                layout: 'horizontal',
                position: reportDSL.ui["legendPosition"],
            };
        }
        if (reportDSL.ui["showLabel"]) {
            commonConfig["label"] = {
                position: reportDSL.type === ReportType.PIE ? 'outer' : 'middle',
            };
        }
        if (reportDSL.ui["showSlider"]) {
            commonConfig["slider"] = {};
        }
        if (reportDSL.ui["showScrollbar"]) {
            commonConfig["scrollbar"] = {};
        }
        if (reportDSL.ui["hideXAxis"] == true) {
            commonConfig["xAxis"] = false;
        }
        if (reportDSL.ui["hideYAxis"] == true) {
            commonConfig["yAxis"] = false;
        }
        if (reportDSL.ui["hideTooltip"] == true) {
            commonConfig["tooltip"] = false;
        }
        if (reportDSL.ui["color"] && reportDSL.ui["color"].length > 0) {
            commonConfig["color"] = reportDSL.ui["color"];
        } else if (colors && !commonConfig.seriesField && SINGLE_SERIES.includes(reportDSL.type)) {
            // one series takes one color, not a list: the first of the palette, so it follows the screen too
            commonConfig["color"] = commonConfig["color"][0];
        }
        let chart: any = null;
        switch (reportDSL.type) {
            case ReportType.LINE:
                chart = new Line(chartContainer.nativeElement, {
                    ...commonConfig,
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                    seriesField: commonConfig.seriesField,
                    stepType: reportDSL.ui["stepType"] ? 'hv' : undefined,
                });
                break;
            case ReportType.AREA:
                chart = new Area(chartContainer.nativeElement, {
                    ...commonConfig,
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                    seriesField: commonConfig.seriesField,
                });
                break;
            case ReportType.COLUMN:
                chart = new Column(chartContainer.nativeElement, {
                    ...commonConfig,
                    isGroup: !commonConfig['isStack'],
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                    seriesField: commonConfig.seriesField,
                });
                break;
            case ReportType.BAR:
                chart = new Bar(chartContainer.nativeElement, {
                    ...commonConfig,
                    isGroup: !commonConfig['isStack'],
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                    seriesField: commonConfig.seriesField,
                });
                break;
            case ReportType.PIE:
                chart = new Pie(chartContainer.nativeElement, {
                    ...commonConfig,
                    angleField: reportDSL.cube[CubeKey.yField] as string,
                    colorField: reportDSL.cube[CubeKey.xField] as string,
                    radius: reportDSL.ui["innerRadius"] ? 1 : 0.8,
                    innerRadius: reportDSL.ui["innerRadius"] || 0,
                    label: reportDSL.ui["showLabel"] ? {type: 'outer'} : false,
                    // the figure in the middle of a donut is html, which the G2 theme does not color
                    ...(this.effectiveTheme === DashboardTheme.DARK ? {
                        statistic: {
                            title: {style: {color: 'rgba(255,255,255,0.55)', fontSize: '14px'}},
                            content: {style: {color: 'rgba(255,255,255,0.9)'}}
                        }
                    } : {})
                });
                break;
            case ReportType.SCATTER:
                chart = new Scatter(chartContainer.nativeElement, {
                    ...commonConfig,
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                    colorField: commonConfig.seriesField,
                });
                break;
            case ReportType.BUBBLE:
                chart = new Scatter(chartContainer.nativeElement, {
                    ...commonConfig,
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                    sizeField: reportDSL.cube[CubeKey.sizeField] as string || reportDSL.cube[CubeKey.yField] as string,
                    size: [4, 30],
                    shape: 'circle',
                    pointStyle: {
                        fillOpacity: 0.8,
                        stroke: '#bbb',
                    },
                });
                break;
            case ReportType.RADAR:
                chart = new Radar(chartContainer.nativeElement, {
                    ...commonConfig,
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                    seriesField: commonConfig.seriesField,
                });
                break;
            case ReportType.FUNNEL:
                chart = new Funnel(chartContainer.nativeElement, {
                    ...commonConfig,
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                });
                break;
            case ReportType.GAUGE:
                chart = new Gauge(chartContainer.nativeElement, {
                    ...commonConfig,
                    percent: (data && data.length > 0) ? (data[0][reportDSL.cube[CubeKey.yField] as string] || data[0][CubeKey.yField] || 0) / 100 : 0,
                    range: {
                        color: 'l(0) 0:#B8E1FF 1:#3D76DD',
                    },
                    startAngle: Math.PI,
                    endAngle: 2 * Math.PI,
                    indicator: {
                        pointer: {
                            style: {
                                stroke: '#D0D0D0',
                            },
                        },
                        pin: {
                            style: {
                                stroke: '#D0D0D0',
                            },
                        },
                    },
                    axis: {
                        label: {
                            formatter(v) {
                                return Number(v) * 100;
                            },
                        },
                        subTickLine: {
                            count: 3,
                        },
                    },
                    statistic: {
                        content: {
                            formatter: ({percent}) => `Rate: ${(percent * 100).toFixed(0)}%`,
                            style: {
                                color: this.effectiveTheme === DashboardTheme.DARK ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.65)',
                                fontSize: '24px',
                            },
                        },
                    },
                });
                break;
            case ReportType.WATERFALL:
                chart = new Waterfall(chartContainer.nativeElement, {
                    ...commonConfig,
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                });
                break;
            case ReportType.WORD_CLOUD:
                chart = new WordCloud(chartContainer.nativeElement, {
                    ...commonConfig,
                    wordField: reportDSL.cube[CubeKey.xField] as string,
                    weightField: reportDSL.cube[CubeKey.yField] as string,
                    colorField: reportDSL.cube[CubeKey.xField] as string,
                    wordStyle: {
                        fontFamily: 'Verdana',
                        fontSize: [24, 80],
                    },
                });
                break;
            case ReportType.ROSE:
                chart = new Rose(chartContainer.nativeElement, {
                    ...commonConfig,
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                    seriesField: commonConfig.seriesField,
                    radius: 0.9,
                });
                break;
            case ReportType.RADIAL_BAR:
                chart = new RadialBar(chartContainer.nativeElement, {
                    ...commonConfig,
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                    maxAngle: 270,
                });
                break;
            case ReportType.TREEMAP: {
                const xF = reportDSL.cube[CubeKey.xField] as string;
                const yF = reportDSL.cube[CubeKey.yField] as string;
                chart = new Treemap(chartContainer.nativeElement, {
                    ...commonConfig,
                    data: {
                        name: 'root',
                        children: data.map(row => ({
                            name: String(row[xF] ?? ''),
                            value: Number(row[yF] ?? 0),
                        }))
                    },
                    colorField: 'name',
                    label: {fields: ['name']},
                });
                break;
            }
            case ReportType.HEATMAP:
                chart = new Heatmap(chartContainer.nativeElement, {
                    ...commonConfig,
                    xField: reportDSL.cube[CubeKey.xField] as string,
                    yField: reportDSL.cube[CubeKey.yField] as string,
                    colorField: reportDSL.cube[CubeKey.colorField] as string,
                });
                break;
            case ReportType.SANKEY:
                chart = new Sankey(chartContainer.nativeElement, {
                    ...commonConfig,
                    sourceField: reportDSL.cube[CubeKey.sourceField] as string || 'source',
                    targetField: reportDSL.cube[CubeKey.targetField] as string || 'target',
                    weightField: reportDSL.cube[CubeKey.weightField] as string || 'value',
                    nodeDraggable: true,
                    nodeWidthRatio: 0.008,
                    nodePaddingRatio: 0.03,
                    // as the chart does it itself, but its grey is lost on a dark ground
                    label: {
                        callback: ([, right]: number[]) => ({
                            style: {fill: this.effectiveTheme === DashboardTheme.DARK ? '#d9d9d9' : '#545454', textAlign: right === 1 ? 'end' : 'start'},
                            offsetX: right === 1 ? -8 : 8
                        })
                    }
                } as SankeyOptions);
                break;
            case ReportType.CHORD:
                chart = new Chord(chartContainer.nativeElement, {
                    ...commonConfig,
                    sourceField: reportDSL.cube[CubeKey.sourceField] as string || 'source',
                    targetField: reportDSL.cube[CubeKey.targetField] as string || 'target',
                    weightField: reportDSL.cube[CubeKey.weightField] as string || 'value',
                });
                break;
            case ReportType.TINY_LINE:
                chart = new TinyLine(chartContainer.nativeElement, {
                    ...commonConfig,
                    data: data.map(item => item[reportDSL.cube[CubeKey.yField] as string]),
                });
                break;
            case ReportType.TINY_AREA:
                chart = new TinyArea(chartContainer.nativeElement, {
                    ...commonConfig,
                    data: data.map(item => item[reportDSL.cube[CubeKey.yField] as string]),
                });
                break;
            case ReportType.TINY_COLUMN:
                chart = new TinyColumn(chartContainer.nativeElement, {
                    ...commonConfig,
                    data: data.map(item => item[reportDSL.cube[CubeKey.yField] as string]),
                });
                break;
            case ReportType.PROGRESS:
                chart = new Progress(chartContainer.nativeElement, {
                    ...commonConfig,
                    percent: (data && data.length > 0) ? (data[0][reportDSL.cube[CubeKey.yField] as string] || data[0][CubeKey.yField] || 0) / 100 : 0,
                    color: reportDSL.ui["color"] || (screen ? [screen.accent, '#1b2d3b'] : ['#5B8FF9', '#E8EDF3']),
                });
                break;
            case ReportType.LIQUID: {
                const tint = reportDSL.ui["color"];
                chart = new Liquid(chartContainer.nativeElement, {
                    ...commonConfig,
                    percent: (data && data.length > 0) ? (data[0][reportDSL.cube[CubeKey.yField] as string] || 0) / 100 : 0,
                    color: (Array.isArray(tint) ? tint[0] : tint) || screen?.accent || '#5B8FF9',
                    outline: {border: 2, distance: 4},
                    wave: {length: 128},
                    statistic: {
                        content: {
                            style: {
                                color: this.effectiveTheme === DashboardTheme.DARK ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.65)',
                                fontSize: '24px',
                            },
                        },
                    },
                });
                break;
            }
            case ReportType.RING_PROGRESS:
                chart = new RingProgress(chartContainer.nativeElement, {
                    ...commonConfig,
                    percent: (data && data.length > 0) ? (data[0][reportDSL.cube[CubeKey.yField] as string] || data[0][CubeKey.yField] || 0) / 100 : 0,
                    color: reportDSL.ui["color"] || (screen ? [screen.accent, '#1b2d3b'] : ['#5B8FF9', '#E8EDF3']),
                    innerRadius: reportDSL.ui["innerRadius"] || 0.8,
                    radius: 0.98,
                });
                break;
        }
        chart.render();
        this.bindFilterLinkIfNeeded(chart);
        return chart;
    }

    /**
     * Bind click linkage for G2 Plot charts that have a dimension (e.g. xField):
     * triggers filter linkage when a chart element or its corresponding X-axis data is clicked
     */
    private bindFilterLinkIfNeeded(chart: any): void {
        if (!chart?.chart) {
            return;
        }
        const linkageField = this.getLinkageDimensionField();
        if (!linkageField) {
            return;
        }
        const g2Chart = chart.chart;
        const handler = (ev: any) => {
            const data = ev.data?.data ?? ev.data;
            if (!data || typeof data !== 'object') {
                return;
            }
            const value = data[linkageField];
            if (value !== undefined && value !== null) {
                this.filterLink.emit({field: linkageField, value});
            }
        };
        g2Chart.on('element:click', handler);
        // also trigger linkage when an X-axis label is clicked (axis labels are components in G2)
        g2Chart.on('component:click', (ev: any) => {
            const target = ev.target?.get?.('type') ?? ev.target?.cfg?.name;
            if (target === 'axis-label' || (ev.target?.cfg?.component?.options?.type === 'axis')) {
                const value = ev.target?.get?.('datum') ?? ev.target?.cfg?.datum ?? ev.data?.value;
                if (value !== undefined && value !== null) {
                    this.filterLink.emit({field: linkageField, value});
                }
            }
        });
    }

    /** The dimension field used for linkage filtering in the current report (X axis or category axis); returns null if none */
    private getLinkageDimensionField(): string | null {
        if (!this.report?.cube) {
            return null;
        }
        const cube = this.report.cube;
        if (this.report.type === ReportType.PIE) {
            const f = cube[CubeKey.xField];
            return Array.isArray(f) ? f[0] : (f ?? null);
        }
        const x = cube[CubeKey.xField];
        if (x) {
            return Array.isArray(x) ? x[0] : x;
        }
        return null;
    }

    /**
     * Build ST component column configuration
     */
    buildStColumns(): void {
        this.stColumns = [];
        const xFields = this.report.cube[CubeKey.xField] || [];
        const yFields = this.report.cube[CubeKey.yField] || [];

        const xFieldsArray = Array.isArray(xFields) ? xFields : [xFields];
        const yFieldsArray = Array.isArray(yFields) ? yFields : [yFields];

        // add dimension columns (X-axis fields) - supports click filtering
        xFieldsArray.forEach(field => {
            if (field) {
                this.stColumns.push({
                    title: this.getFieldTitle(field),
                    index: [field],
                    width: 150,
                    type: 'link',
                    className: 'dimension-column',
                    click: (record: any) => {
                        this.toggleDimensionFilter(field, record[field]);
                    },
                    sort: {
                        compare: (a: any, b: any) => {
                            const valA = a[field];
                            const valB = b[field];
                            if (valA === null || valA === undefined) return -1;
                            if (valB === null || valB === undefined) return 1;
                            if (typeof valA === 'number' && typeof valB === 'number') {
                                return valA - valB;
                            }
                            if (typeof valA === 'string' && typeof valB === 'string') {
                                return valA.localeCompare(valB);
                            }
                            return 0;
                        }
                    },
                    filter: {
                        type: 'keyword',
                        fn: (filter: any, record: any) => {
                            if (filter.value) {
                                const val = record[field];
                                if (val !== null && val !== undefined) {
                                    return val.toString().indexOf(filter.value) !== -1;
                                }
                                return false;
                            }
                            return true;
                        }
                    }
                });
            }
        });

        // add measure columns (Y-axis fields) - supports drill-down
        yFieldsArray.forEach(field => {
            if (field) {
                const column: STColumn = {
                    title: this.getFieldTitle(field),
                    index: [field],
                    width: 150,
                    sort: {
                        compare: (a: any, b: any) => {
                            const valA = a[field];
                            const valB = b[field];
                            if (valA === null || valA === undefined) return -1;
                            if (valB === null || valB === undefined) return 1;
                            if (typeof valA === 'number' && typeof valB === 'number') {
                                return valA - valB;
                            }
                            return 0;
                        }
                    },
                    format: (item: any) => {
                        const val = item[field];
                        return val;
                    },
                };
                if (this.enableDrill && xFieldsArray.length > 0) {
                    column.type = "link";
                    column.click = (record: any) => {
                        this.openDrillDrawer(field, record);
                    };
                    column.className = 'drillable-column';
                }
                this.stColumns.push(column);
            }
        });
    }

    /**
     * Toggle dimension filter
     */
    toggleDimensionFilter(field: string, value: any): void {
        if (this.activeFilters.has(field) && this.activeFilters.get(field) === value) {
            // if the value is already filtered, remove the filter
            this.activeFilters.delete(field);
        } else {
            // otherwise add the filter
            this.activeFilters.set(field, value);
        }

        // re-request data from backend
        this.refresh();
    }

    /**
     * Clear all filters
     */
    clearAllFilters(): void {
        this.activeFilters.clear();
        // re-request data from backend
        this.refresh();
    }

    /**
     * Clear a single filter
     */
    clearFilter(field: string): void {
        this.activeFilters.delete(field);
        // re-request data from backend
        this.refresh();
    }

    /**
     * Get active filters as an array (for display)
     */
    getActiveFiltersArray(): Array<{ field: string, value: any }> {
        return Array.from(this.activeFilters.entries()).map(([field, value]) => ({
            field,
            value
        }));
    }

    /**
     * Open drill-down drawer
     */
    openDrillDrawer(measure: string, record: any): void {
        const subModelDSL = this.getSubModelDSL();
        const activeMeta = subModelDSL ? this.getCachedSubMeta(subModelDSL) : this.cubeMeta;
        const drillFilters: CubeFilter[] = [];

        // carry all dimension values from the current row as filter conditions (field codes already belong to the active model)
        const xFields = this.report.cube[CubeKey.xField] || [];
        const xFieldsArray = Array.isArray(xFields) ? xFields : [xFields];
        for (const f of xFieldsArray) {
            if (f && record[f] !== undefined && record[f] !== null) {
                drillFilters.push({field: f, operator: CubeOperator.EQ, value: record[f]});
            }
        }

        if (subModelDSL) {
            // sub-model: convert dashboard filter values to sub-model fields via fieldMappings
            for (const mapping of subModelDSL.fieldMappings || []) {
                const filter = this.filters?.find(f => f.field === mapping.dashboardField);
                if (filter?.value != null && filter.value !== '') {
                    const isParam = activeMeta?.parameters?.some(p => p.code === mapping.subField);
                    if (!isParam) {
                        drillFilters.push({field: mapping.subField, operator: filter.operator, value: filter.value});
                    }
                }
            }
        } else {
            // main model: external filters and active dimension filters
            if (this.filters) {
                for (const f of this.filters) {
                    if (f.value != null && this.cubeMeta.parameters.filter(it => it.code === f.field).length === 0) {
                        drillFilters.push({field: f.field, operator: f.operator, value: f.value});
                    }
                }
            }
            for (const [f, v] of this.activeFilters) {
                drillFilters.push({field: f, operator: CubeOperator.EQ, value: v});
            }
        }

        openResizableDrawer(this.drawerService, {
            nzTitle: 'Drill-down Analysis - ' + (activeMeta?.fieldTitleMap?.get(measure) || measure) + ': ' + record[measure],
            nzContent: CubeDrillDetailComponent,
            nzContentParams: {
                measure: measure,
                dashboard: this.dashboard,
                cubeMeta: activeMeta || this.cubeMeta,
                filters: drillFilters,
                cube: subModelDSL?.cube,
                explore: subModelDSL?.explore,
                source: subModelDSL?.source,
            },
            nzWidth: '75%',
            nzClosable: true,
            nzMaskClosable: true,
            nzKeyboard: true,
            nzBodyStyle: {
                padding: 0,
                height: '100%'
            }
        }, "cube-drill");
    }

    ngOnDestroy(): void {
        this.mapRenderSeq++;
        cancelAnimationFrame(this.kpiFrame);
        cancelAnimationFrame(this.scrollFrame);
        if (this.observer) {
            this.observer.disconnect();
        }
        if (this.resizeObserver) {
            this.resizeObserver.disconnect();
        }
        if (this.chart) {
            this.chart.destroy();
            this.chart = null;
        }
        if (this.s2) {
            this.s2.destroy();
            this.s2 = null;
        }
    }

    /** Whether the report writes figures (a KPI, a flip counter, a KPI group) */
    get figure(): boolean {
        return isFigure(this.report.type);
    }

    /** Whether the report is drawn on the chart canvas rather than written by the template or the pivot sheet */
    get canvas(): boolean {
        return !HTML_TYPES.has(this.report.type) && this.report.type !== ReportType.PIVOT_TABLE;
    }

    /** The measures a figure report shows: one, or each of a KPI group's */
    get figureFields(): string[] {
        return [].concat(this.report.cube[CubeKey.yField] || []);
    }

    /** A value written by the report's number format when it has one */
    format(value: any): string {
        return formatNumber(value, this.report.ui?.['format']);
    }

    /** The figure of a measure; a KPI mid-roll shows the rolling frame */
    figureText(field: string): string {
        return this.format(this.kpiRoll ?? this.chartData[0][field]);
    }

    get kpiText(): string {
        return this.figureText(this.report.cube[CubeKey.yField] + '');
    }

    /**
     * The characters of a flip counter, last first (the stylesheet lays them out right to left), so a figure
     * that grows a digit keeps the cells it had. A digit gets a cell that rolls, anything else is written as it is
     */
    flipChars(field: string): string[] {
        return Array.from(this.format(this.chartData[0][field])).reverse();
    }

    isDigit(char: string): boolean {
        return char >= '0' && char <= '9';
    }

    /** Lays the rows of a ranking out: each bar is the measure's share of the largest one */
    private rank(): void {
        const xField = this.report.cube[CubeKey.xField] + '', yField = this.report.cube[CubeKey.yField] + '';
        const max = Math.max(0, ...this.chartData.map(row => Math.abs(Number(row[yField]) || 0)));
        this.ranking = this.chartData.map(row => ({
            name: row[xField],
            value: row[yField],
            percent: max ? Math.abs(Number(row[yField]) || 0) / max * 100 : 0,
        }));
        this.startAutoScroll();
    }

    /** The color of a ranking's bars and top places; unset, the stylesheet takes the screen's accent */
    get rankColor(): string | null {
        const color = this.report.ui?.['color'];
        return (Array.isArray(color) ? color[0] : color) || null;
    }

    /** A ranking row filters the dashboard by its value, as a chart element does */
    linkRank(value: any): void {
        if (value !== undefined && value !== null) {
            this.filterLink.emit({field: this.report.cube[CubeKey.xField] + '', value});
        }
    }

    /**
     * On a data screen, rolls the KPI from the figure it showed (from zero the first time) to the new one.
     * Elsewhere, and when the viewer asks for reduced motion, it just shows.
     */
    private rollKpi(): void {
        cancelAnimationFrame(this.kpiFrame);
        this.kpiRoll = null;
        const raw = this.chartData?.[0]?.[this.report.cube[CubeKey.yField] + ''];
        const to = Number(raw);
        if (!this.isScreen || raw === null || raw === undefined || raw === '' || !isFinite(to)) {
            this.kpiLast = null;
            return;
        }
        const from = this.kpiLast ?? 0;
        this.kpiLast = to;
        if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        this.kpiRoll = from;
        const start = performance.now();
        this.zone.runOutsideAngular(() => {
            const step = (now: number) => {
                const progress = (now - start) / KPI_ROLL_MS;
                this.kpiRoll = progress >= 1 ? null : rollFrame(from, to, progress);
                this.writeKpiText();
                if (progress < 1) this.kpiFrame = requestAnimationFrame(step);
            };
            this.kpiFrame = requestAnimationFrame(step);
        });
    }

    // Writes the text node the template renders {{ kpiText }} into: Angular keeps writing the same node later
    private writeKpiText(): void {
        const el = this.kpiValue?.nativeElement;
        const node = el && Array.from(el.childNodes).find(it => it.nodeType === Node.TEXT_NODE);
        if (node) node.nodeValue = ' ' + this.kpiText + ' ';
    }

    /**
     * Scrolls the rows of a table or a ranking that has report.ui.autoScroll on, at a steady TABLE_SCROLL_SPEED.
     * It rests a moment at the bottom, jumps back to the top and rests again; it waits while the mouse is over
     * the table, and a scroll by hand moves where it carries on from.
     */
    private startAutoScroll(): void {
        cancelAnimationFrame(this.scrollFrame);
        if ((this.report.type !== ReportType.TABLE && this.report.type !== ReportType.RANKING) || !this.report.ui?.['autoScroll']
            || matchMedia('(prefers-reduced-motion: reduce)').matches) {
            return;
        }
        let last = 0;
        let pos = -1;
        let restUntil = performance.now() + TABLE_SCROLL_REST_MS;
        let atBottom = false;
        this.zone.runOutsideAngular(() => {
            const step = (now: number) => {
                this.scrollFrame = requestAnimationFrame(step);
                const elapsed = last ? Math.min(now - last, 100) : 0;
                last = now;
                const body = this.tableScrollBody();
                if (!body || this.tableHovered || now < restUntil) return;
                const max = body.scrollHeight - body.clientHeight;
                if (max <= 1) return;
                if (atBottom) {
                    atBottom = false;
                    pos = body.scrollTop = 0;
                    restUntil = now + TABLE_SCROLL_REST_MS;
                    return;
                }
                // the browser rounds scrollTop, so the position is kept here; a larger gap is a scroll by hand
                if (pos < 0 || Math.abs(body.scrollTop - pos) > 2) pos = body.scrollTop;
                pos = Math.min(max, pos + TABLE_SCROLL_SPEED * elapsed / 1000);
                body.scrollTop = pos;
                if (pos >= max) {
                    atBottom = true;
                    restUntil = now + TABLE_SCROLL_REST_MS;
                }
            };
            this.scrollFrame = requestAnimationFrame(step);
        });
    }

    // The element that scrolls the rows: a ranking's list; of a table the virtual viewport over 200 rows, the
    // table body below that
    private tableScrollBody(): HTMLElement | null {
        if (this.report.type === ReportType.RANKING) return this.rankingList?.nativeElement || null;
        const container: HTMLElement = this.tableContainer?.nativeElement;
        return container?.querySelector('cdk-virtual-scroll-viewport') || container?.querySelector('.ant-table-body');
    }

    /** How far a measure stands from the comparison period, in percent; null when there is nothing to compare with */
    trend(field: string): number | null {
        if (!this.compareRow || !this.chartData?.length) return null;
        const prev = Number(this.compareRow[field] ?? 0), curr = Number(this.chartData[0][field] ?? 0);
        return prev ? (curr - prev) / Math.abs(prev) * 100 : 0;
    }

    /**
     * The query of the comparison period: the same one with the date range of a filter moved by months. The
     * range is a filter, or a parameter when the field is one; null when it is not set, so nothing is compared
     */
    private compareQuery(query: any, field: string, months: number): any | null {
        const moved = (range: any) => Array.isArray(range) && range[0] && range[1]
            ? range.map(it => this.shiftDateByMonths(it, months)) : null;
        const filter = query.filters.find((f: CubeFilter) => f.field === field && f.operator === CubeOperator.BETWEEN);
        const range = moved(filter ? filter.value : query.parameter[field]);
        if (!range) return null;
        return filter
            ? {...query, filters: query.filters.map((f: CubeFilter) => f === filter ? {...f, value: range} : f)}
            : {...query, parameter: {...query.parameter, [field]: range}};
    }

    // A date of a filter moved by months and written as it came: the filter's own local text (no zone), which the
    // backend binds as it is, or a Date when it was picked by hand. A Date for a text would be sent in UTC
    private shiftDateByMonths(date: any, months: number): Date | string {
        const moved = addMonths(toDate(date), months);
        return typeof date === 'string' ? localDateTime(moved) : moved;
    }

    protected readonly DashboardTheme = DashboardTheme;

    protected readonly ReportType = ReportType;

    protected readonly CubeKey = CubeKey;

}
