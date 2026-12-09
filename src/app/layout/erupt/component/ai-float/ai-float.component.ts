import {Component, Inject} from "@angular/core";
import {NzDrawerService} from "ng-zorro-antd/drawer";
import {NzContextMenuService, NzDropdownMenuComponent} from "ng-zorro-antd/dropdown";
import {AiLauncherService} from "@shared/service/ai-launcher.service";
import {AI_ICON} from "@shared/util/ai-icon";
import {EdgeTab} from "@shared/util/edge-tab";

// The AI assistant as a tab on the right edge of the shell, clear of the page's
// own controls, dragged up and down like the feedback tab. A click opens the chat
// drawer; a right click offers the full page, docking the entry back into the
// header toolbar and, once the tab has been dragged, putting it back.
@Component({
    standalone: false,
    selector: "layout-ai-float",
    template: `
        @if (ai.available && ai.floating) {
            <a class="erupt-edge-tab ai-float hidden-mobile" [style.top.%]="tab.top"
               [attr.aria-label]="'ai.chat.title' | translate"
               (pointerdown)="tab.down($event)" (click)="tab.clicked && open()"
               (contextmenu)="contextMenu($event, menu)">
                <i nz-icon [nzType]="ai.loading ? 'loading' : AI_ICON"></i>
            </a>
            <nz-dropdown-menu #menu="nzDropdownMenu">
                <ul nz-menu>
                    <li nz-menu-item (click)="open()">{{ 'ai.entry.open' | translate }}</li>
                    <li nz-menu-item (click)="ai.openPage()">{{ 'ai.entry.page' | translate }}</li>
                    <li nz-menu-divider></li>
                    @if (tab.moved) {
                        <li nz-menu-item (click)="tab.reset()">{{ 'ai.entry.reset' | translate }}</li>
                    }
                    <li nz-menu-item (click)="ai.setFloating(false)">{{ 'ai.entry.dock' | translate }}</li>
                </ul>
            </nz-dropdown-menu>
        }
    `
})
export class AiFloatComponent {

    readonly AI_ICON = AI_ICON;

    // below the feedback tab
    readonly tab = new EdgeTab("erupt_ai_tab", 88);

    constructor(public ai: AiLauncherService,
                private contextMenuService: NzContextMenuService,
                @Inject(NzDrawerService) private drawer: NzDrawerService) {
    }

    open(): void {
        this.ai.openDrawer(this.drawer);
    }

    contextMenu(event: MouseEvent, menu: NzDropdownMenuComponent): void {
        this.contextMenuService.create(event, menu);
    }

}
