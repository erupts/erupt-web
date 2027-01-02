import {CubeFilter} from "../../cube/model/cube-query.model";
import type {InsightSetup} from "../view/insight-kinds";

/**
 * Behavior analysis over an event source, mirrors erupt-insight's InsightCatalog / InsightQuery / InsightResult.
 */
export enum InsightType {
    EVENT = "EVENT",
    FUNNEL = "FUNNEL",
    RETENTION = "RETENTION",
    DISTRIBUTION = "DISTRIBUTION",
    INTERVAL = "INTERVAL",
    PATH = "PATH",
    JOURNEY = "JOURNEY",
    RFM = "RFM",
    LTV = "LTV",
    ATTRIBUTION = "ATTRIBUTION",
    EXPERIMENT = "EXPERIMENT",
    // the page's own: who meets a rule is no query of the backend's InsightType
    COHORT = "COHORT",
    TAG = "TAG",
}

// what a property holds, which decides the conditions it can be filtered by
export enum PropertyType {
    TEXT = "TEXT",
    NUMBER = "NUMBER",
    BOOL = "BOOL",
    TIME = "TIME",
}

// a behavior (with its group) or a property (with its type), under the name its curator gave it
export interface InsightItem {
    code: string;
    name: string;
    group?: string;
    type?: PropertyType;
    // the properties a behavior never has, as of the last scan; null while that is not known
    without?: string[];
}

// ofUser: the property is one of the user table
export interface InsightFilter extends CubeFilter {
    ofUser?: boolean;
}

// what an event source offers to analyse; attributes: what its user table says of people, null without one
export interface InsightCatalog {
    id: number;
    name: string;
    events: InsightItem[];
    properties: InsightItem[];
    attributes?: InsightItem[];
    cohorts: SavedCohort[];
    tags: SavedTag[];
}

// kept under a name; users: how many met the rule at countTime; failed: since when the daily update has
export interface InsightKept {
    id: number;
    name: string;
    users: number;
    countTime: string;
    autoTime?: string;
    failed?: string;
    failure?: string;
}

// fixed: a list of people, without conditions
export interface SavedCohort {
    kept: InsightKept;
    fixed: boolean;
    rule: InsightRule;
}

// counts: people in each layer, then those in none
export interface SavedTag {
    kept: InsightKept;
    counts: number[];
    rule: InsightLayers;
}

// a step a person did, or did not do, in the last days; times: how often at least, or on how many days
export interface InsightBehavior extends InsightStep {
    done: boolean;
    days: number;
    times: number;
    byDays: boolean;
}

export enum SpanUnit {
    MINUTES = "MINUTES",
    HOURS = "HOURS",
    DAYS = "DAYS",
}

// within: how long after the step before, which the first has none of; done false: the last did not follow
export interface SequenceStep extends InsightStep {
    within: number;
    unit: SpanUnit;
    done: boolean;
}

export enum ConditionType {
    PROPERTY = "PROPERTY",
    BEHAVIOR = "BEHAVIOR",
    SEQUENCE = "SEQUENCE",
    COHORT = "COHORT",
    TAG = "TAG",
    GROUP = "GROUP",
}

// any: one of them is enough
export interface InsightConditions {
    any?: boolean;
    conditions?: InsightCondition[];
}

// each type has the parts the backend's InsightCondition names for it
export interface InsightCondition extends InsightConditions {
    type: ConditionType;
    filter?: CubeFilter;
    behavior?: InsightBehavior;
    sequence?: { days: number, steps: SequenceStep[] };
    id?: number;
    not?: boolean;
}

export interface InsightRule extends InsightConditions {
    source: number;
    zone: string;
}

export interface InsightLayer extends InsightConditions {
    name: string;
}

export interface InsightLayers {
    source: number;
    zone: string;
    layers: InsightLayer[];
}

export enum PortraitKind {
    VALUE = "VALUE",
    RANGE = "RANGE",
    OTHER = "OTHER",
    NONE = "NONE",
}

// users: of the group; all: of everyone
export interface PortraitRow {
    kind: PortraitKind;
    value?: string | boolean;
    from?: number;
    to?: number;
    users: number;
    all: number;
}

export interface PortraitCard {
    property?: string;
    tag?: number;
    rows: PortraitRow[];
}

