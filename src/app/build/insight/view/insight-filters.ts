import {Component, Input} from "@angular/core";
import {CubeFilter, CubeOperator} from "../../cube/model/cube-query.model";
import {InsightCatalog, InsightItem, PropertyType} from "../model/insight.model";
import {listed, OPERATORS, valued} from "./insight-rules";

/**
 * Conditions on the properties of events: of one step's own (own), or of every step's.
 */
@Component({
    selector: "insight-filters",
    standalone: false,
    templateUrl: "./insight-filters.html",
    styleUrl: "./insight-filters.less"
})
export class InsightFilters {

    @Input() filters: CubeFilter[];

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

    @Input() set properties(items: InsightItem[]) {
        this.items = (items ?? []).filter(it => OPERATORS[it.type].length);
    }

    typeOf(filter: CubeFilter): PropertyType {
        return this.items.find(it => it.code === filter.field)?.type;
    }

    operators(filter: CubeFilter): [CubeOperator, string][] {
        return OPERATORS[this.typeOf(filter)] ?? [];
    }

    // another property: the first condition its type can be asked, and no value of the old one's type
    refilter(filter: CubeFilter) {
        filter.operator = this.operators(filter)[0]?.[0];
        filter.value = this.typeOf(filter) === PropertyType.BOOL ? true : null;
        this.compare(filter);
    }

    // between several values and one
    compare(filter: CubeFilter) {
        if (listed(filter) !== Array.isArray(filter.value)) filter.value = listed(filter) ? [] : filter.value?.length != null ? null : filter.value;
    }

}
