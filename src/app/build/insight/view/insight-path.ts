import {AfterViewInit, ChangeDetectorRef, Component, ElementRef, OnDestroy, ViewChild} from "@angular/core";
import {I18NService} from "@core";
import {InsightPath as Path, PathLink, PathNode} from "../model/insight.model";
import {InsightAnswer} from "./insight-answer";

// in pixels: a column at least, a node's width, between two nodes, above the first, the nodes of a column together, and below the last
const COLUMN = 150, NODE = 10, GAP = 20, TOP = 40, HEIGHT = 440, BOTTOM = 14;

// the room a column's names take to the right of its nodes
const NAME = 132;

interface Node extends PathNode {
    id: string;
    name: string;
    x: number;
    y: number;
    height: number;
}

interface Flow extends PathLink {
    source: Node;
    target: Node;
    d: string;
    width: number;
}

/**
 * How people went on from behavior to behavior, a column for each step. Drawn here rather than by a chart library:
 * each behavior can be reached and picked by keyboard.
 */
@Component({
    selector: "insight-path",
    standalone: false,
    templateUrl: "./insight-path.html",
    styleUrls: ["./insight-answer.less", "./insight-path.less"]
})
export class InsightPath extends InsightAnswer<Path> implements AfterViewInit, OnDestroy {

    @ViewChild("flow") flow: ElementRef<HTMLElement>;

    width: number;

    height: number;

    columns: { x: number, head: string, share: number }[];

    nodes: Node[];

    flows: Flow[];

    visits: number;

    // the behavior picked, and what lies on a way through it
    picked: Node;

    on = new Set<Node | Flow>();

    // the panel also changes with the menu or its tile, not only with the window
    private readonly sized = new ResizeObserver(() => {
        this.draw();
        this.changes.detectChanges();
    });

    constructor(i18n: I18NService, private host: ElementRef<HTMLElement>, private changes: ChangeDetectorRef) {
        super(i18n);
    }

    ngAfterViewInit() {
        this.sized.observe(this.flow.nativeElement);
    }

    ngOnDestroy() {
        this.sized.disconnect();
    }

    private draw() {
        const flow = this.flow.nativeElement, {paddingLeft, paddingRight} = getComputedStyle(flow);
        // a tile gives the picture its height, on the page the picture has its own
        const room = this.host.nativeElement.closest("insight-tile") ? flow.clientHeight - TOP - BOTTOM : HEIGHT;
        const levels = this.asked.depth + 1, {backward} = this.asked;
        this.width = Math.max(levels * COLUMN, flow.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight));
        const between = (this.width - NAME) / (levels - 1), x = (level: number) => (backward ? levels - 1 - level : level) * between;
        const columns = Array.from({length: levels}, (_, level) => this.answer.nodes.filter(it => it.level === level)).filter(it => it.length);
        const sum = (nodes: PathNode[]) => nodes.reduce((total, it) => total + it.times, 0);
        this.visits = sum(columns[0]);
        const scale = Math.min(...columns.map(it => (room - GAP * (it.length - 1)) / sum(it)));
        this.columns = columns.map((it, level) => ({x: x(level), head: this.head(level), share: sum(it) / this.visits}));
        this.nodes = columns.flatMap((column, level) => {
            let y = TOP;
            return column.map(it => {
                const node = {...it, id: this.id(level, it.rank), name: it.event == null ? this.say("other") : this.event(it.event), x: x(level), y, height: Math.max(2, it.times * scale)};
                y += node.height + GAP;
                return node;
            });
        });
        this.height = Math.max(...this.nodes.map(it => it.y + it.height)) + BOTTOM;
        // where the next flow leaves or meets each node
        const byId = new Map(this.nodes.map(it => [it.id, it])), out = new Map<Node, number>(), into = new Map<Node, number>();
        const take = (taken: Map<Node, number>, node: Node, width: number) => {
            const y = taken.get(node) ?? node.y;
            taken.set(node, y + width);
            return y + width / 2;
        };
        this.flows = this.answer.links.filter(it => it.to).map(it => ({...it, source: byId.get(this.id(it.level, it.from)), target: byId.get(this.id(it.level + 1, it.to)), width: it.times * scale, d: ""}));
        this.flows.sort((a, b) => a.target.y - b.target.y || a.source.y - b.source.y).forEach(it => {
            const from = [it.source.x, take(out, it.source, it.width)], to = [it.target.x, take(into, it.target, it.width)];
            const [[x1, y1], [x2, y2]] = backward ? [to, from] : [from, to], middle = (x1 + NODE + x2) / 2;
            it.d = `M${x1 + NODE} ${y1}C${middle} ${y1} ${middle} ${y2} ${x2} ${y2}`;
        });
        this.pick(this.nodes.find(it => it.id === this.picked?.id));
    }

    private id(level: number, rank: number): string {
        return level + ":" + rank;
    }

    private head(level: number): string {
        if (this.asked.backward) return level ? this.say("step_before", {n: level}) : this.say("path_end");
        return !level && this.asked.steps.length ? this.say("path_start") : this.say("step_n", {n: level + 1});
    }

    pick(node: Node) {
        this.picked = node;
        this.on.clear();
        if (!node) return;
        const follow = (at: Node, near: "source" | "target", far: "source" | "target") => {
            this.on.add(at);
            this.flows.filter(it => it[near] === at).forEach(it => {
                this.on.add(it);
                follow(it[far], near, far);
            });
        };
        follow(node, "source", "target");
        follow(node, "target", "source");
    }

    toggle(node: Node) {
        this.pick(this.picked === node ? null : node);
    }

    headOf(node: Node): string {
        return this.head(node.level);
    }

    // in the order things happened, whichever way it was looked
    tell({source, target, times, users}: Flow): string {
        const [from, to] = this.asked.backward ? [target, source] : [source, target];
        return `${from.name} → ${to.name}: ${this.count({times, users})}`;
    }

    count({times, users}: { times: number, users: number }): string {
        return this.say("times_users", {n: this.number(times), m: this.number(users)});
    }

    // what came before the one picked and what after; null where the path was not followed further
    get sides(): { title: string, rows: { name: string, times: number, end?: boolean }[] }[] {
        const {picked, flows} = this, {backward, depth} = this.asked;
        const near = flows.filter(it => it.target === picked).map(it => ({name: it.source.name, times: it.times}));
        const far = flows.filter(it => it.source === picked).map(it => ({name: it.target.name, times: it.times}));
        const most = (rows: { name: string, times: number }[]) => rows.sort((a, b) => b.times - a.times);
        const ended = this.answer.links.find(it => it.level === picked.level && it.from === picked.rank && !it.to)?.times;
        const next = picked.level === depth ? null : [...most(far), ...(ended ? [{name: this.say(backward ? "path_began" : "path_ended"), times: ended, end: true}] : [])];
        const [before, after] = backward ? [next, most(near)] : [most(near), next];
        return [{title: this.say("came_from"), rows: before}, {title: this.say("went_to"), rows: after}];
    }

}
