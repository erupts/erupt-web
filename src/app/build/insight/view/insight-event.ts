import {Component, EventEmitter, Input, OnChanges, Output} from "@angular/core";
import {I18NService} from "@core";
import {InsightCatalog, InsightItem, InsightStep} from "../model/insight.model";
import {fill} from "./insight-rules";

/**
 * The behavior of a step, or of a condition on people, chosen among those of the source by group; or several
 * of them (picked), any of which will do. Those that never have the property needed are greyed at the end.
 */
@Component({
    selector: "insight-event",
    standalone: false,
    template: `
      <nz-select [ngModel]="picked ?? step.event" (ngModelChange)="pick($event)" [nzMode]="picked ? 'multiple' : 'default'" [nzMaxMultipleCount]="most" nzShowSearch [nzDisabled]="!groups" [nzPlaceHolder]="hint | translate" [nzDropdownMatchSelectWidth]="false">
        @for (group of groups; track group.name) {
          @if (group.name) {
            <nz-option-group [nzLabel]="group.name">
              @for (event of group.events; track event.code) {
                <nz-option nzCustomContent [nzValue]="event.code" [nzLabel]="event.name"><span [class.dim]="group.dim">{{ event.name }}</span></nz-option>
              }
            </nz-option-group>
          } @else {
            @for (event of group.events; track event.code) {
              <nz-option [nzValue]="event.code" [nzLabel]="event.name"></nz-option>
            }
          }
        }
      </nz-select>`,
    styles: [`:host { display: block; min-width: 0; } nz-select { width: 100%; } .dim { opacity: .45; }`]
})
export class InsightEvent implements OnChanges {

    @Input() step: InsightStep;

    // codes, at most this many
    @Input() picked: string[];

    @Input() most = Infinity;

    @Output() pickedChange = new EventEmitter<string[]>();

    @Input() hint = "insight.event";

    @Input() source: InsightCatalog;

    // the code of a property of events
    @Input() needs: string;

    groups: { name: string, dim?: boolean, events: InsightItem[] }[];

    constructor(private i18n: I18NService) {
    }

    ngOnChanges() {
        const lacks = (it: InsightItem) => !!this.needs && !!it.without?.includes(this.needs), all = this.source?.events ?? [], events = all.filter(it => !lacks(it));
        this.groups = this.source && [...[...new Set(events.map(it => it.group || ""))].map(name => ({name, events: events.filter(it => (it.group || "") === name)})),
            ...events.length < all.length ? [{name: fill(this.i18n.fanyi("insight.lacks"), {name: this.source.properties.find(it => it.code === this.needs)?.name}), dim: true, events: all.filter(lacks)}] : []];
    }

    pick(chosen: any) {
        this.picked ? this.pickedChange.emit(chosen) : this.step.event = chosen;
    }

}
