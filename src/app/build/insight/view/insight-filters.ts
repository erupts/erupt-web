import {Component, Input} from "@angular/core";
import {CubeOperator} from "../../cube/model/cube-query.model";
import {InsightCatalog, InsightFilter, InsightItem, PropertyType} from "../model/insight.model";
import {listed, OPERATORS, valued} from "./insight-rules";

/**
 * Conditions on the properties of events, and on those of who did them: of one step's own (own), or of every step's.
 */
@Component({
    selector: "insight-filters",
    standalone: false,
    templateUrl: "./insight-filters.html",
    styleUrl: "./insight-filters.less"
})
export class InsightFilters {

    @Input() filters: InsightFilter[];

    // the event source's id
    @Input() source: number;

    // what it offers, and the behaviors the conditions are on: their properties come first
    @Input() catalog: InsightCatalog;

    @Input() events: string[] = [];

    @Input() own = false;

    // the conditions on a line of their own each, side by side parts
    @Input() inline = false;

    property = PropertyType;

    valued = valued;

    listed = listed;

    items: InsightItem[] = [];

    // those of people, where they may be asked
    @Input() attributes: InsightItem[] = [];

    @Input() set properties(items: InsightItem[]) {
        this.items = (items ?? []).filter(it => OPERATORS[it.type].length);
    }

    typeOf(filter: InsightFilter): PropertyType {
        return (filter.ofUser ? this.attributes : this.items).find(it => it.code === filter.field)?.type;
    }

    operators(filter: InsightFilter): [CubeOperator, string][] {
        return OPERATORS[this.typeOf(filter)] ?? [];
    }

    // another property: the first condition its type can be asked, and no value of the old one's type
    refilter(filter: InsightFilter) {
        filter.operator = this.operators(filter)[0]?.[0];
        filter.value = this.typeOf(filter) === PropertyType.BOOL ? true : null;
        this.compare(filter);
    }

    // between several values and one
    compare(filter: InsightFilter) {
        if (listed(filter) !== Array.isArray(filter.value)) filter.value = listed(filter) ? [] : filter.value?.length != null ? null : filter.value;
    }

}
