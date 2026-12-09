import {Injectable, inject} from "@angular/core";
import {ClipboardService} from '@shared/service/clipboard.service';
import {ModalButtonOptions, ModalOptions, NzModalRef, NzModalService, NzModalState} from "ng-zorro-antd/modal";
import {NzMessageService} from "ng-zorro-antd/message";
import {SettingsService} from "@delon/theme";
import {I18NService} from "@core";
import {EditComponent} from "../view/edit/edit.component";
import {Scene} from "../model/erupt.enum";
import {EruptBuildModel} from "../model/erupt-build.model";
import {FORM_PANEL_MODE_KEY, FormPanelMode, formPanelModeOf} from "@shared/model/form-panel";

// localStorage key of the dragged side-panel width (one per form width class)
const SIDE_WIDTH_KEY = "erupt-form-panel:side-width";

const SIDE_MIN_WIDTH = 360;

// The dialog stays 24px clear of the window's top and bottom at its tallest; where it hangs
// when shorter is the wrap class's to say (form-panel.less). Its title and buttons take about 112px.
const CENTER_MAX_HEIGHT = "calc(100vh - 160px)";

// localStorage key of the dragged width of the centered dialog, one per model
const CENTER_WIDTH_KEY = "erupt-form-panel:center-width:";

export type FormStep = 1 | -1;

export interface FormParams {
    eruptBuildModel: EruptBuildModel;
    behavior: Scene;
    id?: any;
    readonly?: boolean;
    prefillData?: object;
    // values laid over the init value of a new record (the search bar's fillAdd conditions)
    fillData?: object;
    header?: object;
    // the field whose tab the form opens on
    tab?: string;
}

// Previous / next record browsing, implemented by the list that opened the panel.
export interface FormNavigator {
    // 1-based position of the record in the whole list, for the "n / total" readout
    position(): { index: number; total: number } | undefined;
    canStep(step: FormStep): boolean;
    // resolves the adjacent record, paging the list when needed; undefined at either end
    step(step: FormStep): Promise<any | undefined>;
    // reopens the panel on that record in the same role (view / edit)
    open(record: any, ref: NzModalRef<EditComponent>): void;
}

// An extra record action offered in the title bar's "more" menu (print, export, ...).
export interface FormAction {
    label: string;
    icon: string;
    run: (ref: NzModalRef<EditComponent>) => void;
}

export interface FormModalOptions {
    title: string;
    params: FormParams;
    // single-column form (FormSize.FULL_LINE): narrower panel
    fullLine?: boolean;
    // opener identity; an open side view panel is only recycled for the same owner
    owner?: object;
    // load into this open panel instead of creating one (record browsing, view <-> edit)
    into?: NzModalRef<EditComponent>;
    navigator?: FormNavigator;
    // switches the panel between view and edit in place; absent when not permitted
    toggleEdit?: (ref: NzModalRef<EditComponent>) => void;
    // deep link to this record, offered as "copy link" in the more menu
    link?: string;
    // AI assistant scoped to this record
    ai?: (ref: NzModalRef<EditComponent>) => void;
    // comment stream of this record (erupt-comment module)
    comment?: (ref: NzModalRef<EditComponent>) => void;
    // change history of this record (erupt-revision module)
    revision?: (ref: NzModalRef<EditComponent>) => void;
    // delete this record; asked for confirmation first (text is the popconfirm title)
    remove?: { confirm: string; run: (ref: NzModalRef<EditComponent>) => void };
    // further actions in the "more" menu
    more?: FormAction[];
    okText?: string;
    // custom footer; omit for the default OK / Cancel pair
    footer?: (ref: NzModalRef<EditComponent>) => ModalButtonOptions[];
    onOk?: (ref: NzModalRef<EditComponent>) => Promise<boolean> | boolean;
}

interface PanelEntry {
    opts: FormModalOptions;
}

/**
 * Opens the record form (EditComponent) in one nz-modal that can be re-skinned at runtime
 * into three forms (FormPanelMode): centered dialog, side panel, fullscreen. Switching only
 * updates the modal config, so the loaded form and any unsaved input survive.
 *
 * In side mode a read-only panel lets clicks through to the list behind it; the next
 * view / edit request from the same owner is loaded into that panel instead of stacking.
 * Closing, stepping to another record or leaving edit mode first asks to discard unsaved input.
 */
@Injectable()
export class FormModalService {

    private clipboard = inject(ClipboardService);

    private readonly panels = new Map<NzModalRef<EditComponent>, PanelEntry>();

    constructor(private modal: NzModalService,
                private msg: NzMessageService,
                private i18n: I18NService,
                private settingSrv: SettingsService) {
    }

