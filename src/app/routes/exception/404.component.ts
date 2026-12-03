import {Component, Inject} from '@angular/core';
import {NzModalService} from "ng-zorro-antd/modal";

@Component({
    standalone: false,
    selector: 'exception-404',
    template: `
        <erupt-exception status="404"/>`,
})
export class Exception404Component {
    constructor(@Inject(NzModalService) private modal: NzModalService) {
        modal.closeAll();
    }
}
