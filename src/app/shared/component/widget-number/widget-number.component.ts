import {Component, Input} from "@angular/core";
import {HUES, WidgetHue} from "@shared/model/widget.model";

/**
 * A number of a workbench: its name, the number itself (the content), what is said of it, and on the right the share
 * it is or the icon it is known by.
 */
@Component({
    standalone: false,
    selector: "widget-number",
    templateUrl: "./widget-number.component.html",
    styleUrl: "./widget-number.component.less"
})
export class WidgetNumberComponent {

    hues = HUES;

    @Input() name: string;

    // how it moved, said before the note
    @Input() move: string;

    @Input() note: string;

    // the note is to be looked into
    @Input() warn = false;

    // the number is said in words
    @Input() words = false;

    // 0-100, drawn as a ring in place of the icon
    @Input() percent: number;

    @Input() icon: string;

    @Input() hue: WidgetHue;

}
