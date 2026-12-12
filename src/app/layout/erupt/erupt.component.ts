import {applyPageFilter} from "@shared/util/theme.util";
import {
    AfterViewInit,
    Component,
    ElementRef,
    Inject,
    inject,
    OnDestroy,
    OnInit,
    Optional,
    Renderer2,
    ViewChild,
    ViewContainerRef
} from "@angular/core";
import {ScopeService} from "@shared/service/scope.service";
import {IframeManagerService} from "@shared/service/iframe-manager.service";
import {StatusService} from "@shared/service/status.service";
import {DOCUMENT} from "@angular/common";
import {NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router} from "@angular/router";

import {forkJoin, Observable, of, Subscription} from "rxjs";
import {catchError, map, tap} from "rxjs/operators";
import {ScrollService, updateHostClass} from "@delon/util";
import {Menu, MenuService, SettingsService} from "@delon/theme";
import {
    ArrowDownOutline,
    BellOutline,
    EllipsisOutline,
    FullscreenExitOutline,
    FullscreenOutline,
    GlobalOutline,
    LockOutline,
    LogoutOutline,
    MenuFoldOutline,
    MenuUnfoldOutline,
    PlusOutline,
    SearchOutline,
    SettingOutline,
    UserOutline
} from "@ant-design/icons-angular/icons";
import {DataService} from "@shared/service/data.service";
import {generateMenuPath} from "@shared/util/erupt.util";
import {RecentMenus} from "@shared/util/recent-menu.util";
import {menuLink, menuSections, MenuTypeEnum, MenuVo, selectedTopMenu, topLevelMenus} from "@shared/model/erupt-menu";
import {I18NService} from "@core";
import {NzMessageService} from "ng-zorro-antd/message";
import {NzModalService} from "ng-zorro-antd/modal";
import {NzIconService} from "ng-zorro-antd/icon";
import {ResetPwdComponent} from "../../routes/reset-pwd/reset-pwd.component";
import {PasskeyComponent} from "../../routes/passkey/passkey.component";
import {PasskeyService} from "@shared/service/passkey.service";
import {ReuseTabService} from "@delon/abc/reuse-tab";
import {EruptAppData} from "@shared/model/erupt-app.model";
import {Userinfo} from "@shared/model/user.model";
import {UtilsService} from "@shared/service/utils.service";
import {SessionService} from "@shared/service/session.service";
import {SocketService} from "@shared/service/socket.service";

// #region icons

const ICONS = [
    MenuFoldOutline,
    MenuUnfoldOutline,
    SearchOutline,
    SettingOutline,
    FullscreenOutline,
    FullscreenExitOutline,
    BellOutline,
    LockOutline,
    PlusOutline,
    UserOutline,
    LogoutOutline,
    EllipsisOutline,
    GlobalOutline,
    ArrowDownOutline
];

// #endregion

@Component({
    standalone: false,
    selector: "layout-erupt",
    templateUrl: "./erupt.component.html",
    preserveWhitespaces: false,
    host: {
        "[class.alain-default]": "true"
    },
    styleUrls: [
        "./erupt.component.less"
    ]
    // animations: [mainPageSwitchTransition]
})
export class LayoutEruptComponent implements OnInit, AfterViewInit, OnDestroy {

    private notify$: Subscription;

    private menuChange$: Subscription;

    isFetching = false;

    nowYear = new Date().getFullYear();

    menu: MenuVo[];

    @ViewChild("settingHost", {read: ViewContainerRef, static: false})
    settingHost: ViewContainerRef;

    @ViewChild("iframeHost", {static: true})
    iframeHost: ElementRef<HTMLElement>;

    nickName: string | null = null;

    // the watermark is painted on a canvas, so its ink cannot follow a CSS variable
    watermarkFont = this.inkOf();

    private theme$ = new MutationObserver(() => this.watermarkFont = this.inkOf());

    private passkeyService = inject(PasskeyService);

