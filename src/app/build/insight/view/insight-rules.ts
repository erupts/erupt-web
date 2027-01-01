import {CubeFilter, CubeOperator} from "../../cube/model/cube-query.model";
import {ConditionType, InsightBehavior, InsightCatalog, InsightCondition, InsightConditions, InsightFilter, InsightItem, InsightStep, SpanUnit, PropertyType, SequenceStep} from "../model/insight.model";

// the layers of a tag are chosen from a list; who is in none is one more choice, by a name no layer can have
export const LAYERS: [CubeOperator, string][] = [[CubeOperator.IN, "insight.is"], [CubeOperator.NOT_IN, "insight.is_not"]];

export const NO_LAYER = "";

// the conditions a property of each type can be asked, each with the key its name is translated by;
// a time has none: the date range is where time is narrowed
export const OPERATORS: Record<PropertyType, [CubeOperator, string][]> = {
    [PropertyType.TEXT]: [...LAYERS, [CubeOperator.LIKE, "query.op.like"],
        [CubeOperator.NOT_LIKE, "query.op.not_like"], [CubeOperator.NULL, "query.op.null"], [CubeOperator.NOT_NULL, "query.op.not_null"]],
    [PropertyType.NUMBER]: [[CubeOperator.EQ, "query.op.eq"], [CubeOperator.NEQ, "query.op.neq"], [CubeOperator.GT, "query.op.gt"],
        [CubeOperator.EGT, "query.op.gte"], [CubeOperator.LT, "query.op.lt"], [CubeOperator.ELT, "query.op.lte"]],
    [PropertyType.BOOL]: [[CubeOperator.EQ, "query.op.eq"]],
    [PropertyType.TIME]: []
};

const NO_VALUE: [CubeOperator, string] = [CubeOperator.NULL, "insight.no_value"];

// the same of who people are: texts are chosen from a list
export const CHOICES: [CubeOperator, string][] = [...LAYERS, NO_VALUE];

export const ATTRIBUTE_OPERATORS: Record<PropertyType, [CubeOperator, string][]> = {
    ...OPERATORS, [PropertyType.TEXT]: CHOICES,
    [PropertyType.NUMBER]: [CubeOperator.EGT, CubeOperator.LT, CubeOperator.EQ, CubeOperator.GT, CubeOperator.ELT].map(it => OPERATORS[PropertyType.NUMBER].find(([operator]) => operator === it)).concat([NO_VALUE])
};

// conditions that say everything without a value
const BARE = [CubeOperator.NULL, CubeOperator.NOT_NULL];

// the days and people are the browser's
export const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

export const MAX_STEPS = 5;

// asked with several values, chosen from a list
export const listed = (filter: CubeFilter): boolean => LAYERS.some(([operator]) => operator === filter.operator);

export const valued = (filter: CubeFilter): boolean => !BARE.includes(filter.operator);

// ---------- new ones ----------

export const step = (): SequenceStep => ({event: null, filters: [], within: 1, unit: SpanUnit.DAYS, done: true});

export const behavior = (): InsightBehavior => ({done: true, event: null, days: 30, times: 1, byDays: false, filters: []});

export const make: Record<ConditionType, () => InsightCondition> = {
    [ConditionType.PROPERTY]: () => ({type: ConditionType.PROPERTY, filter: {} as CubeFilter}),
    [ConditionType.TAG]: () => ({type: ConditionType.TAG, filter: {} as CubeFilter}),
    [ConditionType.BEHAVIOR]: () => ({type: ConditionType.BEHAVIOR, behavior: behavior()}),
    // the one asked for most: did this, and not that afterwards
    [ConditionType.SEQUENCE]: () => ({type: ConditionType.SEQUENCE, sequence: {days: 30, steps: [step(), {...step(), done: false}]}}),
    [ConditionType.COHORT]: () => ({type: ConditionType.COHORT, id: null, not: false}),
    [ConditionType.GROUP]: () => ({type: ConditionType.GROUP, any: true, conditions: []})
};

export const isIn = (id: number): InsightCondition => ({type: ConditionType.COHORT, id, not: false});

// ---------- whether nothing is left open ----------

export const complete = (filters: InsightFilter[], items: InsightItem[], attributes: InsightItem[] = []): boolean =>
    filters.every(it => (it.ofUser ? attributes : items).some(item => item.code === it.field) && it.operator && (!valued(it) || (Array.isArray(it.value) ? it.value.length > 0 : (it.value ?? "") !== "")));

// a behavior the source offers, with nothing left open in its conditions
export const chosen = (step: InsightStep, source: InsightCatalog): boolean => source.events.some(it => it.code === step.event) && complete(step.filters, source.properties, source.attributes ?? []);

export const whole = (rule: InsightConditions, source: InsightCatalog): boolean => rule.conditions.length > 0 && rule.conditions.every(it => {
    switch (it.type) {
        case ConditionType.PROPERTY:
            return complete([it.filter], source.attributes ?? []);
        case ConditionType.TAG: {
            const layers = source.tags.find(tag => tag.kept.id === it.id)?.rule.layers.map(layer => layer.name);
            return !!layers && !!it.filter.operator && it.filter.value?.length > 0 && it.filter.value.every((name: string) => name === NO_LAYER || layers.includes(name));
        }
        case ConditionType.BEHAVIOR:
            return chosen(it.behavior, source) && it.behavior.days >= 1 && it.behavior.times >= 1;
        case ConditionType.SEQUENCE:
            return it.sequence.days >= 1 && it.sequence.steps.every(step => chosen(step, source) && step.within >= 1);
        case ConditionType.COHORT:
            return source.cohorts.some(cohort => cohort.kept.id === it.id);
        case ConditionType.GROUP:
            return whole(it, source);
    }
});

