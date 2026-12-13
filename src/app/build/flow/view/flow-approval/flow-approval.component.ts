import {Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild} from '@angular/core';
import {ApprovalView, FlowInstance} from "@flow/model/flow-instance.model";
import {FlowConfig} from "@flow/model/flow.model";
import {FlowInstanceApiService} from "@flow/service/flow-instance-api.service";
import {FlowApiService} from "@flow/service/flow-api.service";
import {
    batchable,
    briefTime,
    getAvatarColor,
    getStatusColor,
    instanceFacts,
    isChange,
    ReasonMemory,
    waited,
    Waited
} from "@flow/util/flow.util";
import {FlowApprovalDetailComponent} from "@flow/view/flow-approval-detail/flow-approval-detail.component";
import {SettingsService} from "@delon/theme";
import {NzDrawerService} from "ng-zorro-antd/drawer";
import {openResizableDrawer, resizableDrawerContent} from "@shared/component/resizable-drawer.component";
import {I18NService} from "@core";
import {forkJoin, from, of, Subject, Subscription} from "rxjs";
import {catchError, concatMap, debounceTime, map, toArray} from "rxjs/operators";
import {NzMessageService} from "ng-zorro-antd/message";
import {NzResizeEvent} from "ng-zorro-antd/resizable";

/** Where the width the inbox was dragged to is kept */
const INBOX_WIDTH_KEY = "flow-approval-inbox-width";


/** What a batch does to the to-dos picked for it */
export enum BatchAction {
    AGREE = 'AGREE',
    REFUSE = 'REFUSE',
}

/** One of the views of the inbox: a tab with the number of instances it holds */
interface ViewCard {
    view: ApprovalView;
    label: string;  // i18n key
}

@Component({
    standalone: false,
    selector: 'app-flow-approval',
    templateUrl: './flow-approval.component.html',
    styleUrls: ['./flow-approval.component.less']
})
export class FlowApprovalComponent implements OnInit, OnDestroy {

    readonly views: ViewCard[] = [
        {view: ApprovalView.TODO, label: 'FLOW_TODO'},
        {view: ApprovalView.DONE, label: 'FLOW_DONE'},
        {view: ApprovalView.CC, label: 'CC_ME'},
        {view: ApprovalView.CREATED, label: 'CREATED'},
    ];

    /** How many instances each view holds, unfiltered; absent until counted */
    counts: Partial<Record<ApprovalView, number>> = {};

    selectedView: ApprovalView = ApprovalView.TODO;

    /** The width of the inbox, dragged by its right edge and remembered */
    inboxWidth = Number(localStorage.getItem(INBOX_WIDTH_KEY)) || 300;

    flowInstances: FlowInstance[] = [];

    /** The instance whose detail is shown */
    selectedInstance: FlowInstance;

    selectFlow: number = null;

    /** Free text the list is narrowed by: the number, the form data, who started it */
    keyword = '';

    // typing searches once it pauses
    private keywordChange = new Subject<void>();

    private keywordSub: Subscription;

    /** Batch mode: rows are picked instead of opened, and the picked to-dos are decided together */
    batch = false;

    picked = new Set<FlowInstance>();

    /** The decision a batch is about to make, while its dialog is open */
    batchAction: BatchAction | null = null;

    batchReason = '';

    batchRunning = false;

    /** The opinions written lately, offered again under the next one */
    readonly reasons = new ReasonMemory(localStorage);

    // where the selection was before a reload, so the next to-do takes the place of the one just handled
    private restoreIndex = 0;

    /** The flows the filter offers: those of the instances loaded while no filter is set */
    flowOptions: FlowConfig[] = [];

    page: number = 0;

    size: number = 15;

    hasMore: boolean = true;

    loading: boolean = false;

    // A row's facts are parsed out of the instance's data once, not on every change detection
    private factsOf = new WeakMap<FlowInstance, { field: string; value: any }[]>();

    /** The titles of a model's fields, by model then field: what a row names its facts with */
    titles: Record<string, Record<string, string>> = {};

    @ViewChild(FlowApprovalDetailComponent) private approvalDetail!: FlowApprovalDetailComponent;

    constructor(
        public settingSrv: SettingsService,
        private flowInstanceApiService: FlowInstanceApiService,
        private flowApiService: FlowApiService,
        private drawerService: NzDrawerService,
        private i18n: I18NService,
        private message: NzMessageService,
        private host: ElementRef<HTMLElement>,
    ) {
    }

    ngOnInit() {
        this.keywordSub = this.keywordChange.pipe(debounceTime(300)).subscribe(() => this.search());
        this.loadCounts();
        this.loadFlows(ApprovalView.TODO);
    }

    ngOnDestroy() {
        this.keywordSub?.unsubscribe();
    }

