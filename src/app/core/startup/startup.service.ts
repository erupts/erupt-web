import {Inject, Injectable} from "@angular/core";
import {SettingsService, TitleService} from "@delon/theme";
import {DA_SERVICE_TOKEN, ITokenService} from "@delon/auth";

import {ICONS_AUTO} from "../../../style-icons-auto";
import {AI_ICON, AI_ICON_SVG} from "@shared/util/ai-icon";
import {WindowModel} from "@shared/model/window.model";
import {hasMenuModeChoice, isHeaderMenuMode, MenuMode, menuModeFlags} from "@shared/model/erupt-menu";
import {GlobalKeys} from "@shared/model/erupt-const";
import {RestPath} from "../../build/erupt/model/erupt.enum";
import {EruptAppData, EruptAppModel, SiteConfig} from "@shared/model/erupt-app.model";
import {NzIconService} from "ng-zorro-antd/icon";
import {ReuseTabService} from "@delon/abc/reuse-tab";
import {I18NService} from "../i18n/i18n.service";
import {R} from "../../build/erupt/model/erupt-api.model";
import {EruptTenantInfoData, TenantDomainInfo} from "../../build/erupt/model/erupt-tenant";
import {NzMessageService} from "ng-zorro-antd/message";


import {NzConfigService} from "ng-zorro-antd/core/config";
import {
    applyDefaultSkin,
    applyHeaderColor,
    applyWorkspaceFrame,
    resolveHeaderColor,
    resolveThemeColor,
    savedWorkspaceFrame,
    skinStorageKeys,
    applyPageFilter
} from "../../shared/util/theme.util";


@Injectable()
export class StartupService {
    constructor(iconSrv: NzIconService,
                private reuseTabService: ReuseTabService,
                private titleService: TitleService,
                private settingSrv: SettingsService,
                private i18n: I18NService,
                private nzConfigService: NzConfigService,
                @Inject(NzMessageService) private msg: NzMessageService,
                @Inject(DA_SERVICE_TOKEN) private tokenService: ITokenService) {
        iconSrv.addIcon(...ICONS_AUTO);
        iconSrv.addIconLiteral(AI_ICON, AI_ICON_SVG);
    }

    // Site config supplies the default theme; a color the user picked in the
    // settings drawer wins over it. The color comes from the active skin's own
    // slot (index.html has already put the skin class on <html>), so a
    // brutalist pastel never boots into another skin and vice versa.
    // index.html applies the dark default and the appearance lock before Angular boots, from
    // app.js alone; site settings arrive later, so the same two steps are repeated for them here.
    private applySiteAppearance(theme: SiteConfig["theme"]): void {
        if (!theme) return;
        if (theme.compact !== undefined && localStorage.getItem("compact-theme") === null) {
            (window as any).eruptApplyCompactTheme?.(!!theme.compact);
        }
        if (theme.dark !== undefined && localStorage.getItem("dark-theme") === null) {
            const dark = theme.dark === "auto" ? !!window.matchMedia?.("(prefers-color-scheme: dark)").matches : !!theme.dark;
            (window as any).eruptApplyDarkTheme?.(dark);
        }
        if (theme.customizable === false) {
            // the keys index.html drops for a locked appearance; a dropped skin is already on the
            // page, so reload once to boot without it (the keys are gone, so it never loops)
            const skins = skinStorageKeys();
            const colors = ["theme-color", "theme-color-brutalist", "theme-color-terminal", "theme-color-polaris", "theme-color-neon",
                "header-color", "workspace-frame", "login-layout"];
            const hadSkin = skins.some(k => localStorage.getItem(k) !== null);
            skins.concat(colors).forEach(k => localStorage.removeItem(k));
            if (hadSkin) {
                location.reload();
                return;
            }
        }
        if (theme.skin) {
            applyDefaultSkin(theme.skin);
        }
    }

