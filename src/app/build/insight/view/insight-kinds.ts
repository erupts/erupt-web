import {InsightMeasure, InsightQuery, InsightStep, InsightType, TrendSeries, TrendUnit} from "../model/insight.model";

// a behavior of an analysis yet to be chosen
export const blank = (): InsightStep => ({event: null, filters: []});

/**
 * What a page is set up with besides what all pages share.
 */
export interface InsightSetup {
    // one behavior each, with conditions of its own
    steps: InsightStep[];
    // several behaviors each, by their codes: a journey's stages with their names, an attribution's touches
    many: { name?: string, events: string[] }[];
    days: number;
    value: string;
    group: string;
    groupOfUser: boolean;
    unit: TrendUnit;
    measure: InsightMeasure;
    gap: number;
    depth: number;
    // where a path is looked at from
    anchor: PathAnchor;
    control: string;
}

export enum PathAnchor {
    FROM = "FROM",
    TO = "TO",
    ANY = "ANY",
}

/**
 * How the setup of a page is asked for.
 */
export interface InsightKind {
    // the key of each behavior's name; one more step takes the last
    roles: string[];
    most?: number;
    // the key of what the days are; they are read besides the range
    days?: string;
    value?: boolean;
    // no answer without the amount
    paid?: boolean;
    // the key of what the property splits
    group?: string;
    grouped?: boolean;
    // it may be one of the user table
    ofUser?: boolean;
    start?: Partial<InsightSetup>;
}

const K = "insight.";

export const KINDS: Partial<Record<InsightType, InsightKind>> = {
    [InsightType.EVENT]: {roles: [K + "event"], most: 8, value: true, group: K + "split", ofUser: true},
    [InsightType.FUNNEL]: {roles: [K + "event", K + "event"], most: 8, days: K + "window", group: K + "compare", ofUser: true},
    [InsightType.RETENTION]: {roles: [K + "first", K + "back"], days: K + "days", group: K + "compare", ofUser: true},
    [InsightType.DISTRIBUTION]: {roles: [K + "event"], value: true},
    [InsightType.INTERVAL]: {roles: [K + "interval_from", K + "interval_to"], days: K + "interval_days"},
    [InsightType.PATH]: {roles: [K + "event"]},
    [InsightType.JOURNEY]: {roles: [], days: K + "journey_days", start: {days: 30, many: [{name: "", events: []}, {name: "", events: []}, {name: "", events: []}]}},
    [InsightType.RFM]: {roles: [K + "pay"], value: true, paid: true},
    [InsightType.LTV]: {roles: [K + "ltv_first", K + "pay"], value: true, paid: true, days: K + "days", start: {days: 30}},
    [InsightType.ATTRIBUTION]: {roles: [K + "goal"], value: true, group: K + "touch_by", days: K + "touch_days", start: {many: [{events: []}]}},
    [InsightType.EXPERIMENT]: {roles: [K + "exposure", K + "goal"], group: K + "variant_by", grouped: true, days: K + "exposure_days"},
};

export const setupOf = (type: InsightType): InsightSetup => ({
    steps: (KINDS[type]?.roles ?? []).map(blank), many: [], days: 7, value: null, group: null, groupOfUser: false, unit: TrendUnit.DAY, measure: InsightMeasure.TIMES,
    gap: 30, depth: 5, anchor: PathAnchor.FROM, control: null, ...KINDS[type]?.start
});

const bare = (event: string): InsightStep => ({event, filters: []});

// the part of the query a page's setup says, in the order the backend reads the steps
export function asks(type: InsightType, setup: InsightSetup): Omit<InsightQuery, "source" | "type" | "from" | "to" | "zone" | "filters" | "cohort"> {
    const {steps, many, days, value, group, groupOfUser, unit, measure, gap, depth, anchor, control} = setup;
    switch (type) {
        case InsightType.EVENT:
            return {steps, days, value, group, groupOfUser, unit};
        case InsightType.FUNNEL:
        case InsightType.RETENTION:
            return {steps, days, group, groupOfUser};
        case InsightType.DISTRIBUTION:
            return {steps, days, measure, value: measure === InsightMeasure.VALUE ? value : null};
        case InsightType.PATH:
            return {steps: anchor === PathAnchor.ANY ? [] : steps, days, gap, depth: depth - 1, backward: anchor === PathAnchor.TO};
        case InsightType.JOURNEY:
            return {steps: many.map(({events: [event, ...or]}) => ({...bare(event), or: or.map(bare)})), days};
        case InsightType.ATTRIBUTION:
            return {steps: [...many[0].events.map(bare), ...steps], days, value, group};
        case InsightType.EXPERIMENT:
            return {steps, days, group, control};
        default:
            return {steps, days, value};
    }
}

// nobody and nothing in an answer
export function nobody(type: InsightType, data: any): boolean {
    switch (type) {
        case InsightType.EVENT:
            return !data.series.some((it: TrendSeries) => it.total.times);
        case InsightType.FUNNEL:
        case InsightType.JOURNEY:
            return !data.users[0];
        case InsightType.DISTRIBUTION:
        case InsightType.INTERVAL:
            return !data.count;
        case InsightType.PATH:
            return !data.nodes.length;
        case InsightType.RFM:
            return !data.all.users;
        case InsightType.ATTRIBUTION:
            return !data.goals;
        case InsightType.EXPERIMENT:
            return !data.variants.length;
        default:
            return !data.cohorts.length;
    }
}