    constructor(iconSrv: NzIconService,
                private router: Router,
                scroll: ScrollService,
                _message: NzMessageService,
                public menuSrv: MenuService,
                public settings: SettingsService,
                private el: ElementRef,
                private renderer: Renderer2,
                public settingSrv: SettingsService,
                public data: DataService,
                private settingsService: SettingsService,
                @Inject(NzModalService)
                private modal: NzModalService,
                private socketService: SocketService,
                private i18n: I18NService,
                private utilsService: UtilsService,
                private iframeManager: IframeManagerService,
                private scopeService: ScopeService,
                private statusService: StatusService,
                public session: SessionService,
                @Optional()
                @Inject(ReuseTabService)
                private reuseTabService: ReuseTabService,
                @Inject(DOCUMENT) private doc: any) {
        iconSrv.addIcon(...ICONS);
        // clear tabs left over from a previous session; must run before the initial
        // NavigationEnd, otherwise the first opened tab gets wiped and the bar shows empty
        this.reuseTabService?.clear();
        let fetchTimer: ReturnType<typeof setTimeout> | null = null;
        router.events.subscribe(evt => {
            if (evt instanceof NavigationStart) {
                fetchTimer = setTimeout(() => this.setFetching(true), 300);
            }
            if (evt instanceof NavigationError || evt instanceof NavigationCancel) {
                clearTimeout(fetchTimer);
                this.setFetching(false);
                if (evt instanceof NavigationError) {
                    _message.error(`Unable to load route ${evt.url}, please refresh the page or clear the cache and try again!`, {nzDuration: 1000 * 3});
                }
                return;
            }
            if (!(evt instanceof NavigationEnd)) {
                return;
            }
            const navUrl = (evt as NavigationEnd).urlAfterRedirects || (evt as NavigationEnd).url;
            // remember the menu this navigation landed on (the welcome page lists them)
            const hit = this.menuSrv.find({url: navUrl.split("?")[0], recursive: true});
            if (hit && hit.link && !hit.hide) {
                RecentMenus.push(hit.link, hit.text || '');
            }
            const isManagedRoute = navUrl.startsWith('/site/')
                || navUrl.startsWith('/tpl/');
            if (!isManagedRoute) {
                this.iframeManager.hideAll();
            }
            clearTimeout(fetchTimer);
            setTimeout(() => {
                scroll.scrollToTop();
                this.setFetching(false);
            }, 200);
        });
    }

    /** Route-loading state: local flag, shared flag for the sidebar spinner, and a busy cursor on <html> */
    private setFetching(on: boolean): void {
        this.isFetching = on;
        this.statusService.routeLoading = on;
        if (!on) this.statusService.pendingMenuLink = null;
        this.doc.documentElement.classList.toggle('erupt-route-loading', on);
    }

    private setClass() {
        const {el, renderer, settings} = this;
        const layout = settings.layout;
        // Category the header tabs point at (split / top-split); a first-level leaf such
        // as the home page has nothing to show below, so its secondary area is dropped
        const topItem = selectedTopMenu(topLevelMenus(this.menuSrv.menus), layout);
        const secondaryEmpty = !!topItem && !topItem.children?.length;
        updateHostClass(
            el.nativeElement,
            renderer,
            {
                ["alain-default"]: true,
                [`alain-default__fixed`]: true,
                [`alain-default__boxed`]: layout['boxed'],
                [`alain-default__collapsed`]: layout.collapsed,
                // sidebar-less: the header carries the menu, the sidebar is hidden on desktop
                // and the content takes the full width (top / top-split modes, and split
                // mode while the selected category has no children)
                [`alain-default__top-menu`]: layout['topMenu'] || layout['topSplitMenu']
                    || (layout['splitMenu'] && secondaryEmpty),
                // top-split adds a 40px sub-nav row under the header
                [`alain-default__sub-nav`]: layout['topSplitMenu'] && !secondaryEmpty
            },
            true
        );
        this.doc.documentElement.classList[layout["colorGray"] ? "add" : "remove"]("color-gray");
        this.doc.documentElement.classList[layout.colorWeak ? "add" : "remove"]("color-weak");
        // the two switches above share the root filter with the site filter and the color vision assist
        applyPageFilter();
        // show menu names under the icons when the sidebar is collapsed (off by default)
        this.doc.documentElement.classList[layout["collapsedText"] ? "add" : "remove"]("aside-collapsed-text");
    }

    ngAfterViewInit(): void {
        setTimeout(() => {
            this.reuseTabService.clear(true);
        }, 500)
    }

