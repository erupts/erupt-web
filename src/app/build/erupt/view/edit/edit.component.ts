import {Component, ElementRef, EventEmitter, Inject, Input, OnInit, Output, TemplateRef, ViewChild} from "@angular/core";
import {NzResizeDirection, NzResizeEvent} from "ng-zorro-antd/resizable";
import {ModalButtonOptions} from "ng-zorro-antd/modal";
import {Scene} from "../../model/erupt.enum";
import {FormPanelMode} from "@shared/model/form-panel";
import type {FormNavigator, FormStep} from "../../service/form-modal.service";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {DataHandlerService} from "../../service/data-handler.service";
import {EditTypeComponent} from "../../components/edit-type/edit-type.component";
import {DataService} from "@shared/service/data.service";
import {I18NService} from "@core";
import {NzMessageService} from "ng-zorro-antd/message";
import {AI_ICON} from "@shared/util/ai-icon";

@Component({
    standalone: false,
    selector: "erupt-edit",
    templateUrl: "./edit.component.html",
    styleUrls: ["./edit.component.less"]
})
export class EditComponent implements OnInit {

    loading: boolean = false;

    @Input() behavior: Scene = Scene.ADD;

    @Output() save = new EventEmitter();

    @Input() eruptBuildModel: EruptBuildModel;

    @Input() id: any;

    @Input() size: "large" | "small" | "default" = "large";

    @Input() readonly: boolean = false;

    @Input() header: object = {};

    @Input() prefillData?: object;

    // laid over the init value of a new record
    @Input() fillData?: object;

    @ViewChild("eruptEdit", {static: false}) eruptEditComponent: EditTypeComponent;

    // ---- modal title with the panel-mode switch (installed as nzTitle by FormModalService) ----

    @Input() title: string;

    panelMode: FormPanelMode = FormPanelMode.CENTER;

    @Output() panelModeChange = new EventEmitter<FormPanelMode>();

    @ViewChild("titleTpl", {static: true}) titleTpl: TemplateRef<{}>;

    readonly FormPanelMode = FormPanelMode;

    readonly panelModes: { mode: FormPanelMode; i18n: string }[] = [
        {mode: FormPanelMode.CENTER, i18n: "form.panel.center"},
        {mode: FormPanelMode.SIDE, i18n: "form.panel.side"},
        {mode: FormPanelMode.FULL, i18n: "global.fullscreen"}
    ];

    // new panel (modal) width requested by dragging an edge: the side panel's inner edge, or
    // either side of the centered dialog
    @Output() panelResize = new EventEmitter<number>();

    readonly SIDE_HANDLES: NzResizeDirection[] = ["left"];

    readonly CENTER_HANDLES: NzResizeDirection[] = ["left", "right"];

    private resizeFrame = -1;

    // sizes when the drag began: the centered dialog grows on both sides, so deltas are taken from the start
    private resizeStart?: { modal: number; width: number };

    // ---- record workbench actions, all handled by FormModalService ----

    navigator?: FormNavigator;

    @Output() stepRecord = new EventEmitter<FormStep>();

    canToggleEdit = false;

    @Output() toggleEdit = new EventEmitter<void>();

    // record actions installed by FormModalService (already bound to the modal ref)
    aiAction?: () => void;

    readonly AI_ICON = AI_ICON;

    commentAction?: () => void;

    revisionAction?: () => void;

    removeAction?: { confirm: string; run: () => void };

    menuActions: { label: string; icon: string; run: () => void }[] = [];

    // serialized form values right after loading; compared on close to detect unsaved input
    private snapshot?: string;

    // ---- modal footer (installed as nzFooter by FormModalService) ----
    // nz-modal's built-in footer snapshots its buttons once, so a recycled panel would keep
    // acting on the previous record; this template re-renders with the panel instead.

    @ViewChild("footerTpl", {static: true}) footerTpl: TemplateRef<{}>;

    // custom buttons; undefined renders the default Cancel / OK pair
    footerButtons?: ModalButtonOptions[];

    okText?: string;

