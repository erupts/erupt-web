/* eslint-disable import/order */
/* eslint-disable import/no-duplicates */
// #region Http Interceptors
import {
    HTTP_INTERCEPTORS,
    HttpClientModule,
    HttpEvent,
    HttpHandler,
    HttpInterceptor,
    HttpRequest
} from '@angular/common/http';
import {APP_INITIALIZER, Injectable, NgModule, provideZoneChangeDetection} from '@angular/core';
import {Observable} from 'rxjs';
import {BrowserModule} from '@angular/platform-browser';
import {BrowserAnimationsModule} from '@angular/platform-browser/animations';
import {authSimpleInterceptor} from '@delon/auth';
import {ShareTokenInterceptor} from './core/net/share-token.interceptor';

import {DefaultInterceptor, I18NService, StartupService} from '@core';
// register angular
import {BidiModule} from '@angular/cdk/bidi';
import {AppComponent} from './app.component';
import {CoreModule} from './core/core.module';
import {GlobalConfigModule} from './global-config.module';
import {LayoutModule} from './layout/layout.module';
import {RoutesModule} from './routes/routes.module';
import {SharedModule} from '@shared/shared.module';
import {AppRoutingModule} from "./app-routing.module";
import {NzConfig, provideNzConfig} from 'ng-zorro-antd/core/config';
import {WindowModel} from "@shared/model/window.model";

// #region global third module

const ngZorroConfig: NzConfig = {
    theme: WindowModel.theme
};

// Angular 17: SimpleInterceptor has been changed to the functional interceptor authSimpleInterceptor
// Create a wrapper class to remain compatible with the existing class-based interceptor approach
@Injectable()
class AuthSimpleInterceptorWrapper implements HttpInterceptor {
    intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
        return authSimpleInterceptor(req, (r) => {
            return next.handle(r)
        });
    }
}

const INTERCEPTOR_PROVIDES = [
    // first, so a share page's requests are marked anonymous before the auth interceptor sees them
    {provide: HTTP_INTERCEPTORS, useClass: ShareTokenInterceptor, multi: true},
    {provide: HTTP_INTERCEPTORS, useClass: AuthSimpleInterceptorWrapper, multi: true},
    {provide: HTTP_INTERCEPTORS, useClass: DefaultInterceptor, multi: true}
];

// #endregion

export function StartupServiceFactory(startupService: StartupService): Function {
    return () => startupService.load();
}

const APP_INIT_PROVIDES = [
    StartupService,
    {
        provide: APP_INITIALIZER,
        useFactory: StartupServiceFactory,
        deps: [StartupService],
        multi: true
    }
];

// #endregion

@NgModule({
    declarations: [AppComponent],
    exports: [],
    imports: [
        BrowserModule,
        BrowserAnimationsModule,
        HttpClientModule,
        GlobalConfigModule.forRoot(),
        CoreModule,
        SharedModule,
        LayoutModule,
        RoutesModule,
        BidiModule,
        AppRoutingModule
    ],
    providers: [provideZoneChangeDetection({eventCoalescing: true, runCoalescing: true}), ...INTERCEPTOR_PROVIDES, ...APP_INIT_PROVIDES, I18NService, provideNzConfig(ngZorroConfig)],
    bootstrap: [AppComponent]
})
export class AppModule {
}
