import {Component, Inject} from '@angular/core';
import {NzModalService} from "ng-zorro-antd/modal";
import {ExceptionComponent} from "./exception.component";

@Component({
    imports: [ExceptionComponent],
    selector: 'exception-403',
    template: `
        <erupt-exception status="403"/>`,
})
export class Exception403Component {
    constructor(@Inject(NzModalService) private modal: NzModalService) {
        modal.closeAll();
    }
}
