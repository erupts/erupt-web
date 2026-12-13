import {NgModule} from '@angular/core';
import {RouterModule, Routes} from '@angular/router';
import {TreeComponent} from "./view/tree/tree.component";
import {TableViewComponent} from "./view/table-view/table-view.component";
import {FormViewComponent} from "./view/form-view/form-view.component";
import {ScopeGateComponent} from "./view/scope-gate/scope-gate.component";
import {scopeGuard} from "./view/scope-gate/scope.guard";
import {TabsPageComponent} from "./view/tabs-page/tabs-page.component";


// a sheet holding rows not saved yet asks before it is left
const leaveTable = (component: TableViewComponent) => component.canLeave();

const routes: Routes = [
    {path: "table/:name", component: TableViewComponent, canActivate: [scopeGuard], canDeactivate: [leaveTable]},
    // the table page with the sheet as its one view
    {
        path: "sheet/:name", component: TableViewComponent, canActivate: [scopeGuard], canDeactivate: [leaveTable],
        data: {sheet: true}
    },
    {path: "tree/:name", component: TreeComponent, canActivate: [scopeGuard]},
    {
        path: "form/:name", component: FormViewComponent, canActivate: [scopeGuard],
        canDeactivate: [(component: FormViewComponent) => component.canLeave()]
    },
    // a tabs menu: its child menus as tabs
    {path: "tabs/:code", component: TabsPageComponent},
    // stands in for a model page whose scope has no pick yet; never kept as a reuse tab
    {path: "scope/:scope", component: ScopeGateComponent, data: {reuse: false}}
];

@NgModule({
    imports: [RouterModule.forChild(routes)],
    exports: [RouterModule]
})
export class EruptRoutingModule {
}
