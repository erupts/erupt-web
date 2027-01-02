import {Component, Input, OnDestroy} from "@angular/core";
import {Subscription} from "rxjs";
import {finalize} from "rxjs/operators";
import {CubeFilter} from "../../cube/model/cube-query.model";
import {InsightApiService} from "../service/insight-api.service";

/**
 * The texts a property is asked for: chosen from those it often holds, or typed.
 */
@Component({
    selector: "insight-values",
    standalone: false,
    template: `
      <nz-select [(ngModel)]="filter.value" nzMode="tags" (nzOpenChange)="load($event)" [nzPlaceHolder]="'insight.choose_or_type' | translate" [nzDropdownMatchSelectWidth]="false"
                 [nzNotFoundContent]="state" [nzDropdownRender]="filter.value?.length && !values.length ? state : null">
        @for (value of values; track value) {
          <nz-option [nzValue]="value" [nzLabel]="value"></nz-option>
        }
      </nz-select>
      <ng-template #state>
        <div class="state" role="status">
          @if (loading) {
            <i nz-icon nzType="loading"></i>{{ 'insight.values_loading' | translate }}
          } @else {
            {{ (failed ? 'insight.values_failed' : 'insight.values_none') | translate }}
            @if (failed) {
              <div>{{ why }}</div>
            }
          }
        </div>
      </ng-template>`,
    styles: `
      :host { display: block; }
      nz-select { width: 100%; }
      .state { padding: 6px 12px; font-size: 12px; color: var(--erupt-text-secondary, rgba(0, 0, 0, .65)); }
      i { margin-right: 6px; }`
})
export class InsightValues implements OnDestroy {

    @Input() filter: CubeFilter;

    // the event source's id
    @Input() source: number;

    // whether the property is of the user table
    @Input() ofUser = false;

    values: string[] = [];

    loading = false;

    failed = false;

    why: string;

    // the property the values are of
    private of: string;

    private asking: Subscription;

    constructor(private api: InsightApiService) {
    }

    // asked for each time they are looked at: the backend remembers them for a while
    load(open: boolean) {
        if (!open) return;
        const {field} = this.filter, of = this.ofUser + field;
        if (this.of !== of) this.values = [];
        this.of = of;
        this.asking?.unsubscribe();
        this.loading = true;
        this.failed = false;
        this.asking = this.api.values(this.source, field, this.ofUser).pipe(finalize(() => this.loading = false)).subscribe({
            next: ({data}) => this.values = data,
            error: err => {
                this.failed = true;
                this.why = err.error?.message;
            }
        });
    }

    ngOnDestroy() {
        this.asking?.unsubscribe();
    }

}