    ngOnInit() {
        this.theme$.observe(document.documentElement, {attributes: true, attributeFilter: ["class"]});
        this.iframeManager.setContainer(this.iframeHost.nativeElement);
        if (!!EruptAppData.get().properties["erupt-websocket"]) {
            this.socketService.initWebSocket();
        }
        this.notify$ = this.settings.notify.subscribe(() => this.setClass());
        // the sidebar-less decision reads the menu tree, which arrives after init
        this.menuChange$ = this.menuSrv.change.subscribe(() => this.setClass());
        this.setClass();
        this.loadMenu().subscribe();
        // the user is the platform's /userinfo for every session; a tenant session adds its tenant's name
        let userinfoObservable: Observable<Userinfo> = this.data.userinfo();
        if (this.utilsService.isTenantToken()) {
            userinfoObservable = forkJoin([userinfoObservable, this.data.tenantInfo().pipe(catchError(() => of(null)))])
                .pipe(map(([userinfo, tenant]) => ({...userinfo, tenantName: tenant?.tenantName})));
        }
        userinfoObservable.subscribe(userinfo => {
            this.scopeService.load(userinfo.account);
            let path = generateMenuPath(userinfo.indexMenuType, userinfo.indexMenuValue);
            const appConfig = EruptAppData.get();
            if (appConfig.waterMark) {
                // watermark content format: name-custom content-date
                let watermark = userinfo.nickname;
                if (appConfig.waterMarkContent) {
                    watermark += '-' + appConfig.waterMarkContent;
                }
                if (appConfig.waterMarkDate) {
                    const now = new Date();
                    const pad = (n: number) => String(n).padStart(2, '0');
                    watermark += '-' + now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
                }
                this.nickName = watermark;
            }
            this.settingsService.setUser({
                account: userinfo.account,
                avatar: DataService.resolveAvatar(userinfo.avatar),
                avatarPath: userinfo.avatar,
                name: userinfo.nickname,
                tenantName: userinfo.tenantName || null,
                indexPath: path
            });
            if (this.router.url === "/") {
                path && this.router.navigateByUrl(path).then();
            }
            if (PasskeyService.available()) {
                this.passkeyService.status().subscribe(status => {
                    if (!status?.required || status.count > 0) return;
                    this.modal.create({
                        nzTitle: this.i18n.fanyi("global.passkey"),
                        nzMaskClosable: false,
                        nzClosable: false,
                        nzKeyboard: false,
                        nzContent: PasskeyComponent,
                        nzFooter: null,
                        nzWidth: 460
                    }).componentInstance.forced = true;
                });
            }
            if (userinfo.resetPwd && EruptAppData.get().resetPwd && EruptAppData.get().resetPwdPrompt) {
                this.modal.create({
                    nzDraggable:true,
                    nzTitle: this.i18n.fanyi("global.reset_pwd"),
                    nzMaskClosable: false,
                    nzClosable: true,
                    nzKeyboard: true,
                    nzContent: ResetPwdComponent,
                    nzFooter: null,
                    nzBodyStyle: {
                        paddingBottom: '1px'
                    }
                });
            }
        });
    }

    /**
     * Load the menu into the MenuService and rebuild the sidebar.
     * Pass flush=true to force the backend to reload the menu from the database,
     * bypassing the stale session cache (used by the sidebar refresh button).
     */
    loadMenu(flush = false): Observable<MenuVo[]> {
        return this.data.getMenu(flush).pipe(tap(res => {
            this.menu = res;
            this.statusService.menus = res;
            const hiddenMenus: Menu[] = [];
            function generateTree(menus, pid): Menu[] {
                let result: Menu[] = [];
                menus.forEach((menu) => {
                    if (menu.type === MenuTypeEnum.api || menu.type === MenuTypeEnum.button) {
                        hiddenMenus.push({text: menu.name, key: menu.code, hide: true});
                        return;
                    }
                    if (menu.pid == pid) {
                        let option: Menu = {
                            text: menu.name,
                            key: menu.code,
                            i18n: menu.name,
                            linkExact: true,
                            icon: menu.icon || null,
                            link: menuLink(menu, menus, generateMenuPath),
                            // the tabs of a tabs menu are shown on its page, not under it
                            children: menu.type === MenuTypeEnum.tabs ? [] : generateTree(menus, menu.id)
                        };
                        if (menu.type == MenuTypeEnum.newWindow) {
                            option.target = "_blank";
                            option.externalLink = menu.value;
                        } else if (menu.type == MenuTypeEnum.selfWindow) {
                            option.target = "_self";
                            option.externalLink = menu.value;
                        }
                        result.push(option);
                    }
                });
                return result;
            }

            this.menuSrv.add([{
                group: false,
                hideInBreadcrumb: true,
                hide: true,
                text: this.i18n.fanyi("global.home"),
                link: "/"
            }]);
            const groups = new Map(res.filter(m => m.pid == null).map(m => [m.code, m.group]));
            const menuItems = menuSections(generateTree(res, null), key => groups.get(key));
            if (hiddenMenus.length) {
                menuItems.push({group: false, hide: true, text: '_hidden', children: hiddenMenus});
            }
            this.menuSrv.add(menuItems);
            this.router.navigateByUrl(this.router.url).then();
        }));
    }

    private inkOf() {
        const dark = document.documentElement.classList.contains("dark");
        return {fontSize: 13, color: dark ? "rgba(255,255,255,.15)" : "rgba(0,0,0,.15)"};
    }

    ngOnDestroy() {
        this.theme$.disconnect();
        this.notify$.unsubscribe();
        this.menuChange$.unsubscribe();
    }
}

