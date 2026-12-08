import {Component, Inject} from '@angular/core';
import {Router} from "@angular/router";
import {NzModalService} from "ng-zorro-antd/modal";
import {ExceptionComponent} from "./exception.component";

@Component({
    imports: [ExceptionComponent],
    selector: 'exception-500',
    template: `
        <erupt-exception status="500" [message]="message"/>
    `
})
export class Exception500Component {

    message: string = "";

    constructor(@Inject(NzModalService) private modal: NzModalService, private router: Router) {
        let params = router.getCurrentNavigation().extras.queryParams;
        if (params) {
            this.message = params["message"];
        }
        modal.closeAll();
    }
}
