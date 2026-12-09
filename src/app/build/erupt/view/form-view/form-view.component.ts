import {Component, Input, DoCheck, Inject, OnDestroy, OnInit, ViewChild} from "@angular/core";
import {ActivatedRoute} from "@angular/router";
import {of, Subscription} from "rxjs";
import {DataService} from "@shared/service/data.service";
import {DataHandlerService} from "../../service/data-handler.service";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {OperationMode, OperationType, Scene} from "../../model/erupt.enum";
import {EditTypeComponent} from "../../components/edit-type/edit-type.component";
import {I18NService} from "@core";
import {NzMessageService} from "ng-zorro-antd/message";
import {NzModalService} from "ng-zorro-antd/modal";
import {ReuseTabMatchMode, ReuseTabService} from "@delon/abc/reuse-tab";
import {Status} from "../../model/erupt-api.model";
import {RowOperation} from "../../model/erupt.model";
import {OperationService} from "../../service/operation.service";
import {PageDescMode} from "@shared/component/page-desc/page-desc.component";

@Component({
    standalone: false,
    selector: "erupt-form-view",
    templateUrl: "./form-view.component.html",
    styleUrls: ["./form-view.component.less"]
})
export class FormViewComponent implements OnInit, DoCheck, OnDestroy {

    eruptBuildModel: EruptBuildModel;
    eruptName: string;
    loading: boolean = false;
    saving: boolean = false;
    readonly Scene = Scene;
    readonly PageDescMode = PageDescMode;

    @ViewChild("eruptEdit", {static: false}) eruptEditComponent: EditTypeComponent;

    private router$: Subscription;

    constructor(
        private route: ActivatedRoute,
        private dataService: DataService,
        private dataHandlerService: DataHandlerService,
        private i18n: I18NService,
        public operation: OperationService,
        private reuseTab: ReuseTabService,
        @Inject(NzModalService) private modal: NzModalService,
        @Inject(NzMessageService) private msg: NzMessageService
    ) {
    }

    // the model, for a tree / form placed in another page (a tab); else the route's
    @Input() name: string;

    ngOnInit(): void {
        // a tab of a tabs page hands the model in; the page of its own takes it from the route
        const params$ = this.name ? of({name: this.name}) : this.route.params;
        this.router$ = params$.subscribe((params: any) => {
            this.eruptBuildModel = null;
            this.eruptName = params.name;
            this.loading = true;
            this.dataService.getEruptBuild(this.eruptName).subscribe(eb => {
                this.dataHandlerService.initErupt(eb);
                this.eruptBuildModel = eb;
                this.loadFormData();
            });
        });
    }

    private loadFormData(): void {
        this.dataHandlerService.emptyEruptValue(this.eruptBuildModel);
        this.loading = true;
        this.dataService.getFormViewData(this.eruptName).subscribe(data => {
            if (data) {
                this.dataHandlerService.objectToEruptValue(data, this.eruptBuildModel);
            }
            setTimeout(() => {
                this.loading = false;
                this.saved = this.serialize();
                this.checked = false;
            }, 50);
        }, () => {
            this.loading = false;
        });
    }

    save(): void {
        if (this.loading) {
            this.msg.warning(this.i18n.fanyi('global.update.loading.hint'));
            return;
        }
        // from now on the bar counts the required fields still empty
        this.checked = true;
        const missing = this.eruptEditComponent.missing();
        if (missing.length) {
            this.msg.warning(missing[0].eruptFieldJson.edit.title + " " + this.i18n.fanyi("edit_type.step_required"));
            this.eruptEditComponent.locate(missing[0]);
            return;
        }
        if (!this.eruptEditComponent.eruptEditValidate()) {
            return;
        }
        const data = this.dataHandlerService.eruptValueToObject(this.eruptBuildModel);
        this.saving = true;
        const sent = this.serialize();
        this.dataService.saveFormViewData(this.eruptName, data).subscribe(res => {
            this.saving = false;
            if (!res || (res.status !== Status.ERROR && res.status !== Status.WARNING)) {
                this.saved = sent;
                this.checked = false;
            }
            if (res) {
                if (res.status === Status.SUCCESS) {
                    this.msg.success(res.message || this.i18n.fanyi('global.update.success'));
                } else if (res.status === Status.ERROR) {
                    this.msg.error(res.message);
                } else if (res.status === Status.WARNING) {
                    this.msg.warning(res.message);
                } else {
                    this.msg.success(this.i18n.fanyi('global.update.success'));
                }
            } else {
                this.msg.success(this.i18n.fanyi('global.update.success'));
            }
        }, () => {
            this.saving = false;
        });
    }

    // the model's custom operations a form view can run: it holds no record, so those that need none
    get operations(): RowOperation[] {
        return (this.eruptBuildModel.eruptModel.eruptJson.rowOperation || [])
            .filter(ro => ro.mode === OperationMode.BUTTON || ro.type === OperationType.TPL);
    }

    get folded(): boolean {
        return this.operations.some(ro => ro.fold && this.operation.shown(ro, this.values));
    }

    // what the form holds, for the conditions of the operations
    values: any = {};

    // what the form held when it was loaded or last saved, serialized
    private saved: string;

    // the form differs from what is stored
    dirty: boolean = false;

    // a save was tried: the bar counts the required fields still empty
    checked: boolean = false;

    missing: number = 0;

    ngDoCheck(): void {
        if (!this.eruptBuildModel || this.loading) {
            this.dirty = false;
            return;
        }
        this.values = this.dataHandlerService.eruptValueToObject(this.eruptBuildModel);
        this.dirty = this.saved !== undefined && this.serialize() !== this.saved;
        this.missing = this.checked && this.eruptEditComponent ? this.eruptEditComponent.missing().length : 0;
    }

    private serialize(): string {
        return JSON.stringify(this.dataHandlerService.eruptValueToObject(this.eruptBuildModel));
    }

    locateMissing(): void {
        const field = this.eruptEditComponent.missing()[0];
        if (field) {
            this.eruptEditComponent.locate(field);
        }
    }

    // True when the form may be left: nothing changed, or the user chose to discard. With page
    // tabs on (any mode but URL, which startup pairs with excluding every page) the form is kept
    // alive and still there on return, so nothing is asked.
    canLeave(): boolean | Promise<boolean> {
        if (!this.dirty || this.reuseTab.mode !== ReuseTabMatchMode.URL) {
            return true;
        }
        return this.confirmDiscard();
    }

    private confirmDiscard(): Promise<boolean> {
        return new Promise(resolve => this.modal.confirm({
            nzTitle: this.i18n.fanyi("form.unsaved.confirm"),
            nzOkText: this.i18n.fanyi("form.unsaved.discard"),
            nzOkDanger: true,
            nzOnOk: () => resolve(true),
            nzOnCancel: () => resolve(false)
        }));
    }

    operate(ro: RowOperation): void {
        if (this.operation.allowed(ro, this.values)) {
            this.operation.run(this.eruptBuildModel, ro, [], {row: this.values});
        }
    }

    // back to what is stored; changes not saved yet are only dropped on request
    async reset(): Promise<void> {
        if (!this.dirty || await this.confirmDiscard()) {
            this.loadFormData();
        }
    }

    ngOnDestroy(): void {
        this.router$.unsubscribe();
    }
}
