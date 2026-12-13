import {Component, inject, input} from "@angular/core";
import {RouterLink} from "@angular/router";
import {NzButtonModule} from "ng-zorro-antd/button";
import {NzResultModule} from "ng-zorro-antd/result";
import {I18NService} from "@core";

/**
 * The page a failed navigation lands on: the status with what it means, an optional message from
 * whoever sent the user here, and the way back home.
 */
@Component({
    selector: "erupt-exception",
    imports: [NzResultModule, NzButtonModule, RouterLink],
    template: `
        <nz-result [nzStatus]="status()" [nzTitle]="status()" [nzSubTitle]="i18n.fanyi('exception.' + status())">
            @if (message()) {
                <div nz-result-content>{{ message() }}</div>
            }
            <div nz-result-extra>
                <a nz-button nzType="primary" routerLink="/">{{ i18n.fanyi('exception.back_home') }}</a>
            </div>
        </nz-result>
    `,
    styles: `:host {
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 700px;
        height: 80%;
    }`
})
export class ExceptionComponent {

    status = input.required<"403" | "404" | "500">();

    message = input<string>();

    protected i18n = inject(I18NService);

}