    get mode(): FormPanelMode {
        return formPanelModeOf(this.settingSrv.layout);
    }

    open(opts: FormModalOptions): NzModalRef<EditComponent> {
        const target = opts.into ?? this.recyclable(opts.owner);
        if (target) {
            this.panels.get(target).opts = opts;
            this.apply(target, opts);
            target.getContentComponent().reload();
            return target;
        }
        const ref = this.modal.create<EditComponent>({nzContent: EditComponent});
        this.panels.set(ref, {opts});
        ref.afterClose.subscribe(() => this.panels.delete(ref));
        const comp = ref.getContentComponent();
        comp.panelModeChange.subscribe(mode => this.switchMode(ref, mode));
        comp.panelResize.subscribe(width => this.resize(ref, width));
        comp.stepRecord.subscribe(step => this.step(ref, step));
        comp.toggleEdit.subscribe(() => this.toggleEdit(ref));
        this.apply(ref, opts);
        return ref;
    }

    // Everything that may change between two requests, applied to a fresh or recycled modal.
    private apply(ref: NzModalRef<EditComponent>, opts: FormModalOptions) {
        const comp = ref.getContentComponent();
        const p = opts.params;
        comp.eruptBuildModel = p.eruptBuildModel;
        comp.behavior = p.behavior;
        comp.id = p.id;
        comp.readonly = !!p.readonly;
        comp.prefillData = p.prefillData;
        comp.fillData = p.fillData;
        comp.header = p.header || {};
        comp.tab = p.tab;
        comp.title = opts.title;
        comp.panelMode = this.mode;
        comp.navigator = opts.navigator;
        comp.canToggleEdit = !!opts.toggleEdit;
        comp.aiAction = opts.ai ? () => opts.ai(ref) : undefined;
        comp.commentAction = opts.comment ? () => opts.comment(ref) : undefined;
        comp.revisionAction = opts.revision ? () => opts.revision(ref) : undefined;
        comp.removeAction = opts.remove ? {confirm: opts.remove.confirm, run: () => opts.remove.run(ref)} : undefined;
        comp.menuActions = [
            ...(opts.link ? [{label: this.i18n.fanyi("global.copy_link"), icon: "link", run: () => this.copyLink(ref)}] : []),
            ...(opts.more || []).map(a => ({label: a.label, icon: a.icon, run: () => a.run(ref)}))
        ];
        comp.footerButtons = opts.footer?.(ref);
        comp.okText = opts.okText;
        // editable forms must be dismissed explicitly
        const locked = !comp.readonly;
        ref.updateConfig({
            nzTitle: comp.titleTpl,
            nzFooter: comp.footerTpl,
            nzMaskClosable: !locked,
            nzKeyboard: !locked,
            nzOnOk: opts.onOk ? () => opts.onOk(ref) : undefined,
            nzOnCancel: () => this.confirmDiscard(ref),
            ...this.modeConfig(this.mode, !!opts.fullLine, comp.readonly, this.erupt(ref))
        });
    }

    private switchMode(ref: NzModalRef<EditComponent>, mode: FormPanelMode) {
        this.settingSrv.setLayout(FORM_PANEL_MODE_KEY, mode);
        const comp = ref.getContentComponent();
        comp.panelMode = mode;
        ref.updateConfig(this.modeConfig(mode, this.fullLine(ref), comp.readonly, this.erupt(ref)));
    }

    private async step(ref: NzModalRef<EditComponent>, step: FormStep) {
        const nav = this.panels.get(ref)?.opts.navigator;
        if (!nav?.canStep(step) || !await this.confirmDiscard(ref)) return;
        const record = await nav.step(step);
        if (record !== undefined) nav.open(record, ref);
    }

    private async toggleEdit(ref: NzModalRef<EditComponent>) {
        const toggle = this.panels.get(ref)?.opts.toggleEdit;
        if (toggle && await this.confirmDiscard(ref)) toggle(ref);
    }

    private copyLink(ref: NzModalRef<EditComponent>) {
        const link = this.panels.get(ref)?.opts.link;
        if (!link) return;
        // not copied (clipboard refused on http and selection copy blocked): show the link instead
        this.clipboard.copy(link).then(ok => ok || this.msg.info(link, {nzDuration: 8000}));
    }