    onKeywordInput() {
        this.keywordChange.next();
    }

    clearKeyword() {
        this.keyword = '';
        this.search();
    }

    private search() {
        this.page = 0;
        this.hasMore = true;
        this.loadFlows(this.selectedView, this.selectFlow);
    }

    /** Switches to another view; a batch belongs to the to-dos it was started in */
    selectView(view: ApprovalView) {
        this.endBatch();
        this.loadFlows(view);
    }

    /**
     * J / K or the arrow keys walk the list while nothing else has the keyboard: not a field being typed in,
     * not a dialog or a drawer in front.
     */
    @HostListener('document:keydown', ['$event'])
    onKeydown(event: KeyboardEvent) {
        const step = {j: 1, ArrowDown: 1, k: -1, ArrowUp: -1}[event.key];
        const target = event.target as HTMLElement;
        if (!step || event.ctrlKey || event.metaKey || event.altKey || this.batch || this.isMobile()
            || target?.closest?.('input, textarea, select, [contenteditable], .ant-select, .ant-picker')
            || document.querySelector('.cdk-overlay-container .ant-modal, .ant-drawer-open')) {
            return;
        }
        const next = this.flowInstances[this.flowInstances.indexOf(this.selectedInstance) + step];
        if (!next) return;
        event.preventDefault();
        this.openInstance(next);
        setTimeout(() => this.host.nativeElement.querySelector('.card.active')?.scrollIntoView({block: 'nearest'}));
    }

    // The counters describe every view at once, so each is asked for its total with a one-row page
    private loadCounts() {
        forkJoin(this.views.map(it => this.flowInstanceApiService.list({
            approvalView: it.view, flowId: null, page: 0, size: 1
        }))).subscribe(results => {
            results.forEach((res, i) => this.counts[this.views[i].view] = res.data.total ?? 0);
        });
    }

    onInboxResize({width}: NzResizeEvent): void {
        if (!width) return;
        this.inboxWidth = width;
        localStorage.setItem(INBOX_WIDTH_KEY, String(width));
    }

    private isMobile(): boolean {
        return window.innerWidth <= 768;
    }

    /** Shows an instance beside the list; a phone has no room for that and opens it in a drawer */
    openInstance(flow: FlowInstance) {
        if (this.batch) {
            this.togglePick(flow);
            return;
        }
        this.selectedInstance = flow;
        if (!this.isMobile()) {
            this.approvalDetail.onSelectFlow(this.selectedView, flow);
            return;
        }
        const view = this.selectedView;
        const drawerRef = openResizableDrawer(this.drawerService, {
            nzContent: FlowApprovalDetailComponent,
            nzTitle: this.i18n.fanyi('flow.tab.approval_info'),
            nzWidth: '100%',
            nzBodyStyle: {padding: '0'},
        });
        drawerRef.afterOpen.subscribe(() => {
            const detail = resizableDrawerContent<FlowApprovalDetailComponent>(drawerRef);
            if (!detail) return;
            detail.onSelectFlow(view, flow);
            const sub = detail.reloadFlows.subscribe(() => {
                this.reloadFlows();
                drawerRef.close();
            });
            drawerRef.afterClose.subscribe(() => sub.unsubscribe());
        });
    }

    onSelectFlow(flow: number) {
        this.page = 0;
        this.hasMore = true;
        this.loadFlows(this.selectedView, flow);
    }

    loadFlows(view: ApprovalView, flowId: number = null) {
        if (this.loading) return;
        this.loading = true;
        if (this.selectedView != view || this.selectFlow != flowId) {
            this.page = 0;
            this.hasMore = true;
        }
        this.selectedView = view;
        this.selectFlow = flowId;
        if (this.page == 0) {
            this.flowInstances = [];
            this.selectedInstance = null;
        }
        const keyword = this.keyword.trim();
        this.flowInstanceApiService.list({
            approvalView: this.selectedView,
            flowId,
            keyword: keyword || undefined,
            page: this.page,
            size: this.size
        }).subscribe({
            next: (res) => {
                const list = res.data.list || [];
                this.flowInstances = this.page == 0 ? list : [...this.flowInstances, ...list];
                if (list.length < this.size) {
                    this.hasMore = false;
                }
                this.loadTitles(list);
                // beside the list an instance opens by itself: the first, or after a reload the one that took
                // the place of what was just handled; an empty view empties the detail
                if (this.page == 0 && !this.isMobile()) {
                    this.selectedInstance = list[Math.min(this.restoreIndex, list.length - 1)] || null;
                    this.restoreIndex = 0;
                    this.approvalDetail.onSelectFlow(this.selectedView, this.selectedInstance);
                }
                // The filter and the counter describe the whole view, so a narrowed list leaves them as they were
                if (!flowId && !keyword) {
                    this.flowOptions = [...new Map(this.flowInstances.map(it => [it.eruptFlowConfig.id, it.eruptFlowConfig])).values()];
                    if (this.page == 0) {
                        this.counts[this.selectedView] = res.data.total ?? list.length;
                    }
                }
                this.loading = false;
            },
            error: () => {
                this.loading = false;
            }
        });
    }

