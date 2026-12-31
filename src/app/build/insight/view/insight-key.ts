import {Component, inject, Input} from "@angular/core";
import {InsightLooks} from "./insight-looks";
import {fill} from "./insight-rules";

/**
 * The name of a line beside its color: whether it is drawn, and whether the others step back for it.
 */
@Component({
    selector: "insight-key",
    standalone: false,
    template: `
      @if (!bare) {
        <span [title]="!looks.on(id) && looks.full ? fill('insight.most_lines' | translate, {n: looks.most}) : ''">
          <input type="checkbox" [checked]="looks.on(id)" [disabled]="looks.on(id) ? looks.last(id) : looks.full" [style.accent-color]="color"
                 [attr.aria-label]="fill('insight.draw' | translate, {name})" (change)="looks.toggle(id)">
        </span>
      }
      <i [style.background]="color"></i>
      @if (bare) {
        {{ name }}
      } @else {
        <button type="button" [attr.aria-pressed]="looks.focus === id" [title]="'insight.focus' | translate" [disabled]="!looks.on(id) && looks.full" (click)="looks.look(id)">{{ name }}</button>
      }`,
    styles: [`
      :host { display: inline-flex; align-items: center; gap: 8px; max-width: 100%; }
      span { display: inline-flex; }
      input { width: 15px; height: 15px; margin: 0; cursor: pointer; }
      input:disabled, button:disabled { cursor: not-allowed; }
      i { flex: none; width: 14px; height: 4px; }
      button { overflow: hidden; max-width: 220px; padding: 0; font: inherit; color: inherit; text-overflow: ellipsis; white-space: nowrap; background: none; border: 0; cursor: pointer; }
      button[aria-pressed=true] { font-weight: 600; }
      button:hover:not(:disabled) { color: var(--insight-ink); }
    `]
})
export class InsightKey {

    @Input() id: string;

    @Input() name: string;

    // only what the color stands for, nothing to choose
    @Input() bare = false;

    fill = fill;

    looks = inject(InsightLooks);

    get color(): string {
        return this.looks.paint(this.id);
    }

}
