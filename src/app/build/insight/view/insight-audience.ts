import {Component, EventEmitter, inject, Input, OnDestroy, OnInit, Output} from "@angular/core";
import {Subscription} from "rxjs";
import {finalize} from "rxjs/operators";
import {NzMessageService} from "ng-zorro-antd/message";
import {I18NService} from "@core";
import {CubeOperator} from "../../cube/model/cube-query.model";
import {ConditionType, InsightCatalog, InsightCondition, InsightConditions, InsightKept, InsightLayer, InsightLayers, InsightRule, InsightType} from "../model/insight.model";
import {InsightApiService} from "../service/insight-api.service";
import {InsightCrowds} from "./insight-crowds";
import {asked, brief, fill, isIn, whole, ZONE} from "./insight-rules";

const layer = (): InsightLayer => ({name: "", any: false, conditions: []});

/**
 * A cohort or a tag being made: its rule, how many people meet it, who they are, and the name it is kept under.
 */
@Component({
    selector: "insight-audience",
    standalone: false,
    templateUrl: "./insight-audience.html",
    styleUrl: "./insight-audience.less"
})
export class InsightAudience implements OnInit, OnDestroy {

    @Input() source: InsightCatalog;

    // a tag has layers, a cohort one rule
    @Input() tag: boolean;

    // the kept one it starts from, null for a new one
    @Input() id: number;

    @Input() editable: boolean;

    // whether this user may give the source a user table
    @Input() configurable: boolean;

    @Input() maxDays: number;

    // made up to show what a tag looks like: its layers alone
    @Input() sample = false;

    @Output() saved = new EventEmitter<number>();

    private crowds = inject(InsightCrowds, {optional: true});

    types = InsightType;

    fill = fill;

    name = "";

    // a tag is there to be used day after day, a cohort often just once
    auto: boolean;

    at = "02:00";

    // the layers of a tag, or a cohort's rule as the only one
    layers: InsightLayer[] = [layer()];

    // the layer whose conditions are open
    open = 0;

    // people who meet the rule, or in each layer and then in none; all: everyone, not known of a cohort kept and not counted since
    counts: number[];

    all: number;

    // the layers the counts are of, in the order they then had
    split: InsightLayer[];

    // the rule the counts are of, and whether they were worked out here rather than when it was kept
    counted: string;

    fresh = false;

    // the rule whose people are drawn
    drawn: InsightRule;

    loading = false;

    saving = false;

    // what is on screen as it was opened or last kept
    private clean: string;

    // the count under way: dropped with the page it is for
    private running: Subscription;

    constructor(private api: InsightApiService, private message: NzMessageService, private i18n: I18NService) {
    }

    ngOnInit() {
        this.auto = this.tag;
        const {kept} = this;
        this.clean = this.state;
        if (!kept) return;
        this.name = kept.name;
        this.auto = !!kept.autoTime;
        this.at = kept.autoTime ?? this.at;
        // what the source no longer offers is left to be chosen again rather than dropped: dropping it would let more people in
        this.layers = structuredClone(this.tag ? this.source.tags.find(it => it.kept.id === this.id).rule.layers : [{name: "", ...this.source.cohorts.find(it => it.kept.id === this.id).rule}])
            .map(({name, any, conditions}) => ({name, any, conditions}));
        // a list is told by itself
        if (this.fixed) this.layers = [{name: "", conditions: [isIn(this.id)]}];
        this.open = this.tag ? -1 : 0;
        this.counts = this.tag ? this.source.tags.find(it => it.kept.id === this.id).counts : [kept.users];
        this.all = this.tag ? this.counts.reduce((sum, it) => sum + it, 0) : null;
        this.counted = this.said;
        this.split = [...this.layers];
        this.clean = this.state;
    }

    // all there is to keep, as a text
    private get state(): string {
        return JSON.stringify([this.name.trim(), this.auto && this.at, this.requestLayers().layers]);
    }

    get dirty(): boolean {
        return this.state !== this.clean;
    }

    get kept(): InsightKept {
        return (this.tag ? this.source.tags : this.source.cohorts).find(it => it.kept.id === this.id)?.kept;
    }

    get fixed(): boolean {
        return !this.tag && !!this.source.cohorts.find(it => it.kept.id === this.id)?.fixed;
    }

    get self() {
        return {type: this.tag ? ConditionType.TAG : ConditionType.COHORT, id: this.id};
    }

    // the rule as a text; a layer's name changes nobody's place
    private get said(): string {
        return JSON.stringify(this.layers.map(it => asked(it)));
    }

