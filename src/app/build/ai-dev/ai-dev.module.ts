import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {SharedModule} from '@shared/shared.module';
import {NzAutocompleteModule} from "ng-zorro-antd/auto-complete";
import {NzStatisticModule} from "ng-zorro-antd/statistic";
import {AiDevRoutingModule} from './ai-dev-routing.module';
import {PoolListComponent} from './view/pool-list/pool-list.component';
import {PoolDetailComponent} from './view/pool-detail/pool-detail.component';
import {AdMarkdownComponent} from './view/markdown/ad-markdown.component';
import {AdCliLogoComponent} from './view/cli-logo/ad-cli-logo.component';
import {NzTimelineModule} from 'ng-zorro-antd/timeline';

@NgModule({
    declarations: [PoolListComponent, PoolDetailComponent, AdMarkdownComponent, AdCliLogoComponent],
    imports: [
        CommonModule,
        FormsModule,
        SharedModule,
        NzAutocompleteModule,
        NzStatisticModule,
        NzTimelineModule,
        AiDevRoutingModule
    ]
})
export class AiDevModule {
}
