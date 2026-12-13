import {NgModule} from '@angular/core';
import {RouterModule, Routes} from '@angular/router';
import {DesignerComponent} from "./designer.component";

const routes: Routes = [
    {path: "", component: DesignerComponent},
    // extend mode: fields added to a code model
    {path: "extend/:erupt", component: DesignerComponent, data: {extend: true}},
    {path: ":className", component: DesignerComponent}
];

@NgModule({
    imports: [RouterModule.forChild(routes)],
    exports: [RouterModule]
})
export class DesignerRoutingModule {
}
