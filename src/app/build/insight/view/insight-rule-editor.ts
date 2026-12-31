import {Component, Input} from "@angular/core";
import {CubeOperator} from "../../cube/model/cube-query.model";
import {ConditionType, InsightCatalog, InsightCondition, InsightConditions, InsightItem, SpanUnit, PropertyType, SavedCohort, SavedTag, SequenceStep} from "../model/insight.model";
import {ATTRIBUTE_OPERATORS, LAYERS, leads, make, MAX_STEPS, NO_LAYER, step, TYPES, valued} from "./insight-rules";

/**
 * The conditions that tell who belongs, each a sentence to fill in: who people are, what they did, in what order,
 * and the cohorts and tags they are in.
 */
@Component({
    selector: "insight-rule-editor",
    standalone: false,
    templateUrl: "./insight-rule-editor.html",
    styleUrl: "./insight-rule-editor.less"
})
export class InsightRuleEditor {

    @Input() rule: InsightConditions;

    @Input() source: InsightCatalog;

    @Input() maxDays: number;

    // what the rule is kept as: it cannot be made of itself, nor of what is made of it
    @Input() self: { type: ConditionType, id: number };

    kind = ConditionType;

    property = PropertyType;

    unit = Object.values(SpanUnit);

    maxSteps = MAX_STEPS;

    types = TYPES;

    valued = valued;

    // conditions that can be added, with what they are called
    readonly adds: [ConditionType, string][] = [[ConditionType.PROPERTY, "insight.attribute"], [ConditionType.BEHAVIOR, "insight.event"],
        [ConditionType.SEQUENCE, "insight.sequence"], [ConditionType.COHORT, "insight.cohort_kept"], [ConditionType.GROUP, "insight.group"]];

    // a source without a user table knows nothing of who people are; a group holds no group
    offered(type: ConditionType, nested: boolean): boolean {
        return type === ConditionType.PROPERTY ? !!this.attributes.length || !!this.tags.length : type === ConditionType.COHORT ? !!this.cohorts.length : type !== ConditionType.GROUP || !nested;
    }

    add(group: InsightConditions, type: ConditionType) {
        const condition = make[type]();
        // a group is there for what the conditions around it cannot say: it starts the other way
        if (type === ConditionType.GROUP) condition.any = !group.any;
        group.conditions.push(condition);
    }

    // a time cannot be compared yet
    get attributes(): InsightItem[] {
        return (this.source.attributes ?? []).filter(it => it.type !== PropertyType.TIME);
    }

    get tags(): SavedTag[] {
        return this.source.tags.filter(it => !this.back(ConditionType.TAG, it.kept.id, it.rule.layers));
    }

    get cohorts(): SavedCohort[] {
        return this.source.cohorts.filter(it => !this.back(ConditionType.COHORT, it.kept.id, [it.rule]));
    }

    // whether it is what is being edited, or leads back to it
    private back(type: ConditionType, id: number, rules: InsightConditions[]): boolean {
        return !!this.self?.id && (type === this.self.type && id === this.self.id || rules.some(it => leads(it, this.self.type, this.self.id, this.source)));
    }

    // ---------- attributes and tags, one list to the reader ----------

    typeOf(condition: InsightCondition): PropertyType {
        return condition.type === ConditionType.TAG ? null : this.source.attributes?.find(it => it.code === condition.filter.field)?.type;
    }

    chosen(condition: InsightCondition): string | number {
        return condition.type === ConditionType.TAG ? condition.id : condition.filter.field;
    }

    // a tag goes by its id, an attribute by its code. Another one: the first condition it can be asked, no value of the old one
    choose(condition: InsightCondition, key: string | number) {
        const tag = typeof key === "number";
        condition.type = tag ? ConditionType.TAG : ConditionType.PROPERTY;
        condition.id = tag ? key : undefined;
        condition.filter = {field: tag ? null : key, operator: null, value: null};
        condition.filter.operator = this.operators(condition)[0][0];
        condition.filter.value = this.typeOf(condition) === PropertyType.BOOL ? true : this.listed(condition) ? [] : null;
    }

    operators(condition: InsightCondition): [CubeOperator, string][] {
        return condition.type === ConditionType.TAG ? LAYERS : ATTRIBUTE_OPERATORS[this.typeOf(condition)] ?? [];
    }

    listed(condition: InsightCondition): boolean {
        return condition.type === ConditionType.TAG || this.typeOf(condition) === PropertyType.TEXT;
    }

    // from "no value" back to a list
    compare(condition: InsightCondition) {
        this.listed(condition) && (condition.filter.value ??= []);
    }

    layersOf({id}: InsightCondition): string[] {
        return [...this.source.tags.find(it => it.kept.id === id)?.rule.layers.map(it => it.name) ?? [], NO_LAYER];
    }

    // ---------- sequences ----------

    follow(steps: SequenceStep[]) {
        steps.push(step());
    }

}
