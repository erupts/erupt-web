import {Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit} from "@angular/core";
import {NavigationEnd, Router} from "@angular/router";
import {NzMessageService} from "ng-zorro-antd/message";
import {Subscription} from "rxjs";
import {filter} from "rxjs/operators";
import {I18NService} from "@core";
import {DataService} from "@shared/service/data.service";
import {StatusService} from "@shared/service/status.service";
import {EruptAppData} from "@shared/model/erupt-app.model";
import {EdgeTab} from "@shared/util/edge-tab";
import {
    FeedbackContext,
    FeedbackEntry,
    FeedbackKind,
    FeedbackStatus,
    FeedbackTarget,
    FeedbackView,
    findTarget,
    LOCATE_PARAM,
    locateParam,
    resolveTarget,
    routeErupt,
    snapTarget
} from "./feedback.util";

// what the page is doing with feedback: nothing, choosing elements, writing about them, reading
enum Stage {IDLE, PICKING, WRITING, LIST}

/**
 * Feedback on the page itself (erupt-feedback module): point at elements, say what is wrong with
 * them. Each element is kept with what erupt knows of it (model, field, view, panel of the edit
 * dialog) besides a selector, so the one who handles it knows which annotation to change. Shown to
 * whoever holds the submit permission; a page link naming a feedback frames its elements.
 */
@Component({
    standalone: false,
    selector: "erupt-feedback",
    templateUrl: "./feedback.component.html",
    styleUrls: ["./feedback.component.less"]
})
export class FeedbackComponent implements OnInit, OnDestroy {

    // the button menu that grants writing feedback (EruptFeedbackAutoConfiguration.SUBMIT)
    private static readonly SUBMIT = "erupt-feedback-submit";

    readonly Stage = Stage;
    readonly FeedbackStatus = FeedbackStatus;
    readonly kinds = [FeedbackKind.BUG, FeedbackKind.SUGGESTION, FeedbackKind.STYLE];

    stage: Stage = Stage.IDLE;

    // the element under the pointer while choosing, framed
    hover: { rect: DOMRect, label: string } | null = null;

    targets: FeedbackTarget[] = [];
    kind: FeedbackKind = FeedbackKind.BUG;
    text = "";
    sending = false;

    entries: FeedbackEntry[] = [];
    // the entry whose elements are framed, and how many of them are not on the page now
    located: FeedbackEntry | null = null;
    missing = 0;

    // where each framed element is on screen now
    marks: DOMRect[] = [];
    private frame = 0;
    private routed: Subscription;

    constructor(private host: ElementRef<HTMLElement>, private zone: NgZone, private router: Router,
                private msg: NzMessageService, private i18n: I18NService, private dataService: DataService,
                private status: StatusService) {
        // The dialogs are popovers, in the browser's top layer, above any z-index: this one is a
        // popover too, raised again over each one that opens after it.
        const el = host.nativeElement;
        el.setAttribute("popover", "manual");
        document.body.appendChild(el);
        el.showPopover();
        document.addEventListener("toggle", this.overlaid, true);
    }