// ---------- as the backend is asked ----------

export const sent = (filters: InsightFilter[]): InsightFilter[] => filters.map(({field, ofUser, operator, value}) => ({field, ...ofUser && {ofUser}, operator, value: valued({operator} as CubeFilter) ? value : null}));

// only the parts its type has, always in one order: two rules that say the same are the same text
export const asked = (rule: InsightConditions): InsightConditions => ({
    any: rule.conditions.length > 1 && !!rule.any, conditions: rule.conditions.map(it => {
        switch (it.type) {
            case ConditionType.PROPERTY:
                return {type: it.type, filter: sent([it.filter])[0]};
            case ConditionType.TAG:
                return {type: it.type, id: it.id, filter: sent([it.filter])[0]};
            case ConditionType.BEHAVIOR: {
                const {event, filters, done, days, times, byDays} = it.behavior;
                return {type: it.type, behavior: {event, filters: sent(filters), done, days, times, byDays}};
            }
            case ConditionType.SEQUENCE:
                return {type: it.type, sequence: {days: it.sequence.days, steps: it.sequence.steps.map(({event, filters, within, unit, done}) => ({event, filters: sent(filters), within, unit, done}))}};
            case ConditionType.COHORT:
                return {type: it.type, id: it.id, not: it.not};
            case ConditionType.GROUP:
                return {type: it.type, ...asked(it)};
        }
    })
});

// ---------- what a rule is made of ----------

// the types a condition is shown as, in this order, each with its icon and the key of its name; a group is shown by what it holds
export const TYPES: [ConditionType, string, string][] = [[ConditionType.PROPERTY, "fa-user", "insight.attribute"], [ConditionType.BEHAVIOR, "fa-mouse-pointer", "insight.event"],
    [ConditionType.SEQUENCE, "fa-list-ol", "insight.sequence"], [ConditionType.COHORT, "fa-users", "insight.cohort_kept"], [ConditionType.TAG, "fa-tags", "insight.tag"]];

export const holds = (rule: InsightConditions, type: ConditionType): boolean => rule.conditions.some(it => it.type === type || it.type === ConditionType.GROUP && holds(it, type));

// ---------- what a rule leads to ----------

// whether a rule names the cohort or tag, itself or through those it names
export const leads = (rule: InsightConditions, type: ConditionType, id: number, source: InsightCatalog): boolean => rule.conditions.some(it => {
    if (it.type === ConditionType.GROUP) return leads(it, type, id, source);
    if (it.type !== ConditionType.COHORT && it.type !== ConditionType.TAG) return false;
    if (it.type === type && it.id === id) return true;
    const named = it.type === ConditionType.COHORT ? [source.cohorts.find(cohort => cohort.kept.id === it.id)?.rule] : source.tags.find(tag => tag.kept.id === it.id)?.rule.layers;
    return !!named?.some(next => next && leads(next, type, id, source));
});

// ---------- in words ----------

// a {name} in a translation is filled here: translations take no parameters
export const fill = (text: string, values: Record<string, unknown>): string => text.replace(/{(\w+)}/g, (_, name) => String(values[name]));

const asks = (name: string, filter: CubeFilter, operators: [CubeOperator, string][], say: (key: string) => string): string => {
    const value = !valued(filter) ? "" : typeof filter.value === "boolean" ? say(filter.value ? "designer.bool.true" : "designer.bool.false") : [].concat(filter.value ?? "…").join(" / ");
    const operator = operators?.find(([operator]) => operator === filter.operator)?.[1];
    return [name ?? "…", operator && typeof filter.value !== "boolean" ? say(operator) : "", value].filter(Boolean).join(" ");
};

// a condition on one of the properties of events, or of who did them
export const told = (source: InsightCatalog, filter: InsightFilter, say: (key: string) => string): string => {
    const item = (filter.ofUser ? source.attributes : source.properties)?.find(it => it.code === filter.field);
    return asks(item?.name, filter, OPERATORS[item?.type], say);
};

// a rule on one line, by the names its parts have
export const brief = (rule: InsightConditions, source: InsightCatalog, say: (key: string) => string): string => rule.conditions.map(it => {
    const event = (step: InsightStep) => source.events.find(item => item.code === step.event)?.name ?? "…";
    switch (it.type) {
        case ConditionType.PROPERTY: {
            const item = source.attributes?.find(item => item.code === it.filter.field);
            return asks(item?.name, it.filter, ATTRIBUTE_OPERATORS[item?.type], say);
        }
        case ConditionType.TAG:
            return asks(source.tags.find(tag => tag.kept.id === it.id)?.kept.name, {...it.filter, value: it.filter.value?.map((name: string) => name || say("insight.no_layer"))}, LAYERS, say);
        case ConditionType.BEHAVIOR: {
            const {done, days, times, byDays} = it.behavior;
            return `${say("insight.cohort_last")} ${days} ${say("insight.d")} ${say(done ? "insight.cohort_did" : "insight.cohort_did_not")} ${event(it.behavior)}`
                + (done && (times > 1 || byDays) ? ` ≥ ${times} ${say(byDays ? "insight.d" : "insight.cohort_times")}` : "");
        }
        case ConditionType.SEQUENCE:
            return it.sequence.steps.map((step, i) => i ? `${step.within} ${say("insight.unit." + step.unit)} ${say(step.done ? "insight.then" : "insight.then_not")} ${event(step)}` : event(step)).join(" → ");
        case ConditionType.COHORT:
            return `${say(it.not ? "insight.out" : "insight.in")} ${source.cohorts.find(cohort => cohort.kept.id === it.id)?.kept.name ?? "…"}`;
        case ConditionType.GROUP:
            return `(${brief(it, source, say)})`;
    }
}).join(` ${say(rule.any ? "insight.or" : "insight.and")} `);
