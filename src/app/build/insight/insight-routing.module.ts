import {NgModule} from '@angular/core';
import {ActivatedRouteSnapshot, RouterModule, Routes} from '@angular/router';
import {InsightPage} from "./view/insight-page";
import {InsightUser} from "./view/insight-user";
import {InsightType} from "./model/insight.model";

// a route of its own for each kind of analysis: the reuse tabs keep them apart, and leaving one for another asks
const routes: Routes = Object.values(InsightType).map(type => ({
    path: type.toLowerCase(),
    component: InsightPage,
    data: {type},
    canDeactivate: [(component: InsightPage, route: ActivatedRouteSnapshot) => component.canLeave(route)],
}));

// one person of an event source; under the journey, whose menu item and rights it goes by
routes.push({path: `${InsightType.JOURNEY.toLowerCase()}/:source/:user`, component: InsightUser});

@NgModule({
    imports: [RouterModule.forChild(routes)],
    exports: [RouterModule]
})
export class InsightRoutingModule {
}