    // True when the panel may be left: nothing changed, or the user chose to discard.
    private confirmDiscard(ref: NzModalRef<EditComponent>): Promise<boolean> {
        if (!ref.getContentComponent().isDirty()) return Promise.resolve(true);
        return new Promise(resolve => this.modal.confirm({
            nzTitle: this.i18n.fanyi("form.unsaved.confirm"),
            nzOkText: this.i18n.fanyi("form.unsaved.discard"),
            nzOkDanger: true,
            nzOnOk: () => resolve(true),
            nzOnCancel: () => resolve(false)
        }));
    }

    // A dragged width: applied live and remembered for the next panel of that presentation.
    private resize(ref: NzModalRef<EditComponent>, width: number) {
        if (!(width >= SIDE_MIN_WIDTH)) return;
        const fullLine = this.fullLine(ref);
        const side = ref.getContentComponent().panelMode === FormPanelMode.SIDE;
        try {
            localStorage.setItem(side ? this.key(SIDE_WIDTH_KEY, fullLine) : CENTER_WIDTH_KEY + this.erupt(ref), String(width));
        } catch {
        }
        // (the centered dialog also leaves its width class for the dragged width)
        ref.updateConfig(side ? {nzWidth: width} : this.modeConfig(FormPanelMode.CENTER, fullLine, false, this.erupt(ref)));
    }

    // the model whose form the panel shows
    private erupt(ref: NzModalRef<EditComponent>): string {
        return this.panels.get(ref)?.opts.params.eruptBuildModel.eruptModel.eruptName;
    }

    private fullLine(ref: NzModalRef<EditComponent>): boolean {
        return !!this.panels.get(ref)?.opts.fullLine;
    }

    private key(key: string, fullLine: boolean): string {
        return fullLine ? key + ":full-line" : key;
    }

    private savedSideWidth(fullLine: boolean): number | undefined {
        const saved = Number(localStorage.getItem(this.key(SIDE_WIDTH_KEY, fullLine)));
        return saved >= SIDE_MIN_WIDTH ? saved : undefined;
    }

    private savedCenterWidth(erupt: string): number | undefined {
        const saved = Number(localStorage.getItem(CENTER_WIDTH_KEY + erupt));
        return saved >= SIDE_MIN_WIDTH ? saved : undefined;
    }

    // An open, read-only side panel of this owner that the next request can reuse.
    private recyclable(owner?: object): NzModalRef<EditComponent> | undefined {
        for (const [ref, entry] of this.panels) {
            const comp = ref.getContentComponent();
            if (entry.opts.owner === owner && ref.getState() === NzModalState.OPEN
                && comp.panelMode === FormPanelMode.SIDE && comp.readonly) {
                return ref;
            }
        }
        return undefined;
    }

    // Modal config for one presentation. Layout lives in styles/form-panel.less under the
    // wrap class; only what nz-modal binds inline (width / style / mask) is set here.
    private modeConfig(mode: FormPanelMode, fullLine: boolean, readonly: boolean, erupt: string): Partial<ModalOptions> {
        const wrap = "erupt-form-panel erupt-form-panel--" + mode;
        switch (mode) {
            case FormPanelMode.FULL:
                return {
                    nzWrapClassName: wrap,
                    nzWidth: "100vw",
                    nzStyle: {top: 0, margin: 0, paddingBottom: 0, maxWidth: "100vw"},
                    nzDraggable: false,
                    nzBodyStyle: {},
                    nzMaskStyle: {}
                };
            case FormPanelMode.SIDE:
                return {
                    // view panels let the list behind stay clickable (see recyclable)
                    nzWrapClassName: wrap + (readonly ? " erupt-form-panel--passthrough" : ""),
                    nzWidth: this.savedSideWidth(fullLine) ?? (fullLine ? 560 : "min(75vw, 1080px)"),
                    nzStyle: {top: 0, margin: 0, marginInlineStart: "auto", paddingBottom: 0, maxWidth: "100vw"},
                    nzDraggable: false,
                    nzBodyStyle: {},
                    nzMaskStyle: readonly ? {pointerEvents: "none", background: "transparent"} : {}
                };
            default: {
                // a dragged width takes the place of the width class
                const width = this.savedCenterWidth(erupt);
                return {
                    nzWrapClassName: wrap + (fullLine || width ? "" : " modal-lg edit-modal-lg"),
                    nzWidth: width ?? (fullLine ? 550 : null),
                    nzStyle: {top: 0, margin: 0, paddingBottom: 0, maxWidth: "calc(100vw - 16px)"},
                    nzDraggable: true,
                    // never taller than the window: a long form scrolls inside, under a title and buttons that stay in sight
                    nzBodyStyle: {maxHeight: CENTER_MAX_HEIGHT, overflow: "auto"},
                    nzMaskStyle: {}
                };
            }
        }
    }
}
