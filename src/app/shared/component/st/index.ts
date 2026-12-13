import {NgModule} from "@angular/core";
import {STWidgetHostDirective} from "./st-widget";
import {STComponent} from "./st.component";

export * from "./st.interfaces";
export {STComponent, ST_FILL, ST_FIT} from "./st.component";
export {localColumnStore} from "./st-column-state";
export {titleTextWidth} from "./st-column-source";
export {STWidgetRegistry} from "./st-widget";

const COMPONENTS = [STComponent, STWidgetHostDirective];

@NgModule({
    imports: COMPONENTS,
    exports: COMPONENTS
})
export class STModule {
}
