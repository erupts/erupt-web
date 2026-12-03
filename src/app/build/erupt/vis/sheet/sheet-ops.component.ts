import {Component, EventEmitter, Input, Output} from "@angular/core";
import {STColumnButton} from "@shared/component/st";

// what the buttons of a row read of it
export interface SheetOpsRow {
    pk: any;
    item?: any;
    dirty: boolean;
    saving: boolean;
}

/**
 * The buttons of one row of the sheet. A component of its own, because an icon checks the whole
 * view it is declared in once its drawing has arrived: declared in the sheet, every icon of every
 * row would check every row again, which is what made a page of rows slow to appear.
 */
@Component({
    standalone: false,
    selector: "sheet-ops",
    templateUrl: "./sheet-ops.component.html",
    styleUrls: ["./sheet-ops.component.less"]
})
export class SheetOpsComponent {

    @Input() row: SheetOpsRow;

    // the buttons of the table's operation column, drawn here as they are there
    @Input() buttons: STColumnButton[] = [];

    // the user may change the row
    @Input() editable: boolean = false;

    // the pointer came to the buttons: from then on they act (see the template)
    armed: boolean = false;

    @Output() save = new EventEmitter<void>();

    @Output() revert = new EventEmitter<void>();

    @Output() discard = new EventEmitter<void>();

    // whether a button of the table applies to the row; like the table, it reads the row of the list
    enabled(button: STColumnButton, row: SheetOpsRow): boolean {
        return !button.iif || !!button.iif(row.item, button, null);
    }

    hidden(button: STColumnButton, row: SheetOpsRow): boolean {
        return button.iifBehavior !== "disabled" && !this.enabled(button, row);
    }

    // a button states its icon, label and class outright or per row
    icon(button: STColumnButton, row: SheetOpsRow): { type: string, theme?: any, twoToneColor?: string } {
        const icon = typeof button.icon === "function" ? button.icon(row.item, button) : button.icon;
        return typeof icon === "string" ? {type: icon} : <any>icon;
    }

    text(button: STColumnButton, row: SheetOpsRow): string {
        return (typeof button.text === "function" ? button.text(row.item, button) : button.text) || "";
    }

    className(button: STColumnButton, row: SheetOpsRow): string {
        return (typeof button.className === "function" ? (<Function>button.className)(row.item, button) : button.className) || "";
    }

    // the question a button asks before it acts (delete)
    pop(button: STColumnButton): string {
        return typeof button.pop === "string" ? button.pop : null;
    }

    press(button: STColumnButton, row: SheetOpsRow) {
        if (this.enabled(button, row)) {
            (<Function>button.click)(row.item, null, null);
        }
    }

}
