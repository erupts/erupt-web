import {Injectable} from "@angular/core";
import {EruptBuildModel} from "../model/erupt-build.model";
import {Scene} from "../model/erupt.enum";

// a sub row opened beside the form it belongs to
export interface SubRowColumn {
    // the row of the grid it was opened from
    row: object;
    build: EruptBuildModel;
    mode: Scene;
    parentEruptName: string;
    // the records it sits in and itself, outermost first: "O-1 › Lines L1"
    trail: string[];
    // writes the column's values back into its row
    apply: () => void;
}

/**
 * The sub rows a record form has open as columns beside it. Provided by the record form, so a
 * grid in it opens a row in the column right of the form the grid sits in, in place of a dialog
 * stacked per level; a grid outside any record form finds none and keeps its dialog.
 */
@Injectable()
export class SubRowColumns {

    columns: SubRowColumn[] = [];

    // set by the record form: closes the columns from index n on, keeping what they hold; false
    // when one of them does not validate, which stays open
    closeFrom: (n: number) => boolean = () => true;

    // set by the record form: told once a column is opened, to bring it into sight
    opened: () => void = () => {};

    /**
     * A row of a grid in the form at depth (0: the record form, n: column n - 1) opens next to it.
     * The columns further right are closed first, keeping their input; the row open already
     * stays as it is.
     */
    open(depth: number, column: SubRowColumn) {
        if (this.columns[depth]?.row === column.row) {
            return;
        }
        if (this.closeFrom(depth)) {
            this.columns.push(column);
            this.opened();
        }
    }

    isOpen(row: object): boolean {
        return this.columns.some(column => column.row === row);
    }

}
