import {Component, EventEmitter, inject, Input, Output} from "@angular/core";
import {InsightPick} from "../model/insight.model";
import {InsightCrowds} from "./insight-crowds";

/**
 * A number of people that leads to who they are.
 */
@Component({
    selector: "insight-count",
    standalone: false,
    template: `
      @if (crowds && users && (pick || on)) {
        <button type="button" [title]="'insight.who' | translate" (click)="pick ? crowds.see({users, title: name, pick}) : see.emit()">{{ text ?? (users | number) }}</button>
      } @else {
        {{ text ?? (users | number) }}
      }`,
    styleUrl: "./insight-count.less"
})
export class InsightCount {

    @Input() users: number;

    // who they are, in words
    @Input() name: string;

    @Input() pick: InsightPick;

    // without a pick: whether somebody shows them when asked to
    @Input() on = false;

    @Output() see = new EventEmitter<void>();

    // the number said another way
    @Input() text: string;

    crowds = inject(InsightCrowds, {optional: true});

}
