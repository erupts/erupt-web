import {Directive, Input} from "@angular/core";
import {I18NService} from "@core";
import {InsightCatalog, InsightGroup, InsightItem, InsightPart, InsightQuery, InsightType, PropertyType, SpanUnit} from "../model/insight.model";
import {fill} from "./insight-rules";

const UNITS: [SpanUnit, number][] = [[SpanUnit.DAYS, 86400000], [SpanUnit.HOURS, 3600000], [SpanUnit.MINUTES, 60000]];

const CLOCK: [string, number][] = [["day", 86400000], ["hour", 3600000], ["minute", 60000], ["second", 1000]];

// groups of fewer people say too little to be the best or the worst
const FEW = 30;

/**
 * An answer drawn: what every kind of them is given, and says things by.
 */
@Directive()
export abstract class InsightAnswer<T> {

    @Input() answer: T;

    // what it is the answer to
    @Input() asked: InsightQuery;

    @Input() source: InsightCatalog;

    types = InsightType;

    fill = fill;

    constructor(protected i18n: I18NService) {
    }

    say(key: string, values: Record<string, unknown> = {}): string {
        return fill(this.i18n.fanyi("insight." + key), values);
    }

    event(code: string): string {
        return this.source.events.find(it => it.code === code)?.name ?? code;
    }

    property(code: string, of: InsightItem[] = this.source.properties): string {
        return of?.find(it => it.code === code)?.name ?? code;
    }

    // what a property holds, in words
    held(value: string | number | boolean | null): string {
        if (value === null || value === undefined || value === "") return this.say("unknown");
        return typeof value === "boolean" ? this.i18n.fanyi(value ? "designer.bool.true" : "designer.bool.false") : String(value);
    }

    // a group of a split, by the value it has of the property split by
    grouped(value: string | number | boolean | null): string {
        const {group, groupOfUser} = this.asked, type = (groupOfUser ? this.source.attributes : this.source.properties)?.find(it => it.code === group)?.type;
        // a database without booleans says 1 and 0
        return this.held(type === PropertyType.BOOL && value !== null ? ["true", "1"].includes(String(value)) : value);
    }

    get split(): string {
        const {group, groupOfUser} = this.asked;
        return this.property(group, groupOfUser ? this.source.attributes : this.source.properties);
    }

    // the same in every answer to the same question
    idOf({part, name}: InsightGroup<unknown>): string {
        return JSON.stringify([part, name]);
    }

    called({part, name}: InsightGroup<unknown>): string {
        return part === InsightPart.ALL ? this.say("everybody") : part === InsightPart.OTHERS ? this.say("other") : this.grouped(name);
    }

    // of the groups big enough to be compared, those known by a value
    protected compared<T extends { group: InsightGroup<unknown>, users: number }>(rows: T[]): T[] {
        const big = rows.filter(({group, users}) => group.part === InsightPart.ONE && group.name !== null && users >= FEW);
        return big.length > 1 ? big : [];
    }

    // which has the most and which the least of a share
    protected ends(rows: { group: InsightGroup<unknown>, users: number, share: number | null }[]): string {
        const [least, ...more] = this.compared(rows).filter(it => it.share !== null).sort((a, b) => a.share - b.share), most = more[more.length - 1];
        return most ? this.say("ends", {most: this.called(most.group), high: this.percent(most.share), least: this.called(least.group), low: this.percent(least.share)}) : "";
    }

    percent(share: number | null): string {
        return share === null ? "–" : this.number(share * 100, 1) + "%";
    }

    number(value: number, digits = 0): string {
        return value.toLocaleString(undefined, {maximumFractionDigits: digits});
    }

    // to the second, in the two largest units
    took(millis: number): string {
        const at = Math.max(0, CLOCK.findIndex(([, size]) => millis >= size)), say = (unit: string, value: number) => new Intl.NumberFormat(this.i18n.currentLang, {style: "unit", unit, unitDisplay: "short"}).format(value);
        if (millis < 1000) return say("second", +(millis / 1000).toFixed(1));
        const [unit, size] = CLOCK[at], rest = CLOCK[at + 1], left = rest && Math.floor(millis % size / rest[1]);
        return [say(unit, Math.floor(millis / size)), ...left ? [say(rest[0], left)] : []].join(" ");
    }

    span(millis: number): string {
        const [unit, size] = UNITS.find(([, size]) => millis >= size) ?? UNITS[UNITS.length - 1];
        return `${this.number(millis / size, 1)} ${this.say("unit." + unit)}`;
    }

}
