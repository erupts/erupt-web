import {Component, Inject} from '@angular/core';
import {NzModalService} from "ng-zorro-antd/modal";

@Component({
    standalone: false,
    selector: 'exception-403',
    template: `
        <erupt-exception status="403"/>`,
})
export class Exception403Component {
    constructor(@Inject(NzModalService) private modal: NzModalService) {
        modal.closeAll();
    }
}
