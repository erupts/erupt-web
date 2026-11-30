import {Directive, ElementRef, Input, OnDestroy, OnInit} from "@angular/core";
import {SubRow} from "../../util/sub-row.util";
import {RowGridComponent} from "./row-grid.component";

/**
 * Puts a row of the grid under the grid's watch, which tells its host when the row comes near
 * the viewport and when it leaves again, so a long list only pays for the rows being looked at.
 */
@Directive({
    standalone: false,
    selector: "[eruptSeen]"
})
export class SeenDirective implements OnInit, OnDestroy {

    @Input("eruptSeen") row: SubRow;

    constructor(private element: ElementRef<HTMLElement>, private grid: RowGridComponent) {
    }

    ngOnInit() {
        this.grid.watch(this.element.nativeElement, this.row);
    }

    ngOnDestroy() {
        this.grid.unwatch(this.element.nativeElement);
    }

}