    loadMore() {
        if (this.hasMore && !this.loading) {
            this.page++;
            this.loadFlows(this.selectedView, this.selectFlow);
        }
    }

    onScroll(event: any) {
        const element = event.target;
        if (element.scrollHeight - element.scrollTop <= element.clientHeight + 40) {
            this.loadMore();
        }
    }

    reloadFlows() {
        this.restoreIndex = Math.max(0, this.flowInstances.indexOf(this.selectedInstance));
        this.picked.clear();
        this.page = 0;
        this.hasMore = true;
        this.loadCounts();
        this.loadFlows(this.selectedView, this.selectFlow);
    }

    // A model's field titles are read from its form once, the first time one of its instances is listed
    private loadTitles(list: FlowInstance[]) {
        for (const erupt of new Set(list.map(it => it.erupt))) {
            if (!erupt || this.titles[erupt]) continue;
            this.titles[erupt] = {};
            this.flowApiService.eruptFlowBuild(erupt).subscribe(res => {
                const titles: Record<string, string> = {};
                for (const field of res.data?.eruptModel?.eruptFieldModels || []) {
                    titles[field.fieldName] = field.eruptFieldJson?.edit?.title;
                }
                this.titles[erupt] = titles;
            });
        }
    }

    // ── Batch ────────────────────────────────────────────────

    toggleBatch() {
        this.batch ? this.endBatch() : this.batch = true;
    }

    private endBatch() {
        this.batch = false;
        this.picked.clear();
        this.batchAction = null;
    }

    togglePick(flow: FlowInstance) {
        if (!batchable(flow)) return;
        this.picked.has(flow) ? this.picked.delete(flow) : this.picked.add(flow);
    }

    /** Picks every to-do on the list that a batch can decide, or none when all of them are picked */
    pickAll() {
        const all = this.flowInstances.filter(batchable);
        if (all.every(it => this.picked.has(it))) {
            this.picked.clear();
        } else {
            all.forEach(it => this.picked.add(it));
        }
    }

    askBatch(action: BatchAction) {
        this.batchReason = '';
        this.batchAction = action;
    }

    /** Decides the picked to-dos one after another with the same opinion, then says how many went through */
    runBatch() {
        const reason = this.batchReason.trim();
        const agree = this.batchAction === BatchAction.AGREE;
        const items = [...this.picked];
        if (!agree && !reason) {
            this.message.warning(this.i18n.fanyi('flow.warning.fill_reject_reason'));
            return;
        }
        if (agree && !reason && items.some(it => it.taskNodeInfo?.prop?.requireApprovalNote)) {
            this.message.warning(this.i18n.fanyi('flow.warning.fill_approve_opinion'));
            return;
        }
        this.batchRunning = true;
        from(items).pipe(
            concatMap(it => (agree
                ? this.flowInstanceApiService.agree(it.taskId, reason || null, null, undefined)
                : this.flowInstanceApiService.refuse(it.taskId, reason)
            ).pipe(map(res => res?.success !== false), catchError(() => of(false)))),
            toArray()
        ).subscribe(results => {
            const done = results.filter(Boolean).length;
            this.batchRunning = false;
            this.reasons.remember(reason);
            done === results.length
                ? this.message.success(`${this.i18n.fanyi('flow.batch.done')} ${done}`)
                : this.message.warning(`${this.i18n.fanyi('flow.batch.done')} ${done} / ${results.length}`);
            this.endBatch();
            this.reloadFlows();
        });
    }

    /** How long a to-do has been with me (with the instance, for a server that does not say) */
    wait(instance: FlowInstance): Waited | null {
        return waited(instance.taskCreateTime || instance.createTime);
    }

    /** What an instance is about: its subtitle fields with their values */
    facts(instance: FlowInstance): { field: string; value: any }[] {
        let facts = this.factsOf.get(instance);
        if (!facts) {
            this.factsOf.set(instance, facts = instanceFacts(instance));
        }
        return facts;
    }

    protected readonly ApprovalView = ApprovalView;

    protected readonly getAvatarColor = getAvatarColor;

    protected readonly getStatusColor = getStatusColor;

    protected readonly isChange = isChange;

    protected readonly briefTime = briefTime;

    protected readonly batchable = batchable;

    protected readonly BatchAction = BatchAction;
}
