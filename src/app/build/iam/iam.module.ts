import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {RouterModule} from '@angular/router';
import {SharedModule} from '@shared/shared.module';
import {AccessComponent} from './view/access/access.component';

@NgModule({
    declarations: [AccessComponent],
    imports: [
        CommonModule,
        FormsModule,
        SharedModule,
        RouterModule.forChild([{path: 'access', component: AccessComponent}])
    ]
})
export class IamModule {
}