    // with nothing left open; a layer without a name cannot be told from the others
    get ready(): boolean {
        return this.layers.every(it => whole(it, this.source)) && (!this.tag || this.named);
    }

    private get named(): boolean {
        const names = this.layers.map(it => it.name.trim());
        return names.every(it => it) && new Set(names).size === names.length;
    }

    // why the button is off
    get missing(): string {
        return this.layers.some(it => !it.conditions.length) ? null : this.tag && !this.named ? "insight.layer_names" : "insight.unfilled";
    }

    get stale(): boolean {
        return this.counted != null && this.counted !== this.said;
    }

    // a cohort of nobody is of no use, a layer of nobody may fill up
    get savable(): boolean {
        return this.editable && this.ready && this.counted === this.said && !!this.name.trim() && (!this.auto || !!this.at) && (this.tag || this.counts[0] > 0 || !!this.id);
    }

    request(): InsightRule {
        return {source: this.source.id, zone: ZONE, ...asked(this.layers[0])};
    }

    see(users: number, rule: InsightRule, title: string) {
        this.crowds.see({users, rule, title});
    }

    layerRule(name: string): InsightRule {
        return {source: this.source.id, zone: ZONE, conditions: [{type: ConditionType.TAG, id: this.id, filter: {operator: CubeOperator.IN, value: [name]}}]};
    }

    private requestLayers(): InsightLayers {
        return {source: this.source.id, zone: ZONE, layers: this.layers.map(it => ({name: it.name.trim(), ...asked(it)}))};
    }

    count() {
        const said = this.said, split = [...this.layers];
        this.loading = true;
        const done = (counts: number[], all: number) => {
            this.counts = counts;
            this.all = all;
            this.counted = said;
            this.split = split;
            this.fresh = true;
        };
        if (this.tag) {
            this.running = this.api.tagCount(this.requestLayers()).pipe(finalize(() => this.loading = false)).subscribe(({data}) => done(data, data.reduce((sum, it) => sum + it, 0)));
        } else {
            const rule = this.request();
            this.running = this.api.cohortCount(rule).pipe(finalize(() => this.loading = false)).subscribe(({data}) => {
                done([data.users], data.all);
                this.drawn = data.users && this.source.attributes ? rule : null;
            });
        }
    }

    // who the people of a kept one are: asked for, it is a read of the source
    draw() {
        this.drawn = this.request();
    }

    save(id: number) {
        this.saving = true;
        const at = this.auto ? this.at : null, name = this.name.trim(), state = this.state;
        (this.tag ? this.api.saveTag(id, name, at, this.requestLayers()) : this.api.saveCohort(id, name, at, this.request())).pipe(finalize(() => this.saving = false)).subscribe(({data}) => {
            this.id = data;
            this.clean = state;
            this.message.success(this.i18n.fanyi(this.tag ? "insight.tag_saved" : "insight.cohort_saved"));
            this.saved.emit(data);
        });
    }

    // a value of the portrait becomes a condition, on top of whatever the rule says already; counting is left to the reader
    narrow(condition: InsightCondition) {
        const rule: InsightConditions = this.layers[0], {type, id, filter} = condition;
        const either = rule.any && rule.conditions.length > 1;
        const same = !either && rule.conditions.find(it => it.type === type && it.id == id && it.filter.field == filter.field && it.filter.operator === CubeOperator.IN);
        if (same) {
            same.filter = filter;
        } else {
            if (either) rule.conditions = [{type: ConditionType.GROUP, any: true, conditions: rule.conditions}];
            rule.any = false;
            rule.conditions.push(condition);
        }
        this.message.success(fill(this.i18n.fanyi("insight.narrowed"), {what: brief({conditions: [condition]}, this.source, key => this.i18n.fanyi(key))}));
    }

    brief(it: InsightConditions): string {
        return it.conditions.length ? brief(it, this.source, key => this.i18n.fanyi(key)) : this.i18n.fanyi("insight.rule_none");
    }

    // ---------- layers ----------

    addLayer() {
        this.open = this.layers.push(layer()) - 1;
    }

    move(from: number, to: number) {
        this.layers.splice(to, 0, ...this.layers.splice(from, 1));
        this.open = -1;
    }

    remove(i: number) {
        this.layers.splice(i, 1);
        this.open = -1;
    }

    // people in a layer, while the counts are of the layers on screen
    inLayer(i: number): number {
        return this.counted && !this.stale ? this.counts[i] : null;
    }

    ngOnDestroy() {
        this.running?.unsubscribe();
    }

}
