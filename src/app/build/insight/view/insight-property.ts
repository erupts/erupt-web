import {Component, DoCheck, EventEmitter, Input, Output} from "@angular/core";
import {I18NService} from "@core";
import {InsightCatalog, InsightItem} from "../model/insight.model";
import {fill} from "./insight-rules";

// a property to choose; ofUser: it is one of the user table
export interface InsightPicked {
    code: string;
    ofUser: boolean;
}

/**
 * A property of an event source, chosen among those of people, those the behaviors in question have and, greyed at the
 * end, those the last scan found nothing of in them: it may be out of date, so they can still be chosen.
 */
@Component({
    selector: "insight-property",
    standalone: false,
    template: `
      <nz-select [ngModel]="chosen" (ngModelChange)="picked.emit($event)" nzShowSearch [nzAllowClear]="clear" [nzPlaceHolder]="hint | translate" [nzDropdownMatchSelectWidth]="false">
        @for (group of groups; track group.name) {
          <nz-option-group [nzLabel]="groups.length > 1 || group.dim ? group.name : null">
            @for (it of group.items; track it.code) {
              <nz-option nzCustomContent [nzValue]="it" [nzLabel]="it.name"><span [class.dim]="group.dim">{{ it.name }}</span></nz-option>
            }
          </nz-option-group>
        }
      </nz-select>`,
    styles: [`:host { display: block; min-width: 0; } nz-select { width: 100%; } .dim { opacity: .45; }`]
})
export class InsightProperty implements DoCheck {

    @Input() code: string;

    @Input() ofUser = false;

    // those of events, and those of people where they may be chosen
    @Input() items: InsightItem[];

    @Input() attributes: InsightItem[];

    @Input() source: InsightCatalog;

    // the behaviors in question: one that has it is enough
    @Input() events: string[] = [];

    @Input() clear = false;

    @Input() hint = "insight.property";

    // null for none
    @Output() picked = new EventEmitter<InsightPicked>();

    groups: { name: string, dim: boolean, items: (InsightPicked & { name: string })[] }[] = [];

    private made: unknown[] = [];

    constructor(private i18n: I18NService) {
    }

    ngDoCheck() {
        const made = [this.items, this.attributes, this.source, this.events.join("\n")];
        if (made.every((it, i) => it === this.made[i])) return;
        this.made = made;
        const events = (this.source?.events ?? []).filter(it => this.events.includes(it.code)), missing = (code: string) => events.length > 0 && events.every(it => it.without?.includes(code));
        const say = (one: string, many: string) => fill(this.i18n.fanyi("insight." + (events.length > 1 ? many : one)), {name: events[0]?.name});
        const of = (items: InsightItem[], ofUser = false) => (items ?? []).map(({code, name}) => ({code, name, ofUser}));
        this.groups = [
            {name: this.i18n.fanyi("insight.attribute"), dim: false, items: of(this.attributes, true)},
            {name: events.length ? say("had_by", "had_by_any") : this.i18n.fanyi("insight.had"), dim: false, items: of(this.items.filter(it => !missing(it.code)))},
            {name: say("lacked_by", "lacked_by_all"), dim: true, items: of(this.items.filter(it => missing(it.code)))}
        ].filter(it => it.items.length);
    }

    get chosen(): InsightPicked {
        return this.groups.flatMap(it => it.items).find(it => it.code === this.code && it.ofUser === !!this.ofUser) ?? null;
    }

}
