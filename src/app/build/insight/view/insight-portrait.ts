import {Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges} from "@angular/core";
import {Subscription} from "rxjs";
import {CubeOperator} from "../../cube/model/cube-query.model";
import {ConditionType, InsightCatalog, InsightCondition, InsightRule, PortraitCard, PortraitKind, PortraitRow, PropertyType} from "../model/insight.model";
import {InsightApiService} from "../service/insight-api.service";
import {NO_LAYER} from "./insight-rules";

// cards shown before any is chosen, and the most the backend draws at once
const FIRST = 4, MOST = 12;

// more than everyone by this many points stands out
const NOTABLE = 5;

/**
 * Who a group of people are: for each attribute the share of the group with each value beside everyone's.
 */
@Component({
    selector: "insight-portrait",
    standalone: false,
    templateUrl: "./insight-portrait.html",
    styleUrl: "./insight-portrait.less"
})
export class InsightPortrait implements OnChanges, OnDestroy {

    @Input() rule: InsightRule;

    @Input() source: InsightCatalog;

    // a value to keep only the people of
    @Output() pick = new EventEmitter<InsightCondition>();

    kind = PortraitKind;

    notable = NOTABLE;

    most = MOST;

    // the attributes (by code) and tags (by id) shown, and what is known of each
    shown: (string | number)[] = [];

    @Input() cards = new Map<string | number, PortraitCard>();

    failed = false;

    abs = Math.abs;

    private asking = new Subscription();

    constructor(private api: InsightApiService) {
    }

    ngOnChanges(changes: SimpleChanges) {
        this.shown = this.shown.filter(it => this.choices.some(choice => choice.key === it));
        this.shown.length || (this.shown = this.choices.filter(it => typeof it.key === "string").slice(0, FIRST).map(it => it.key));
        if (changes["rule"]) {
            this.asking.unsubscribe();
            this.asking = new Subscription();
            this.cards.clear();
            this.ask(this.shown);
        }
    }

    ngOnDestroy() {
        this.asking.unsubscribe();
    }

    get choices(): { key: string | number, name: string }[] {
        return [...(this.source.attributes ?? []).filter(it => it.type !== PropertyType.TIME).map(it => ({key: it.code, name: it.name})), ...this.source.tags.map(it => ({key: it.kept.id, name: it.kept.name}))];
    }

    get rest() {
        return this.choices.filter(it => !this.shown.includes(it.key));
    }

    name(key: string | number): string {
        return this.choices.find(it => it.key === key)?.name;
    }

    add(key: string | number) {
        if (key == null) return;
        this.shown.push(key);
        this.ask([key]);
    }

    ask(keys: (string | number)[]) {
        if (!keys.length) return;
        this.failed = false;
        const tags = keys.filter(it => typeof it === "number"), properties = keys.filter(it => typeof it === "string");
        this.asking.add(this.api.portrait(this.rule, properties, tags).subscribe({
            next: ({data}) => data.cards.forEach(it => this.cards.set(it.property ?? it.tag, it)),
            error: () => this.failed = true
        }));
    }

    // the shares of a card's rows: of the group, of everyone, and the points between; a bar is drawn against the widest
    bars(card: PortraitCard) {
        const sum = (of: (row: PortraitRow) => number) => card.rows.reduce((total, row) => total + of(row), 0) || 1;
        const users = sum(it => it.users), all = sum(it => it.all);
        const widest = Math.max(...card.rows.map(it => Math.max(it.users / users, it.all / all))) || 1;
        return card.rows.map(row => {
            const share = row.users / users, everyone = row.all / all;
            return {row, share, everyone, points: Math.round((share - everyone) * 100), width: share / widest * 100, tick: everyone / widest * 100};
        });
    }

    range({from, to}: PortraitRow): string {
        return to == null ? `≥ ${this.number(from)}` : `${this.number(from)} – ${this.number(to)}`;
    }

    number(value: number): string {
        return value.toLocaleString(undefined, {maximumFractionDigits: 2});
    }

    // those past the first and the ranges hold more than one value; that a yes or no is not known is no condition
    pickable(key: string | number, {kind}: PortraitRow): boolean {
        return this.pick.observed && (kind === PortraitKind.VALUE || kind === PortraitKind.NONE && this.typeOf(key) !== PropertyType.BOOL);
    }

    private typeOf(key: string | number): PropertyType {
        return this.source.attributes?.find(it => it.code === key)?.type;
    }

    choose(key: string | number, row: PortraitRow) {
        const tag = typeof key === "number", none = row.kind === PortraitKind.NONE, bool = typeof row.value === "boolean";
        this.pick.emit({
            type: tag ? ConditionType.TAG : ConditionType.PROPERTY, id: tag ? key : undefined,
            filter: {field: tag ? null : key, operator: none && !tag ? CubeOperator.NULL : bool ? CubeOperator.EQ : CubeOperator.IN, value: none ? tag ? [NO_LAYER] : null : bool ? row.value : [row.value]}
        });
    }

}
