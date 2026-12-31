import {Inject, Injectable, OnDestroy} from "@angular/core";
import {DA_SERVICE_TOKEN, TokenService} from "@delon/auth";
import {Menu, MenuService} from "@delon/theme";
import {Subject, Subscription} from "rxjs";
import {I18NService} from "@core";
import {EruptAppData} from "@shared/model/erupt-app.model";
import {DataConfig, Widget, WidgetKind, WidgetRow} from "@shared/model/widget.model";
import {RecentMenus} from "@shared/util/recent-menu.util";
import {MenuComponent} from "../../layout/erupt/menu/menu.component";

/**
 * What the home page and its tiles take from the shell: the menus the user can open, and a session for the pages they embed.
 */
@Injectable()
export class HomeShell implements OnDestroy {

    leaves: Menu[] = [];

    // the menus arrive after the page on a fresh sign-in, and change with a role
    readonly change = new Subject<void>();

    // the icon of each menu, or of the nearest menu above that has one: leaves seldom do
    private icons = new Map<Menu, string>();

    private menus$: Subscription;

    constructor(menuService: MenuService, private i18n: I18NService, @Inject(DA_SERVICE_TOKEN) private tokenService: TokenService) {
        this.menus$ = menuService.change.subscribe(menus => {
            this.leaves = [];
            this.icons.clear();
            menuService.visit(menus, (it, parent) => {
                this.icons.set(it, it.icon?.["type"] === "class" ? it.icon["value"] : this.icons.get(parent));
                it.link && !it.children?.length && this.leaves.push(it);
            });
            this.change.next();
        });
    }

    // the menu with this value, if the user holds it; a table on none but as one of its views is found by that
    of(value: string): Menu {
        const last = (path: string) => path.split("?")[0].split("/").pop().toLowerCase();
        const found = value ? this.leaves.filter(it => last(it.link) === last(value)) : [];
        return found.find(it => !it.link.includes("?")) ?? found[0];
    }

    // only what the menu still offers: a link the browser kept may be gone by now
    recent(): { menu: Menu, at: number, count?: number }[] {
        return RecentMenus.list().flatMap(it => this.leaves.filter(menu => menu.link === it.link).map(menu => ({...it, menu})));
    }

    // what the user pinned, or else where they go most
    pinned(): Menu[] {
        const keys: string[] = JSON.parse(localStorage.getItem(MenuComponent.FAVORITES_KEY) || "[]");
        const pinned = keys.flatMap(key => this.leaves.filter(menu => (menu.link || menu.text) === key));
        return pinned.length ? pinned : this.recent().filter(it => it.count > 1).sort((a, b) => b.count - a.count).slice(0, 8).map(it => it.menu);
    }

    row(menu: Menu): WidgetRow {
        return {title: menu.text, path: menu.externalLink || menu.link, icon: this.icons.get(menu)};
    }

    // what a number card is known by until its user picks another: a table by its menu, the rest by the widget
    sign(widget: Widget, config: any): string {
        const menu = widget.kind === WidgetKind.DATA && this.of((config as DataConfig)?.erupt);
        return menu && this.icons.get(menu) || widget.icon;
    }

    // The token and language go only to pages this server serves: a widget may embed any
    // address, and the token must never travel to another site.
    frameUrl(url: string): string {
        const target = new URL(url, document.baseURI);
        if (target.origin === location.origin) {
            // the version busts the browser cache of the page and, through this same parameter, of the
            // i18n sheet the page loads; both ship with erupt-web and change only with a release
            target.searchParams.set("v", String(EruptAppData.get().version || EruptAppData.get().hash));
            target.searchParams.set("_token", this.tokenService.get().token);
            target.searchParams.set("_lang", this.i18n.currentLang);
        }
        return target.toString();
    }

    ngOnDestroy() {
        this.menus$.unsubscribe();
    }

}
