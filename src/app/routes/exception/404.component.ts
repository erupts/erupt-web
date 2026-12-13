import {Component, Inject} from '@angular/core';
import {NzModalService} from "ng-zorro-antd/modal";
import {ExceptionComponent} from "./exception.component";

@Component({
    imports: [ExceptionComponent],
    selector: 'exception-404',
    template: `
        <erupt-exception status="404"/>`,
})
export class Exception404Component {
    constructor(@Inject(NzModalService) private modal: NzModalService) {
        modal.closeAll();
    }
}
