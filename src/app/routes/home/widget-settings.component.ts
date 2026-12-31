import {Component, EventEmitter, Input, OnInit, Output, Type} from "@angular/core";
import {DataConfig, DataFilter, fits, HUES, painted, Placed, sizeOf, Widget, WidgetHue, WidgetKind} from "@shared/model/widget.model";
import {HomeShell} from "./home-shell.service";

// what sets up the inside of a tile: the inputs of a form live in the erupt module, loaded with the first of them
const FORM = () => Promise.all([import("../../build/erupt/erupt.module"), import("../../build/erupt/components/widget-form/widget-form.component")])
    .then(([m, c]) => ({module: m.EruptModule as Type<unknown>, form: c.WidgetFormComponent as Type<unknown>}));

// the sizes offered by name, on the grid of 24 columns
const SIZES: { name: string, cols: number, rows: number }[] = [
    {name: "home.widget.size.s", cols: 6, rows: 2}, {name: "home.widget.size.m", cols: 8, rows: 5}, {name: "home.widget.size.l", cols: 16, rows: 5}];

// seconds between reloads the backend takes (EruptBoardService.REFRESH)
const REFRESH = [0, 30, 60, 300];

/**
 * What one tile is set up with. Every change is on the page at once, and is kept or dropped with the page.
 */
@Component({
    selector: "widget-settings",
    standalone: false,
    templateUrl: "./widget-settings.component.html",
    styleUrl: "./widget-settings.component.less"
})
export class WidgetSettingsComponent implements OnInit {

    @Input() widget: Widget;

    @Input() tile: Placed;

    // the name the tile gives itself
    @Input() auto: string;

    @Input() alter: (change: Partial<Placed>) => void;

    // not named copy, nor the list's lifted drag: the browser's own events of those names bubble up here too
    @Output() doubled = new EventEmitter<void>();

    @Output() remove = new EventEmitter<void>();

    @Output() closed = new EventEmitter<void>();

    lazy: { module: Type<unknown>, form: Type<unknown> };

    loading = false;

    refreshes = REFRESH;

    painted = painted;

    colors = HUES;

    hues = Object.values(WidgetHue);

    inputs: { [name: string]: unknown };

    // set up with a condition this user may not use: what it asks was not sent, so it is not theirs to change
    denied = false;

    constructor(public home: HomeShell) {
    }

    ngOnInit() {
        this.denied = this.widget.kind === WidgetKind.DATA && !!(this.tile.config as DataConfig)?.filters?.some((it: DataFilter) => it.denied);
        const alter = this.alter;
        this.inputs = {widget: this.widget, config: this.tile.config, changed: (config: unknown) => alter({config})};
        this.loading = (this.widget.kind === WidgetKind.DATA || !!this.widget.form) && !this.denied;
        this.loading && FORM().then(it => this.lazy = it);
    }

    // none when the tile has a shape of its own, which no name fits
    get named() {
        const size = sizeOf(this.widget, this.tile.config), named = SIZES.map(it => ({...it, off: !fits(size, it.cols, it.rows)}));
        return named.every(it => it.off) ? [] : named;
    }

    get refresh(): number {
        const seconds = this.tile.refresh ?? this.widget.refresh;
        return REFRESH.find(it => it >= seconds) ?? REFRESH[REFRESH.length - 1];
    }

}
