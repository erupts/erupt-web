import {AfterViewInit, Component, ElementRef, inject, Input, OnChanges, OnDestroy} from "@angular/core";
import * as echarts from "echarts/core";
import {LineChart} from "echarts/charts";
import {GridComponent, TooltipComponent} from "echarts/components";
import {LabelLayout} from "echarts/features";
import {CanvasRenderer} from "echarts/renderers";
import {InsightLooks} from "./insight-looks";

echarts.use([LineChart, GridComponent, TooltipComponent, LabelLayout, CanvasRenderer]);

// all: of everyone, which the others are compared with; it is always drawn. A value there is none of is null
export interface InsightLine {
    id: string;
    name: string;
    values: (number | null)[];
    all?: boolean;
}

// a chart as wide as this has room for the names at the ends of its lines
const WIDE = 560;

const NAME = 88;

const LINE = 14;

/**
 * Lines through the same points, told apart by their colors and, where there is room, by the names at their ends.
 */
@Component({
    selector: "insight-lines",
    standalone: false,
    template: "",
    styles: [`
      :host { display: block; height: 320px; color: var(--erupt-text-secondary, rgba(0, 0, 0, .65)); --line-ink: var(--erupt-text, #000000d9); --line-card: var(--erupt-bg-container, #fff); }
      :host-context(insight-tile) { flex: 1 0 140px; height: auto; min-height: 140px; overflow: hidden; }
    `],
    host: {role: "img"}
})
export class InsightLines implements OnChanges, AfterViewInit, OnDestroy {

    @Input() points: string[];

    @Input() lines: InsightLine[];

    // the first point that is not over: from there on the lines are dashed; -1 when all are
    @Input() open = -1;

    // told with the numbers of a point that is not over
    @Input() note: string;

    @Input() format: (value: number) => string;

    // the axis begins where the lines do, not at zero
    @Input() close = false;

    private looks = inject(InsightLooks);

    private host: ElementRef<HTMLElement> = inject(ElementRef);

    private chart: echarts.ECharts;

    // the panel also changes with a scrollbar or the menu, not only with the window
    private readonly sized = new ResizeObserver(() => {
        this.chart?.resize();
        this.draw();
    });

    private readonly watched = this.looks.changes.subscribe(() => this.draw());

    ngOnChanges() {
        this.draw();
    }

    ngAfterViewInit() {
        this.chart = echarts.init(this.host.nativeElement);
        this.sized.observe(this.host.nativeElement);
    }

    ngOnDestroy() {
        this.watched.unsubscribe();
        this.sized.disconnect();
        this.chart?.dispose();
    }

    private draw() {
        if (!this.chart) return;
        const css = getComputedStyle(this.host.nativeElement), color = (name: string) => css.getPropertyValue(name).trim();
        const text = css.color, ink = color("--line-ink"), only = this.lines.length === 1, {focus} = this.looks, {points, open} = this;
        const drawn = this.lines.filter(it => only || it.all || this.looks.on(it.id)).map(it => ({...it, color: color(only ? "--insight-mark" : it.all ? "--line-ink" : this.looks.color(it.id))}));
        // where the names go, once it is known where the lines end
        const ends = new Map<string, number>();
        const named = !only && this.host.nativeElement.clientWidth > WIDE;
        const option = {
            animation: false,
            textStyle: {fontFamily: css.fontFamily},
            grid: {left: 12, right: named ? NAME + 24 : 24, top: 20, bottom: 10, containLabel: true},
            tooltip: {trigger: "axis", confine: true, backgroundColor: color("--line-card"), borderColor: text, textStyle: {color: ink}, formatter: ([{dataIndex}]: { dataIndex: number }[]) => this.tell(dataIndex, drawn)},
            xAxis: {type: "category", boundaryGap: points.length === 1, data: points, axisLabel: {color: text, hideOverlap: true, alignMaxLabel: named ? "right" : null}, axisTick: {show: false}, axisLine: {lineStyle: {color: text, opacity: .3}}},
            yAxis: {type: "value", scale: this.close, axisLabel: {color: text, formatter: this.format}, splitLine: {lineStyle: {color: text, opacity: .12}}},
            series: drawn.flatMap(it => {
                const on = focus === it.id, back = focus && !on && !it.all, {values} = it;
                // a line through one point is none
                const lone = (at: number) => values[at - 1] == null && values[at + 1] == null;
                const line = (type: "solid" | "dashed", last: boolean, data: number[]) => ({
                    type: "line", z: on ? 4 : it.all ? 3 : 2, symbol: "circle", showSymbol: true, symbolSize: (_: unknown, {dataIndex}: { dataIndex: number }) => lone(dataIndex) ? 6 : 0,
                    lineStyle: {type, width: on || it.all ? 3 : 2, opacity: back ? .25 : 1}, itemStyle: {color: it.color, opacity: back ? .25 : 1}, emphasis: {disabled: true}, data,
                    endLabel: {show: named && last, formatter: () => it.name, color: back ? text : ink, fontWeight: on ? 600 : 400, width: NAME, overflow: "truncate", distance: 8},
                    labelLayout: () => ({y: ends.get(it.id)})
                });
                return open < 0 ? [line("solid", true, values)] : [line("solid", false, values.map((value, at) => at < open ? value : null)), line("dashed", true, values.map((value, at) => at >= open - 1 ? value : null))];
            })
        };
        this.chart.setOption(option, {notMerge: true});
        if (!named) return;
        this.spread(drawn).forEach(({id, y}) => ends.set(id, y));
        this.chart.setOption(option, {notMerge: true});
    }

    // the names from the top down, each below the one before; those with no room left at the bottom move the others up
    private spread(drawn: InsightLine[]): { id: string, y: number }[] {
        const names = drawn.map(it => ({id: it.id, end: it.values.filter(value => value != null).at(-1)})).filter(it => it.end != null)
            .map(({id, end}) => ({id, y: this.chart.convertToPixel({yAxisIndex: 0}, end) as unknown as number})).sort((a, b) => a.y - b.y);
        names.forEach((it, i) => it.y = Math.max(it.y, (names[i - 1]?.y ?? 0) + LINE));
        names.reduceRight((below, it) => it.y = Math.min(it.y, below - LINE), this.chart.getHeight());
        return names;
    }

    private tell(at: number, drawn: (InsightLine & { color: string })[]): string {
        const {encodeHTML} = echarts.format;
        return [`<b>${encodeHTML(this.points[at])}</b>`, ...drawn.map(({name, values, color}) => ({name, color, value: values[at]})).sort((a, b) => (b.value ?? -1) - (a.value ?? -1))
            .map(({name, color, value}) => `<i style="display:inline-block;width:12px;height:3px;margin-right:8px;vertical-align:middle;background:${encodeHTML(color)}"></i>${encodeHTML(name)}&emsp;<b>${value == null ? "–" : encodeHTML(this.format(value))}</b>`),
            ...this.note && this.open >= 0 && at >= this.open ? [encodeHTML(this.note)] : []].join("<br>");
    }

}
