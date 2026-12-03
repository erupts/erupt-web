import {ChangeDetectionStrategy, Component, EventEmitter, Input, Output, ViewEncapsulation} from "@angular/core";
import {FormsModule} from "@angular/forms";
import type {LocaleData} from "@delon/theme";
import {NzDropdownModule} from "ng-zorro-antd/dropdown";
import {NzIconDirective} from "ng-zorro-antd/icon";
import {NzInputDirective} from "ng-zorro-antd/input";
import type {STColumnFilter, STIcon} from "./st.interfaces";

// The filter of a column, behind the icon in its title: a keyword typed in.
@Component({
    selector: "st-filter",
    template: `
        <span class="ant-table-filter-trigger" [class.active]="visible ?? f.default"
              nz-dropdown [nzDropdownMenu]="filterMenu" nzTrigger="click" [nzClickHide]="false"
              [(nzVisible)]="visible" nzOverlayClassName="st__filter-wrap" (click)="$event.stopPropagation()">
            <nz-icon [nzType]="icon.type" [nzTheme]="icon.theme!"/>
        </span>
        <nz-dropdown-menu #filterMenu="nzDropdownMenu">
            <div class="ant-table-filter-dropdown">
                <div class="st__filter-keyword">
                    <input type="text" nz-input [attr.placeholder]="f.placeholder"
                           [(ngModel)]="f.value" (keyup.enter)="confirm()"/>
                </div>
                @if (f.showOPArea) {
                    <div class="ant-table-filter-dropdown-btns">
                        <a class="ant-table-filter-dropdown-link confirm" (click)="confirm()">
                            <span>{{ f.confirmText ?? locale['filterConfirm'] }}</span>
                        </a>
                        <a class="ant-table-filter-dropdown-link clear" (click)="reset()">
                            <span>{{ f.clearText ?? locale['filterReset'] }}</span>
                        </a>
                    </div>
                }
            </div>
        </nz-dropdown-menu>
    `,
    host: {
        "[class.ant-table-filter-trigger-container]": `true`,
        "[class.st__filter]": `true`,
        "[class.ant-table-filter-trigger-container-open]": `visible`
    },
    changeDetection: ChangeDetectionStrategy.OnPush,
    encapsulation: ViewEncapsulation.None,
    imports: [FormsModule, NzDropdownModule, NzIconDirective, NzInputDirective]
})
export class STFilterComponent {
    visible?: boolean = false;
    @Input() locale: LocaleData = {};
    @Input() f!: STColumnFilter;
    // confirmed (true) or cleared (false)
    @Output() readonly handle = new EventEmitter<boolean>();

    get icon(): STIcon {
        return this.f.icon as STIcon;
    }

    confirm(): this {
        this.handle.emit(true);
        return this;
    }

    reset(): this {
        this.handle.emit(false);
        return this;
    }
}