    ngOnInit() {
        this.routed = this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => this.openLinked());
        this.openLinked();
    }

    // shown to whoever may write feedback, where the module is on
    get enabled(): boolean {
        return !!EruptAppData.get()?.properties?.["erupt-feedback"] && this.status.hasMenuValue(FeedbackComponent.SUBMIT);
    }

    private overlaid = (e: Event) => {
        if (e.target !== this.host.nativeElement && (e as ToggleEvent).newState === "open") {
            this.raise();
        }
    };

    private raise() {
        const el = this.host.nativeElement;
        if (el.isConnected) {
            el.hidePopover();
            el.showPopover();
        }
    }

    // the tab on the right edge, above the AI one
    readonly tab = new EdgeTab("erupt_feedback_tab", 60);

    // ---- choosing ----

    pick() {
        this.raise();
        this.located = null;
        this.stage = Stage.PICKING;
        this.hover = null;
        this.zone.runOutsideAngular(() => {
            for (const type of FeedbackComponent.SWALLOWED) {
                document.addEventListener(type, this.swallow, true);
            }
            document.addEventListener("mousemove", this.move, true);
        });
    }

    private stopPicking() {
        for (const type of FeedbackComponent.SWALLOWED) {
            document.removeEventListener(type, this.swallow, true);
        }
        document.removeEventListener("mousemove", this.move, true);
        this.hover = null;
    }

    // what the page would do on a press is not done while choosing: a select would open, a link go
    private static readonly SWALLOWED = ["pointerdown", "mousedown", "mouseup", "click", "dblclick", "contextmenu"];

    private own(el: Element): boolean {
        return this.host.nativeElement.contains(el);
    }

    private move = (e: MouseEvent) => {
        if (this.own(e.target as Element)) {
            return;
        }
        const el = snapTarget(e.target as Element, e.altKey);
        const target = resolveTarget(el);
        this.zone.run(() => this.hover = {rect: el.getBoundingClientRect(), label: target.label});
    };

    private swallow = (e: Event) => {
        if (this.own(e.target as Element)) {
            return;
        }
        const el = snapTarget(e.target as Element, (e as MouseEvent).altKey);
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (e.type === "click") {
            this.zone.run(() => {
                this.targets.push(resolveTarget(el, (e as MouseEvent).clientX, (e as MouseEvent).clientY));
                this.stopPicking();
                this.stage = Stage.WRITING;
                this.track();
            });
        }
    };

    @HostListener("document:keydown.escape")
    escape() {
        if (this.stage === Stage.PICKING) {
            this.stopPicking();
            this.stage = this.targets.length ? Stage.WRITING : Stage.IDLE;
        }
    }

    remove(i: number) {
        this.targets.splice(i, 1);
        if (!this.targets.length) {
            this.pick();
        }
    }

    // ---- the numbered frames follow their elements as the page scrolls ----

    private track() {
        cancelAnimationFrame(this.frame);
        this.zone.runOutsideAngular(() => {
            const step = () => {
                const marks = this.targets.map(t => t.element?.isConnected ? t.element.getBoundingClientRect() : null);
                if (JSON.stringify(marks) !== JSON.stringify(this.marks)) {
                    this.zone.run(() => this.marks = marks);
                }
                if (this.targets.length) {
                    this.frame = requestAnimationFrame(step);
                }
            };
            step();
        });
    }

    // ---- writing ----

    cancel() {
        this.stopPicking();
        cancelAnimationFrame(this.frame);
        this.targets = [];
        this.text = "";
        this.marks = [];
        this.located = null;
        this.stage = Stage.IDLE;
    }

    submit() {
        if (!this.text.trim()) {
            this.msg.warning(this.i18n.fanyi("feedback.need_text"));
            return;
        }
        this.sending = true;
        this.dataService.feedbackAdd({
            kind: this.kind,
            content: this.text.trim(),
            targets: this.targets.map(({element, ...t}) => t),
            route: FeedbackComponent.pageRoute(),
            eruptName: routeErupt(),
            // the record of the edit dialog the elements are in
            recordId: this.targets.map(t => t.element?.closest<HTMLElement>("[data-record]")?.dataset["record"]).find(id => !!id),
            client: `${navigator.userAgent} ${innerWidth}x${innerHeight}`
        }).subscribe({
            next: res => {
                this.sending = false;
                if (res.success) {
                    this.msg.success(this.i18n.fanyi("feedback.thanks"));
                    this.cancel();
                }
            },
            error: () => this.sending = false
        });
    }

    // the page without a feedback named in its link
    private static pageRoute(): string {
        const [path, query] = location.hash.split("?");
        const params = new URLSearchParams(query || "");
        params.delete(LOCATE_PARAM);
        return params.toString() ? `${path}?${params}` : path;
    }

    // ---- what was sent ----

    list() {
        this.stopPicking();
        this.located = null;
        this.stage = Stage.LIST;
        this.dataService.feedbackMine().subscribe(res => this.entries = res.data || []);
    }

    // back to the page of an entry, its elements framed
    locate(entry: FeedbackEntry) {
        // the record it was written on opens again through the table's own ?id= link
        const page = entry.route.replace(/^#/, "");
        const url = entry.recordId ? page + (page.includes("?") ? "&" : "?") + "id=" + encodeURIComponent(entry.recordId) : page;
        this.router.navigateByUrl(url).then(() => this.frameEntry(entry));
    }

    // a page link names a feedback: frame its elements once the page is drawn
    private openLinked() {
        const id = locateParam();
        if (!id || this.located?.id == +id) {
            return;
        }
        this.dataService.feedbackGet(id).subscribe(res => {
            if (res.success && res.data) {
                this.entries = [res.data];
                this.frameEntry(res.data);
            }
        });
    }

    private frameEntry(entry: FeedbackEntry) {
        this.raise();
        this.located = entry;
        setTimeout(() => {
            this.targets = entry.targets.map(t => ({...t, element: findTarget(t)}));
            this.missing = this.targets.filter(t => !t.element).length;
            this.stage = Stage.LIST;
            this.track();
            this.targets.find(t => t.element)?.element.scrollIntoView({block: "center", behavior: "smooth"});
        }, entry.recordId ? 2000 : 800);
    }

    closeList() {
        this.cancel();
    }

    removeEntry(entry: FeedbackEntry) {
        this.dataService.feedbackDelete(entry.id).subscribe(res => {
            if (res.success) {
                this.entries = this.entries.filter(e => e !== entry);
            }
        });
    }

    // ---- words ----

    kindLabel(kind: FeedbackKind): string {
        return this.i18n.fanyi("feedback." + kind.toLowerCase());
    }

    statusLabel(status: FeedbackStatus): string {
        return this.i18n.fanyi("feedback." + status.toLowerCase());
    }

    contextLine(c: FeedbackContext): string {
        const depth = c.depth ? " · " + this.i18n.fanyi("feedback.panel").replace("{0}", String(c.depth + 1)) : "";
        return [c.erupt, c.field && (c.fieldTitle ? `${c.fieldTitle} (${c.field})` : c.field),
            this.i18n.fanyi("feedback." + (c.view || FeedbackView.PAGE).toLowerCase()) + depth]
            .filter(x => !!x).join(" › ");
    }

    ngOnDestroy() {
        document.removeEventListener("toggle", this.overlaid, true);
        this.routed?.unsubscribe();
        this.host.nativeElement.remove();
        this.stopPicking();
        cancelAnimationFrame(this.frame);
    }

}
