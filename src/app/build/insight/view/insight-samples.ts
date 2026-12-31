import {format, startOfDay, subDays} from "date-fns";
import {ConditionType, InsightCatalog, InsightCondition, InsightCohorts, InsightMeasure, InsightQuery, InsightType, PathLink, PathNode, PortraitCard, PortraitKind, PropertyType, Verdict} from "../model/insight.model";
import {asks, setupOf} from "./insight-kinds";

/**
 * Made-up answers, drawn on a page that has none of its own yet to show what one looks like. The names are looked up
 * by the caller, so a sample reads in the language of the page.
 */

type Say = (key: string) => string;

// the behaviors of a made-up shop, and where its people come from
enum Did { OPEN = "open", VIEW = "view", SEARCH = "search", COUPON = "coupon", CART = "cart", CHECKOUT = "checkout", PAY = "pay" }

enum From { SOCIAL = "social", ADS = "ads", SEARCH = "search", PUSH = "push", SMS = "sms" }

enum Who { FROM = "from", AGE = "age", MEMBER = "member", DEVICE = "device" }

const AMOUNT = "amount", TAG = 1, WEEK = 7;

const from = (say: Say, code: From) => say("sample.from." + code);

const did = (event: Did, days: number, times = 1, done = true): InsightCondition => ({type: ConditionType.BEHAVIOR, behavior: {event, filters: [], done, days, times, byDays: false}});

export const sampleSource = (say: Say): InsightCatalog => ({
    id: null, name: "", cohorts: [],
    events: Object.values(Did).map(code => ({code, name: say("sample.did." + code)})),
    properties: [{code: AMOUNT, name: say("amount"), type: PropertyType.NUMBER}, {code: Who.FROM, name: say("sample.who.from"), type: PropertyType.TEXT}],
    attributes: Object.values(Who).map(code => ({code, name: say("sample.who." + code), type: PropertyType.TEXT})),
    tags: [{
        kept: {id: TAG, name: "", users: 1500, countTime: null}, counts: [182, 349, 624, 345],
        rule: {source: null, zone: null, layers: [
            {name: say("rfm.111"), conditions: [did(Did.PAY, 30, 2)]},
            {name: say("rfm.100"), conditions: [did(Did.CART, 30)]},
            {name: say("rfm.000"), conditions: [did(Did.VIEW, WEEK, 1, false)]}
        ]}
    }]
});

// who a cohort's people are: [value, of the cohort, of everyone]
export const sampleCards = (say: Say): Map<string, PortraitCard> => {
    const card = (property: Who, rows: [Partial<PortraitCard["rows"][number]>, number, number][]): [string, PortraitCard] =>
        [property, {property, rows: rows.map(([row, users, all]) => ({kind: PortraitKind.VALUE, ...row, users, all}))}];
    return new Map([
        card(Who.FROM, [[{value: from(say, From.SOCIAL)}, 246, 390], [{value: from(say, From.ADS)}, 164, 375], [{value: from(say, From.SEARCH)}, 126, 405], [{value: from(say, From.PUSH)}, 95, 330]]),
        card(Who.AGE, [[{kind: PortraitKind.RANGE, from: 18, to: 25}, 177, 270], [{kind: PortraitKind.RANGE, from: 25, to: 30}, 227, 420], [{kind: PortraitKind.RANGE, from: 30, to: 40}, 151, 510], [{kind: PortraitKind.RANGE, from: 40}, 76, 300]]),
        card(Who.MEMBER, [[{value: true}, 473, 870], [{value: false}, 158, 630]]),
        card(Who.DEVICE, [[{value: "iOS"}, 297, 585], [{value: "Android"}, 265, 690], [{value: "Web"}, 69, 225]])
    ]);
};

const day = (ago: number) => subDays(startOfDay(new Date()), ago);

// a week of people, each day of it told by what it had after so many days
const cohorts = (sizes: number[], value: (day: number, after: number) => number): InsightCohorts => ({
    cohorts: sizes.map((size, i) => ({day: format(day(2 * WEEK - i), "yyyy-MM-dd"), size, values: Array.from({length: WEEK + 1}, (_, after) => value(i, after))})),
    overall: []
});

const DAILY = [[147, 167, 171, 149, 172, 200, 189], [42, 39, 52, 43, 50, 62, 59], [22, 19, 22, 13, 20, 22, 29]];

// each level's behaviors, most done first; and [level, from, to, times], to 0 where a visit ended
const WAY = [[Did.OPEN], [Did.VIEW, Did.SEARCH, Did.COUPON], [Did.VIEW, Did.CART, Did.CHECKOUT, Did.SEARCH], [Did.PAY, Did.CART, Did.VIEW]];

const WENT = [
    [0, 1, 1, 480], [0, 1, 2, 260], [0, 1, 3, 120], [0, 1, 0, 140],
    [1, 1, 2, 170], [1, 1, 3, 70], [1, 1, 4, 60], [1, 1, 0, 180], [1, 2, 1, 170], [1, 2, 0, 90], [1, 3, 1, 60], [1, 3, 2, 20], [1, 3, 0, 40],
    [2, 1, 2, 100], [2, 1, 0, 130], [2, 2, 1, 120], [2, 2, 3, 20], [2, 2, 0, 50], [2, 3, 1, 30], [2, 3, 3, 10], [2, 3, 0, 30], [2, 4, 3, 40], [2, 4, 0, 20]
];

const path = (): { nodes: PathNode[], links: PathLink[] } => {
    const links = WENT.map(([level, from, to, times]) => ({level, from, to, times, users: times}));
    const came = (level: number, rank: number) => links.filter(it => level ? it.level === level - 1 && it.to === rank : !it.level).reduce((sum, it) => sum + it.times, 0);
    return {links, nodes: WAY.flatMap((events, level) => events.map((event, i) => ({level, rank: i + 1, event, times: came(level, i + 1), users: came(level, i + 1)})))};
};

