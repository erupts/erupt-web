import {Directive, ElementRef, Input, NgZone, OnChanges, OnDestroy, OnInit} from "@angular/core";
import {SubRow} from "../../util/sub-row.util";
import {EditTypeComponent} from "../edit-type/edit-type.component";
import {RowGridComponent} from "./row-grid.component";

/**
 * Puts a row of the grid under the grid's watch, which tells its host when the row comes near
 * the viewport and when it leaves again, so a long list only pays for the rows being looked at.
 * It sits on the mark of the row, and what is watched is the row of the table the mark is in.
 */
@Directive({
    standalone: false,
    selector: "[eruptSeen]"
})
export class SeenDirective implements OnInit, OnDestroy {

    @Input("eruptSeen") row: SubRow;

    private watched: Element;

    constructor(private element: ElementRef<HTMLElement>, private grid: RowGridComponent) {
    }

    ngOnInit() {
        this.watched = this.element.nativeElement.closest("tr") ?? this.element.nativeElement;
        this.grid.watch(this.watched, this.row);
    }

    ngOnDestroy() {
        this.grid.unwatch(this.watched);
    }

}

/**
 * Hands the edit form of a row to the grid, whose cells stamp the form's field renderer: the form
 * stands outside the table, so a cell finds it by its row.
 */
@Directive({
    standalone: false,
    selector: "erupt-edit-type[eruptRowForm]"
})
export class RowFormDirective implements OnInit, OnDestroy {

    @Input("eruptRowForm") row: SubRow;

    constructor(private form: EditTypeComponent, private grid: RowGridComponent) {
    }

    ngOnInit() {
        this.grid.forms.set(this.row, this.form);
        this.grid.settle();
    }

    ngOnDestroy() {
        if (this.grid.forms.get(this.row) === this.form) {
            this.grid.forms.delete(this.row);
        }
    }

}

/**
 * Puts classes on the row or the cell of the table an element of a cell template stands in. The
 * table draws its rows and cells itself, so what a row or a cell is at the moment (in focus,
 * checked, read only) is told to it from inside. A class on the row itself costs the browser far
 * less than a rule that asks every row what it holds (`:has`), which it answers anew for the
 * whole table whenever anything in it changes.
 */
@Directive({
    standalone: false,
    selector: "[eruptMarks]"
})
export class MarksDirective implements OnChanges, OnDestroy {

    // the classes, separated by spaces
    @Input("eruptMarks") marks: string;

    // what they are put on: the closest element of this kind
    @Input() eruptMarksOn: "tr" | "td" = "tr";

    private target: Element;

    private put: string[] = [];

    constructor(private element: ElementRef<HTMLElement>) {
    }

    ngOnChanges() {
        this.target ??= this.element.nativeElement.closest(this.eruptMarksOn);
        const next = (this.marks || "").split(" ").filter(mark => !!mark);
        this.target?.classList.remove(...this.put.filter(mark => !next.includes(mark)));
        this.target?.classList.add(...next);
        this.put = next;
    }

    ngOnDestroy() {
        this.target?.classList.remove(...this.put);
    }

}

/**
 * Marks the cell a control has just been put in. A control moves into its state with a transition
 * (a switch slides on, a border fades in), which for a row that turns from text into controls
 * under the pointer reads as the row being slow; the styles switch transitions off while the mark
 * is there, and the control is simply in its state.
 */
@Directive({
    standalone: false,
    selector: "[eruptFresh]"
})
export class FreshDirective implements OnInit, OnDestroy {

    private static readonly MARK = "row-grid-fresh";

    private cell: Element;

    private timer: any;

    constructor(private element: ElementRef<HTMLElement>, private zone: NgZone) {
    }

    ngOnInit() {
        this.cell = this.element.nativeElement.closest("td");
        this.cell?.classList.add(FreshDirective.MARK);
        // nothing of the page changes when the mark goes: no check for it
        this.zone.runOutsideAngular(() => this.timer = setTimeout(() => this.cell?.classList.remove(FreshDirective.MARK), 300));
    }

    ngOnDestroy() {
        clearTimeout(this.timer);
        this.cell?.classList.remove(FreshDirective.MARK);
    }

}