// an analysis kept under a name; days: the last ones up to today, null for a fixed range; from, to: as of today
export interface InsightSaved {
    id: number;
    name: string;
    type: InsightType;
    source: number;
    days: number | null;
    from: string;
    to: string;
    setup: { own: InsightSetup, filters: InsightFilter[], cohort: number };
    // whether the user may change it
    mine: boolean;
}

// what a tile of a workbench draws one from
export interface InsightTiled {
    saved: InsightSaved;
    query: InsightQuery;
    answer: any;
    source: InsightCatalog;
}

// event: the behavior's code; filters: conditions on this step's own events
export interface InsightStep {
    event: string;
    filters: InsightFilter[];
    // a journey's stage: the other behaviors it may be
    or?: InsightStep[];
}

export enum TrendUnit {
    HOUR = "HOUR",
    DAY = "DAY",
    WEEK = "WEEK",
}

// what a distribution sorts people by
export enum InsightMeasure {
    TIMES = "TIMES",
    DAYS = "DAYS",
    VALUE = "VALUE",
}

// what each type reads of it: see the backend's InsightQuery
export interface InsightQuery {
    // the event source's id
    source: number;
    type: InsightType;
    // first and last day analysed, yyyy-MM-dd
    from: string;
    to: string;
    // the zone the days are cut in
    zone: string;
    // the days after what comes first, or before the goal of an attribution
    days: number;
    steps: InsightStep[];
    // conditions on every event, each on a property (field: its code)
    filters: InsightFilter[];
    // the cohort whose people alone are analysed
    cohort?: number;
    // properties: that holds how much, and to split by
    value?: string;
    group?: string;
    // the one to split by is of the user table
    groupOfUser?: boolean;
    unit?: TrendUnit;
    measure?: InsightMeasure;
    // a path: minutes that end a visit, behaviors followed, and whether they are the ones before
    gap?: number;
    depth?: number;
    backward?: boolean;
    // the variant the others are compared with
    control?: string;
}

// ---------- what the analyses answer with, mirrors InsightResult ----------

export interface Tally {
    times: number;
    users: number;
    value: number;
}

// values: one per point, null for one still ahead; last: there are more groups than the ones followed
export interface TrendSeries {
    step: number;
    group: string | number | boolean | null;
    total: Tally;
    values: (Tally | null)[];
    last: boolean;
}

export interface InsightTrend {
    points: string[];
    series: TrendSeries[];
}

// from: null for less than the next bar's, to: null for no end; count: people, or intervals by so many users
export interface InsightHistogram {
    bars: { from: number, to: number, count: number, users: number }[];
    count: number;
    users: number;
    average: number;
    quartiles: number[];
}

// one of a split analysis, the others together, or everyone
export enum InsightPart {
    ALL = "ALL",
    ONE = "ONE",
    OTHERS = "OTHERS",
}

// everyone is of exactly one; name: what they have in common, null for unknown and for the others
export interface InsightGroup<T> {
    part: InsightPart;
    name: string;
    answer: T;
}

// users: people who reached each step; spans: half of those of the next got there within so many milliseconds of this one;
// unfinished: first day whose window has not run out yet
export interface InsightFunnel {
    users: number[];
    spans: number[];
    unfinished?: string;
    groups?: InsightGroup<InsightFunnel>[];
}

// a funnel by when its first step was done, everyone first
export interface InsightConversions {
    points: string[];
    groups: InsightGroup<{ users: number, converted: number }[]>[];
    unfinished?: string;
}

export enum ReasonKind {
    NOT_RECORDED = "NOT_RECORDED",
    NOT_THEN = "NOT_THEN",
    TOO_STRICT = "TOO_STRICT",
    NONE = "NONE",
}

// whose condition it is: the step's, every behavior's or the cohort
export enum ReasonOf {
    STEP = "STEP",
    ALL = "ALL",
    COHORT = "COHORT",
}

// why an analysis found nobody: see the backend's InsightReason
export interface InsightReason {
    kind: ReasonKind;
    step?: number;
    property?: string;
    recorded: { event: string, times: number }[];
    last?: string;
    days: number;
    users: number;
    without: { of: ReasonOf, filter: number, users: number }[];
}

// values: people back, or value per person so far, per day after; null for a day that has not come yet
export interface InsightCohort {
    day: string;
    size: number;
    values: (number | null)[];
}

// overall: over the cohorts whose day N is over, null when there are none
export interface InsightCohorts {
    cohorts: InsightCohort[];
    overall: (number | null)[];
    groups?: InsightGroup<InsightCohorts>[];
}