// [goals it was given the first, last, evenly, by position, by time] of each
const WORTH: [From, number[]][] = [[From.SOCIAL, [43, 29, 37, 36, 36]], [From.ADS, [23, 25, 22, 23, 22]], [From.SEARCH, [22, 22, 23, 22, 22]], [From.PUSH, [17, 22, 20, 20, 21]], [From.SMS, [10, 17, 13, 14, 14]]];

// who pays much, often, lately: [people, days since, times, amount]
const PAID = [[36, 4.7, 1, 2218], [23, 4.5, 1, 6811], [9, 4, 2, 1190], [12, 4.6, 2.3, 4612], [42, 1, 1, 3030], [21, .6, 1, 6865], [14, 1.5, 2, 1965], [26, .4, 2.4, 11205]];

// what the page of a type would have been asked, and the answer to it
export function sampleOf(type: InsightType, say: Say): { asked: InsightQuery, answer: any } {
    const of = (...events: Did[]) => ({steps: events.map(event => ({event, filters: []}))});
    const ask = (setup: Partial<ReturnType<typeof setupOf>>, answer: any) =>
        ({asked: {source: null, type, from: null, to: null, zone: null, filters: [], ...asks(type, {...setupOf(type), ...setup})}, answer});
    switch (type) {
        case InsightType.EVENT:
            return ask(of(Did.VIEW, Did.CART, Did.PAY), {
                points: DAILY[0].map((_, i) => format(day(WEEK - i), "yyyy-MM-dd'T'00:00:00")),
                series: DAILY.map((values, step) => {
                    const times = values.reduce((sum, it) => sum + it, 0);
                    return {step, group: null, last: false, total: {times, users: Math.round(times * .6), value: 0}, values: values.map(it => ({times: it, users: Math.round(it * .8), value: 0}))};
                })
            });
        case InsightType.FUNNEL:
            return ask(of(Did.VIEW, Did.CART, Did.PAY), {users: [504, 294, 135], spans: [122000, 341000]});
        case InsightType.RETENTION: {
            const kept = [1, .36, .31, .29, .27, .26, .25, .24], drawn = cohorts([135, 133, 162, 131, 157, 169, 176], (i, after) => after ? Math.round((130 + i * 7) * (kept[after] + (i * after % 3 - 1) * .03)) : [135, 133, 162, 131, 157, 169, 176][i]);
            return ask(of(Did.OPEN, Did.OPEN), {...drawn, overall: kept});
        }
        case InsightType.LTV: {
            const paid = [24, 35, 42, 49, 53, 65, 75, 82], drawn = cohorts([135, 98, 87, 58, 62, 68, 57], (i, after) => Math.round(paid[after] * (.8 + (i * 3 % 7) * .07)));
            return ask({...of(Did.OPEN, Did.PAY), value: AMOUNT, days: WEEK}, {...drawn, overall: paid});
        }
        case InsightType.DISTRIBUTION:
            return ask({...of(Did.VIEW), measure: InsightMeasure.TIMES}, {bars: [[1, 2, 199], [2, 5, 248], [5, 10, 57], [10, 20, 21]].map(([from, to, count]) => ({from, to, count, users: count})), count: 525, users: 525, average: 2.8, quartiles: [1, 2, 4]});
        case InsightType.INTERVAL: {
            const MINUTE = 60000, ends = [1, 5, 10, 30, 60, 360, 1440].map(it => it * MINUTE);
            return ask(of(Did.CART, Did.PAY), {bars: [43, 46, 31, 18, 12, 6].map((count, i) => ({from: ends[i], to: ends[i + 1], count, users: Math.round(count * .9)})), count: 156, users: 140, average: 52 * MINUTE, quartiles: [5 * MINUTE, 9 * MINUTE, 26 * MINUTE]});
        }
        case InsightType.PATH:
            return ask({...of(Did.OPEN), depth: WAY.length}, path());
        case InsightType.JOURNEY:
            return ask({many: [Did.OPEN, Did.VIEW, Did.CART, Did.PAY].map(event => ({events: [event]}))}, {users: [565, 518, 357, 150]});
        case InsightType.RFM: {
            const segments = PAID.map(([users, days, times, value], i) => ({recent: i > 3, frequent: i % 4 > 1, valuable: i % 2 > 0, users, days, times, value}));
            const sum = (of: (it: typeof segments[number]) => number) => segments.reduce((total, it) => total + of(it), 0), users = sum(it => it.users);
            return ask({...of(Did.PAY), value: AMOUNT}, {segments, all: {users, days: sum(it => it.days * it.users) / users, times: sum(it => it.times * it.users) / users, value: sum(it => it.value)}});
        }
        case InsightType.ATTRIBUTION:
            return ask({...of(Did.PAY), many: [{events: [Did.OPEN]}], group: Who.FROM}, {touches: WORTH.map(([code, goals]) => ({step: 0, group: from(say, code), rest: false, shares: goals.map(it => ({goals: it, value: 0}))})), goals: 134, value: 0, touched: 115, users: 121});
        case InsightType.EXPERIMENT:
            return ask({...of(Did.OPEN, Did.PAY), group: Who.FROM}, {
                variants: [
                    {name: "A", users: 1110, converted: 220, verdict: Verdict.CONTROL},
                    {name: "B", users: 1180, converted: 295, verdict: Verdict.BETTER, lift: .261, low: .018, high: .086, p: .003},
                    {name: "C", users: 1290, converted: 262, verdict: Verdict.UNCLEAR, lift: .025, low: -.027, high: .037, p: .76}
                ], mixed: 0
            });
        default:
            return null;
    }
}
