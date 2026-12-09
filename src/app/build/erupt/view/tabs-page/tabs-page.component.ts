import {Component, OnDestroy, OnInit} from "@angular/core";
import {ActivatedRoute, Router} from "@angular/router";
import {Subscription} from "rxjs";
import {MenuTypeEnum, MenuVo} from "@shared/model/erupt-menu";
import {StatusService} from "@shared/service/status.service";
import {DataService} from "@shared/service/data.service";

// What a tab shows: a model by its name and the view its menu value names (`Order?vis=board`), or a link
interface PageTab {
    menu: MenuVo;
    type: MenuTypeEnum;
    name: string;
    vis: string;
}

// the child menus a tab can show; any other kind stays in the menu tree only
const TAB_TYPES = [MenuTypeEnum.table, MenuTypeEnum.sheet, MenuTypeEnum.tree, MenuTypeEnum.form, MenuTypeEnum.link];

/**
 * The page of a tabs menu: each child menu is a tab, showing the page that menu opens on its own.
 * The user's menus hold only what they are granted, so a tab not granted is simply not there.
 * A tab is drawn the first time it is picked and kept as it was when another is picked.
 */
@Component({
    standalone: false,
    selector: "erupt-tabs-page",
    templateUrl: "./tabs-page.component.html",
    styleUrls: ["./tabs-page.component.less"]
})
export class TabsPageComponent implements OnInit, OnDestroy {

    static readonly TAB_PARAM = "tab";

    readonly types = MenuTypeEnum;

    tabs: PageTab[] = [];

    active: number = 0;

    // the tabs drawn so far
    drawn = new Set<number>();

    private route$: Subscription;

    constructor(private route: ActivatedRoute,
                private router: Router,
                private status: StatusService,
                private dataService: DataService) {
    }

    ngOnInit() {
        this.route$ = this.route.paramMap.subscribe(params => {
            const code = params.get("code");
            // the layout may still be reading the menus when the page is opened straight from a link
            if (this.status.menus.length) {
                this.build(this.status.menus, code);
            } else {
                this.dataService.getMenu().subscribe(menus => this.build(menus, code));
            }
        });
    }

    ngOnDestroy() {
        this.route$?.unsubscribe();
    }

    pick(index: number) {
        this.active = index;
        this.drawn.add(index);
        this.router.navigate([], {
            relativeTo: this.route,
            queryParams: {[TabsPageComponent.TAB_PARAM]: this.tabs[index].menu.code},
            replaceUrl: true
        });
    }

    private build(menus: MenuVo[], code: string) {
        const page = menus.find(m => m.code === code);
        this.tabs = page ? menus.filter(m => m.pid === page.id && TAB_TYPES.includes(m.type)).map(menu => {
            const [name, query] = (menu.value || "").split("?");
            return {menu, type: menu.type, name, vis: new URLSearchParams(query || "").get("vis")};
        }) : [];
        const wanted = this.route.snapshot.queryParamMap.get(TabsPageComponent.TAB_PARAM);
        this.active = Math.max(0, this.tabs.findIndex(tab => tab.menu.code === wanted));
        this.drawn = new Set([this.active]);
    }

}