// rank: from 1 in its level; event: null for the others together
export interface PathNode {
    level: number;
    rank: number;
    event: string;
    times: number;
    users: number;
}

// to: the rank of the one that followed, 0 when the visit ended
export interface PathLink {
    level: number;
    from: number;
    to: number;
    times: number;
    users: number;
}

export interface InsightPath {
    nodes: PathNode[];
    links: PathLink[];
}

// in the order of the shares of a touch
export enum AttributionModel {
    FIRST,
    LAST,
    LINEAR,
    POSITION,
    DECAY,
}

export interface InsightAttribution {
    // rest: all the groups given less than the ones listed, together
    touches: { step: number, group: string | number | boolean | null, rest: boolean, shares: { goals: number, value: number }[] }[];
    goals: number;
    value: number;
    touched: number;
    // people who did the goal
    users: number;
}

export interface InsightSegment {
    recent: boolean;
    frequent: boolean;
    valuable: boolean;
    users: number;
    days: number;
    times: number;
    value: number;
}

export interface InsightValue {
    segments: InsightSegment[];
    all: InsightSegment;
}

export enum Verdict {
    CONTROL = "CONTROL",
    BETTER = "BETTER",
    WORSE = "WORSE",
    UNCLEAR = "UNCLEAR",
    FEW = "FEW",
}

// low, high: how far the rate may be from the control's, at the level the verdict is of
export interface InsightVariant {
    name: string;
    users: number;
    converted: number;
    verdict: Verdict;
    lift: number;
    low: number;
    high: number;
    p: number;
}

// mixed: people exposed to more than one variant
export interface InsightExperiment {
    variants: InsightVariant[];
    mixed: number;
    unfinished?: string;
}

export interface JourneyPerson {
    user: string;
    // what they are called, null for a source that does not say
    name: string | null;
    last: string;
    event: string;
    attributes: Record<string, string | number | boolean>;
}

export interface JourneyPeople {
    total: number;
    people: JourneyPerson[];
}

// stage: the one come to by this, from 0
export interface JourneyMoment {
    at: string;
    event: string;
    stage?: number;
    properties: Record<string, string | number | boolean>;
}

export interface JourneyTimeline {
    moments: JourneyMoment[];
    more: boolean;
}

// whether the language model may be asked about people: not by this user, not before one is set up, or yes
export enum PersonAi {
    CLOSED = "CLOSED",
    OFF = "OFF",
    READY = "READY",
}

// a behavior of the timeline
export interface PersonCite {
    at: string;
    event: string;
}

export interface PersonSaid {
    text: string;
    cites: PersonCite[];
}

// times: how often the person did it; peers: how often their peers did on average
export interface PersonDifference extends PersonSaid {
    event: string;
    times: number;
    peers: number;
}

// peers: those who came on from..to of the days read, null for too few
export interface PersonOpinion {
    time: string;
    summary: PersonSaid[];
    peers?: { users: number, days: number, from: number, to: number };
    differences: PersonDifference[];
    next: PersonSaid[];
}

// days: how much they did on each day from then on, today last
export interface InsightPerson {
    user: string;
    // what they are called, null for a source that does not say
    name: string | null;
    attributes: Record<string, string | number | boolean>;
    from: string;
    days: number[];
    timeline: JourneyTimeline;
    ai: PersonAi;
    opinion?: PersonOpinion;
}

// a number of an answer whose people are asked for: what is read of it goes by the type, see the backend's InsightPick
export interface InsightPick {
    step?: number;
    stopped?: boolean;
    converted?: boolean;
    part?: InsightPart;
    group?: string | number | boolean;
    day?: string;
    after?: number;
    from?: number;
    to?: number;
}

// people to look at: those behind a number of an answer, or who meet a rule
export interface InsightCrowd {
    users: number;
    title: string;
    asked?: InsightQuery;
    pick?: InsightPick;
    rule?: InsightRule;
}

// a page as it was left for the page of one of the people looked at; drawer: they were looked at beside it
export interface InsightLeft {
    asked?: InsightQuery;
    answer?: any;
    opened: number;
    crowd: InsightCrowd;
    drawer: boolean;
    user: string;
}

// what this user may do
export interface InsightRights {
    cohort: boolean;
    cohortDelete: boolean;
    tag: boolean;
    tagDelete: boolean;
    source: boolean;
    people: boolean;
    model: boolean;
}