    // nz-modal semantics: show / disabled / loading may be values or functions of the content
    buttonProp(button: ModalButtonOptions, key: "show" | "disabled" | "loading"): boolean {
        const value = button[key];
        return typeof value === "function" ? (value as Function).call(button, this) : value;
    }

    // nz-modal semantics: onClick is called as a method of the button object with the content
    // component; an async handler keeps the button spinning until it settles (autoLoading)
    clickButton(button: ModalButtonOptions) {
        if (!button.onClick || this.buttonProp(button, "loading")) return;
        const result = button.onClick.call(button, this);
        if (button.autoLoading !== false && result instanceof Promise) {
            button.loading = true;
            result.finally(() => button.loading = false);
        }
    }

    constructor(
        @Inject(NzMessageService)
        private msg: NzMessageService,
        private dataService: DataService,
        private i18n: I18NService,
        private dataHandlerService: DataHandlerService,
        private elRef: ElementRef<HTMLElement>) {

    }

    onPanelResizeStart({mouseEvent, direction}: NzResizeEvent) {
        const host = this.elRef.nativeElement.querySelector(".erupt-form-body") || this.elRef.nativeElement;
        const modal = host.closest(".ant-modal");
        if (!modal) return;
        // what nz-resizable would report for the pointer where it is now: the grip sits on the
        // panel's edge, off the form's own, so widths are deltas from this and not from the form's
        const rect = host.getBoundingClientRect();
        const point = "touches" in mouseEvent ? mouseEvent.touches[0] : mouseEvent;
        this.resizeStart = {
            modal: modal.getBoundingClientRect().width,
            // (a left grip is measured by nz-resizable from the form's own width)
            width: direction === "left" ? rect.width : point.clientX - rect.left
        };
    }

    onPanelResize({width}: NzResizeEvent) {
        cancelAnimationFrame(this.resizeFrame);
        this.resizeFrame = requestAnimationFrame(() => {
            const start = this.resizeStart;
            if (!start) return;
            // the dialog is centered: it widens by twice what its edge is dragged
            const grow = this.panelMode === FormPanelMode.SIDE ? 1 : 2;
            this.panelResize.emit(Math.round(start.modal + (width - start.width) * grow));
        });
    }

    ngOnInit() {
        this.snapshot = undefined;
        this.dataHandlerService.emptyEruptValue(this.eruptBuildModel);
        if (this.behavior == Scene.ADD) {
            if (this.prefillData) {
                this.dataHandlerService.objectToEruptValue(this.prefillData, this.eruptBuildModel);
                this.takeSnapshot();
            } else {
                this.loading = true;
                this.dataService.getInitValue(this.eruptBuildModel.eruptModel.eruptName, null, this.header).subscribe(data => {
                    this.dataHandlerService.objectToEruptValue({...data, ...this.fillData}, this.eruptBuildModel);
                    this.loading = false;
                    this.takeSnapshot();
                }, () => {
                    this.loading = false;
                });
            }
        } else {
            this.loading = true;
            this.dataService.queryEruptDataById(this.eruptBuildModel.eruptModel.eruptName, this.id, !this.readonly).subscribe(data => {
                this.dataHandlerService.objectToEruptValue(data, this.eruptBuildModel);
                // prevent @Onchange from being triggered during data loading in edit mode, which could inadvertently modify DB data (in ADD mode it must run due to data initialization requirements)
                setTimeout(() => {
                    this.loading = false;
                    this.takeSnapshot();
                }, 50)
            });
        }
    }

    private serialize(): string | undefined {
        try {
            return JSON.stringify(this.dataHandlerService.eruptValueToObject(this.eruptBuildModel));
        } catch {
            return undefined;
        }
    }

    private takeSnapshot() {
        this.snapshot = this.serialize();
    }

    // Editable form whose values differ from what was loaded.
    isDirty(): boolean {
        if (this.readonly || this.snapshot === undefined) return false;
        return this.serialize() !== this.snapshot;
    }

    reload(): void {
        this.ngOnInit();
    }

    beforeSaveValidate(): boolean {
        if (this.loading) {
            this.msg.warning(this.i18n.fanyi('global.update.loading.hint'));
            return false;
        } else {
            return this.eruptEditComponent.eruptEditValidate();
        }
    }


}