    private applyTheme(): void {
        // only the color entries go to ng-zorro; the layout-ish defaults are read elsewhere
        const {dark, compact, skin, menuMode, menuGroups, workspaceFrame, customizable, loginLayout, loginBackground, ...theme} = WindowModel.theme || {};
        theme.primaryColor = resolveThemeColor();
        this.nzConfigService.set('theme', theme);
        // User choice first, then the site config default (theme.headerColor),
        // then the skin's own (the brutalist band always follows the theme color)
        applyHeaderColor(resolveHeaderColor());
        // Workspace skin frame gradient: user choice first, then the site default;
        // the default is applied without being recorded as a choice
        applyWorkspaceFrame(savedWorkspaceFrame() || workspaceFrame || null, false);
    }

    async load(): Promise<any> {
        WindowModel.init();
        this.applyTheme();
        if (WindowModel.copyright) {
            console.group(WindowModel.title);
            console.log("%c" +
                "                               __      \n" +
                "                              /\\ \\__   \n" +
                "   __   _ __   __  __   _____ \\ \\ ,_\\  \n" +
                " /'__`\\/\\`'__\\/\\ \\/\\ \\ /\\ '__`\\\\ \\ \\/  \n" +
                "/\\  __/\\ \\ \\/ \\ \\ \\_\\ \\\\ \\ \\L\\ \\\\ \\ \\_ \n" +
                "\\ \\____\\\\ \\_\\  \\ \\____/ \\ \\ ,__/ \\ \\__\\\n" +
                " \\/____/ \\/_/   \\/___/   \\ \\ \\/   \\/__/\n" +
                "                          \\ \\_\\        \n" +
                "                           \\/_/          \n" +
                "https://www.erupt.xyz", "color:#2196f3;font-weight:800");
            console.groupEnd();
        }
        (window as any).eruptWebSuccess = true;
        let that = this;
        await new Promise<void>((resolve, reject) => {
            let xhr = new XMLHttpRequest();
            xhr.open('GET', RestPath.eruptApp);
            // a signed-in tenant user gets the tenant's own site settings, not the platform's
            const session = this.tokenService.get();
            if (session?.token) {
                xhr.setRequestHeader(this.tokenService.options.token_send_key, session.token);
            }
            xhr.send();
            xhr.onreadystatechange = () => {
                if (xhr.readyState == 4 && xhr.status == 200) {
                    let eruptAppProp = <EruptAppModel>JSON.parse(xhr.responseText);
                    // site settings may override erupt-app properties (the watermark)
                    if (eruptAppProp.site?.app) {
                        Object.assign(eruptAppProp, eruptAppProp.site.app);
                    }
                    EruptAppData.put(eruptAppProp);
                    WindowModel.applyFileDomain(eruptAppProp.fileDomain);
                    if (WindowModel.applySite(eruptAppProp.site)) {
                        WindowModel.init();
                        this.applySiteAppearance(eruptAppProp.site.theme);
                        this.applyTheme();
                        (window as any).eruptApplyFavicon?.(WindowModel.config["faviconPath"]);
                        // the manifest carries the title, colors and icon: rebuild it from the merged config
                        (window as any).eruptApplyManifest?.(WindowModel.config);
                    }
                    // the site's forced filter (grayscale...) and the user's own color vision assist
                    applyPageFilter(WindowModel.config["theme"]?.filter ?? null);
                    if (!!EruptAppData.get().properties["erupt-tenant"]) {
                        let domainInfoXhr = new XMLHttpRequest();
                        domainInfoXhr.open('GET', RestPath.domainInfo + "?host=" + location.host);
                        domainInfoXhr.send();
                        domainInfoXhr.onreadystatechange = () => {
                            if (domainInfoXhr.readyState == 4 && domainInfoXhr.status == 200) {
                                let tenantDomainInfo = (<R<TenantDomainInfo>>JSON.parse(domainInfoXhr.responseText)).data;
                                if (tenantDomainInfo) {
                                    WindowModel.config.title = tenantDomainInfo.name;
                                    WindowModel.config.logoText = tenantDomainInfo.name;
                                    EruptTenantInfoData.put(tenantDomainInfo);
                                    if (tenantDomainInfo.css) {
                                        const styleElement = document.createElement('style');
                                        styleElement.textContent = tenantDomainInfo.css;
                                        document.head.appendChild(styleElement);
                                    }
                                    if (tenantDomainInfo.js) {
                                        try {
                                            new Function("eruptAppProp",tenantDomainInfo.js)(eruptAppProp)
                                        } catch (e) {
                                            that.msg.error("tenant js err: " + e)
                                        }
                                    }
                                    WindowModel.init();
                                    this.applyTheme();
                                    EruptAppData.put(eruptAppProp);
                                }
                                resolve();
                            }
                        }
                    } else {
                        resolve();
                    }
                } else if (xhr.status !== 200) {
                    setTimeout(() => {
                        location.href = location.href.split("#")[0];
                    }, 5000);
                }
            };
        });
        // Inject global method: token
        window[GlobalKeys.getAppToken] = () => {
            return this.tokenService.get();
        };
        if (WindowModel.eruptEvent) {
            WindowModel.eruptEvent.startup && WindowModel.eruptEvent.startup();
        }
        // Route reuse (multi-tab): a choice persisted from the settings drawer
        // wins; otherwise fall back to the site-config default
        // (eruptSiteConfig.tabReuse, off by default).
        this.settingSrv.layout['reuse'] = 'reuse' in this.settingSrv.layout
            ? !!this.settingSrv.layout['reuse']
            : !!WindowModel.config['tabReuse'];
        // Table border
        this.settingSrv.layout['bordered'] = false !== this.settingSrv.layout['bordered'];
        // Clicking a table row opens its detail panel — off unless the user
        // turned it on in the settings drawer. A whole row is a large target
        // that also carries links, buttons and editable cells, so opening a
        // panel from it is opt-in rather than something a first click does.
        this.settingSrv.layout['rowClickView'] = !!this.settingSrv.layout['rowClickView'];
        // Breadcrumb navigation
        this.settingSrv.layout['breadcrumbs'] = false !== this.settingSrv.layout['breadcrumbs'];
        // Menu layout mode: a choice persisted from the settings drawer wins; otherwise
        // eruptSiteConfig.theme.menuMode (a MenuMode value) seeds the flags. Not persisted
        // here, so a later change of the config default still takes effect for users who
        // never picked a mode themselves. With the appearance locked
        // (theme.customizable = false) the site default is forced on every load, a
        // saved choice included.
        const layout = this.settingSrv.layout;
        const defaultMenuMode = (WindowModel.theme?.menuMode as MenuMode) || MenuMode.NORMAL;
        const locked = !WindowModel.appearanceCustomizable();
        // Sidebar section titles by module group: same rule, theme.menuGroups (default on)
        if (locked || layout['menuGroups'] === undefined) {
            layout['menuGroups'] = WindowModel.theme?.menuGroups !== false;
        }
        if (locked || (!hasMenuModeChoice(layout) && defaultMenuMode !== MenuMode.NORMAL)) {
            Object.assign(layout, menuModeFlags(defaultMenuMode));
            // the header-menu modes take the breadcrumb's place (same rule as setMenuMode)
            if (isHeaderMenuMode(defaultMenuMode)) {
                layout['breadcrumbs'] = false;
            }
        }

        if (this.settingSrv.layout['reuse']) {
            this.reuseTabService.mode = 0;
            this.reuseTabService.excludes = [];
        } else {
            this.reuseTabService.mode = 2;
            this.reuseTabService.excludes = [/\d*/];
        }
        return new Promise((resolve) => {
            // Application info: includes site name, description, and year
            this.settingSrv.setApp({
                name: WindowModel.title,
                description: WindowModel.desc
            });
            // Set the page title suffix
            if (WindowModel.title){
                this.titleService.suffix = WindowModel.title;
            }
            this.titleService.default = "";
            {
                let locales = EruptAppData.get().locales;
                let localesObj = {};
                for (let key of locales) {
                    localesObj[key] = key;
                }
                let defaultLang = this.i18n.getDefaultLang();
                if (!localesObj[defaultLang]) {
                    // not offered (any more): the site default when it is, else the first offered
                    defaultLang = WindowModel.defaultLang && localesObj[WindowModel.defaultLang] ? WindowModel.defaultLang : locales[0];
                }
                this.settingSrv.setLayout('lang', defaultLang);
                this.i18n.use(defaultLang)
            }
            this.i18n.loadLangData(() => {
                resolve(null);
            })
        });
    }
}
