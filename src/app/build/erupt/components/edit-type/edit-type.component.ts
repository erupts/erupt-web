import {Component, DoCheck, HostBinding, Inject, Input, KeyValueDiffers, OnDestroy, OnInit, TemplateRef, ViewChild, inject, ElementRef, OnChanges, SimpleChanges} from '@angular/core';
import {ClipboardService} from '@shared/service/clipboard.service';
import {CdkDragDrop, moveItemInArray} from "@angular/cdk/drag-drop";
import {Edit, EruptFieldModel, FormCtrl} from "../../model/erupt-field.model";
import {
    AttachmentEnum,
    ChoiceEnum,
    EditType,
    FormSize,
    HtmlEditTypeEnum,
    MultiChoiceEnum,
    Scene
} from "../../model/erupt.enum";
import {DataService} from "@shared/service/data.service";
import {EruptModel} from "../../model/erupt.model";
import {colRules} from "@shared/model/util.model";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {EruptApiModel, Status} from "../../model/erupt-api.model";
import {IframeHeight} from "@shared/util/window.util";
import {DA_SERVICE_TOKEN, ITokenService} from "@delon/auth";
import {I18NService} from "@core";
import {NzModalService} from "ng-zorro-antd/modal";
import {NzMessageService} from "ng-zorro-antd/message";
import {NzUploadFile} from "ng-zorro-antd/upload";
import {NzImageService} from "ng-zorro-antd/image";
import {DataHandlerService} from "../../service/data-handler.service";
import {BehaviorSubject, distinctUntilChanged, skip, Subscription} from "rxjs";
import {FieldErrors, FieldErrorsEvent} from "@shared/model/field-error";
import {numberLimits, numberRefusal, refusedNumber} from "../../util/number-limit";
import {SignaturePadComponent} from "../signature-pad/signature-pad.component";
import {AiAssistVariant} from "../ai-assist/ai-assist.component";

@Component({
    standalone: false,
    selector: "erupt-edit-type",
    templateUrl: "./edit-type.component.html",
    styleUrls: ["./edit-type.component.less"]
})
export class EditTypeComponent implements OnInit, OnChanges, OnDestroy, DoCheck {

    private clipboard = inject(ClipboardService);

    @Input() loading: boolean = false;

    //important
    @Input() eruptBuildModel: EruptBuildModel;

    //UI
    @Input() col = colRules[3];

    // the columns of each span, worked out once per form width
    private spanned = new WeakMap<object, Record<number, typeof colRules[1]>>();

    //UI
    @Input() size: "large" | "small" | "default" = "large";

    //UI
    @Input() layout: "horizontal" | "vertical" = "vertical";

    //Behavior
    @Input() mode: Scene | null;

    @Input() parentEruptName: string;

    // the records this form is nested in, outermost first: titles the dialogs of its sub-tables
    @Input() trail: string[];

    @Input() readonly: boolean = false;

    // Runs the form (linkage rules, change handlers, validation) without drawing it: the host
    // places the fields itself by stamping fieldRenderer, e.g. one per table cell (see TabGridComponent)
    @HostBinding("class.erupt-edit-headless")
    @Input() headless: boolean = false;

    // draws one field with its control; bound to this form whatever view it is stamped into
    @ViewChild("fieldRenderer", {static: true}) fieldRenderer: TemplateRef<{ $implicit: EruptFieldModel }>;

    private dynamicByFieldModels: EruptFieldModel[];

    eruptModel: EruptModel;

    editType = EditType;

    aiVariant = AiAssistVariant;

    htmlEditorType = HtmlEditTypeEnum;

    choiceEnum = ChoiceEnum;

    multiChoiceEnum = MultiChoiceEnum;

    attachmentEnum = AttachmentEnum;

    uploadFilesStatus: { [key: string]: boolean } = {};

    buttonLoading: { [key: string]: boolean } = {};

    divideCollapsed: { [key: string]: boolean } = {};

    private divideGroupMap: Map<string, string> = new Map();

    divideGroupFields: Map<string, EruptFieldModel[]> = new Map();

    divideGroupedFieldSet: Set<string> = new Set();

    // field name -> group name
    private fieldToGroupMap: Map<string, string> = new Map();

    // step wizard mode (layout.formSteps): each DIVIDE field becomes a step
    formSteps: boolean = false;

    steps: EruptFieldModel[] = [];

    currentStep: number = 0;

    // DIVIDE field name -> step index
    private stepIndexMap: Map<string, number> = new Map();

    tabErupts: {
        key: string,
        value: EruptBuildModel
    }[] = [];

    // the field whose tab is open first
    @Input() tab?: string;

    tabIndex = 0;

    // ---- TPL bridge ----
    // A TPL field is an isolated iframe, so it cannot see the form around it.
    // These fields carry a postMessage channel that hands the iframe the current
    // form values (once on load, then on every change) and lets it write back.
    private tplFrames: { el: HTMLIFrameElement, fieldName: string }[] = [];

    private tplPushTimer: any;

    private tplDirty: boolean = false;

    private host = inject(ElementRef);

    private fieldErrors: Subscription;

    // the fields marked by the last server refusal
    private marked: Edit[] = [];

    constructor(public dataService: DataService,
                private i18n: I18NService,
                private differs: KeyValueDiffers,
                private dataHandlerService: DataHandlerService,
                @Inject(DA_SERVICE_TOKEN) public tokenService: ITokenService,
                @Inject(NzModalService) private modal: NzModalService,
                @Inject(NzMessageService) private msg: NzMessageService,
                private imageService: NzImageService) {
    }

    // The grid a field takes: the form's own, times the columns it spans (edit.colSpan, 1 to 3),
    // never more than the row
    cols(field: EruptFieldModel): typeof colRules[1] {
        const span = Math.min(Math.max(Math.floor(field.eruptFieldJson.edit.colSpan) || 1, 1), 3);
        if (span === 1) {
            return this.col;
        }
        let bySpan = this.spanned.get(this.col);
        if (!bySpan) {
            this.spanned.set(this.col, bySpan = {});
        }
        return bySpan[span] ??= <typeof colRules[1]>Object.fromEntries(
            Object.entries(this.col).map(([size, width]) => [size, Math.min(<number>width * span, 24)]));
    }

    // A field the user's field permissions require in this form (edit.requireIn) is required on
    // top of the model's own notNull, which the model keeps for its other forms
    ngOnChanges(changes: SimpleChanges) {
        // the host has read the record into the form
        if (changes['loading'] && !changes['loading'].firstChange && !this.loading) this.settle();
        if (!changes['mode'] && !changes['eruptBuildModel']) return;
        for (const model of this.eruptBuildModel?.eruptModel?.eruptFieldModels || []) {
            const edit = model.eruptFieldJson.edit;
            if (!edit?.requireIn) continue;
            edit.requireIn.model ??= !!edit.notNull;
            edit.notNull = edit.requireIn.model || this.requiredHere(model);
        }
    }

    private requiredHere(model: EruptFieldModel): boolean {
        const requireIn = model.eruptFieldJson.edit?.requireIn;
        return !!requireIn && (this.mode === Scene.ADD ? requireIn.add : this.mode === Scene.EDIT && requireIn.edit);
    }

    ngOnInit() {
        this.eruptModel = this.eruptBuildModel.eruptModel;
        this.fieldErrors = FieldErrors.changes.subscribe(e => this.showFieldErrors(e));
        let layout = this.eruptModel.eruptJson.layout;
        if (layout && layout.formSize == FormSize.FULL_LINE) {
            this.col = colRules[1];
        }
        // Build divide group map: DIVIDE-to-DIVIDE implicit grouping
        const fieldModelMap = this.eruptModel.eruptFieldModelMap;
        let currentDivide: string = null;
        for (let model of this.eruptModel.eruptFieldModels) {
            if (model.eruptFieldJson.edit?.type === EditType.DIVIDE) {
                currentDivide = model.fieldName;
            } else if (model.eruptFieldJson.edit?.type === EditType.GROUP) {
                if (currentDivide) {
                    this.divideGroupMap.set(model.fieldName, currentDivide);
                }
                // GROUP: explicit field list panel
                const fields = model.eruptFieldJson.edit.groupType?.fields;
                if (fields?.length) {
                    const grouped: EruptFieldModel[] = [];
                    for (let fn of fields) {
                        const fm = fieldModelMap.get(fn);
                        if (fm) {
                            grouped.push(fm);
                            this.divideGroupedFieldSet.add(fn);
                            this.fieldToGroupMap.set(fn, model.fieldName);
                        }
                    }
                    this.divideGroupFields.set(model.fieldName, grouped);
                    if (model.eruptFieldJson.edit.groupType?.collapsed) {
                        this.divideCollapsed[model.fieldName] = true;
                    }
                }
            } else if (currentDivide && model.eruptFieldJson.edit?.title) {
                // membership follows declaration order alone: a field a @Dynamic rule hid in an
                // earlier form still belongs to this divide, and would otherwise land in step 0
                // the next time the rule shows it
                this.divideGroupMap.set(model.fieldName, currentDivide);
            }
        }
        if (layout && layout.formSteps) {
            this.steps = this.eruptModel.eruptFieldModels.filter(m =>
                m.eruptFieldJson.edit?.type === EditType.DIVIDE && m.eruptFieldJson.edit.show && m.eruptFieldJson.edit.title);
            this.formSteps = this.steps.length > 0;
            this.steps.forEach((s, i) => this.stepIndexMap.set(s.fieldName, i));
        }
        for (let model of this.eruptModel.eruptFieldModels) {
            switch (model.eruptFieldJson.edit.type) {
                case EditType.TAB_TABLE_REFER:
                case EditType.TAB_TABLE_ADD:
                case EditType.TAB_TREE:
                    if (model.fieldName === this.tab) {
                        // among the tabs drawn: a hidden one takes no place
                        this.tabIndex = this.tabErupts.filter(t => {
                            const f = this.eruptModel.eruptFieldModelMap.get(t.key);
                            return f.eruptFieldJson.edit.show && !this.isHidden(f);
                        }).length;
                    }
                    this.tabErupts.push({
                        key: model.fieldName,
                        value: this.eruptBuildModel.tabErupts[model.fieldName]
                    })
                    break;
            }
            model.eruptFieldJson.edit.$valueDiff = this.differs.find(model.eruptFieldJson.edit).create();
            model.eruptFieldJson.edit.$valueSubject = new BehaviorSubject<any>(null);
            let edit = model.eruptFieldJson.edit;
            if (edit.type == EditType.ATTACHMENT) {
                if (!edit.$viewValue) {
                    edit.$viewValue = [];
                }
            }
            let dynamic = model.eruptFieldJson.edit.dynamic;
            if (dynamic) {
                if (!this.dynamicByFieldModels) {
                    this.dynamicByFieldModels = [];
                }
                this.dynamicByFieldModels.push(model);
                this.dynamicByCheck(model);
            }
            if (model.eruptFieldJson.edit.onchange && model.eruptFieldJson.edit.onchange != "OnChange") {
                // A change is a value other than the one before it. The first the form sees is the one
                // the record came with (a sheet mounts its controls on a record already read), and
                // the watcher speaks up as well when anything else of the field changes (its view
                // value, a linked title): neither is the user changing the field.
                model.eruptFieldJson.edit.$valueSubject.pipe(skip(1),
                    distinctUntilChanged((a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)),
                    skip(1)).subscribe((value) => {
                    if (!this.loading) {
                        this.dataService.onChange(this.eruptModel.eruptName, model.fieldName, this.dataHandlerService.eruptValueToObject(this.eruptBuildModel), this.parentEruptName).subscribe(res => {
                            this.applyFormChange(res.data);
                        })
                    }
                })
            }
        }
        if (this.eruptModel.eruptFieldModels.some(m => m.eruptFieldJson.edit?.type === EditType.TPL)) {
            window.addEventListener("message", this.onTplMessage);
        }
        // a form mounted on values already there (a row of a sheet, a form with defaults)
        if (!this.loading) this.settle();
    }

    // what the onchange handlers make of the values the form starts with; a host that asked
    // for its rows itself (a sheet, before the row has controls) has it done already
    private settle() {
        if (this.eruptBuildModel.$settled) return;
        this.dataHandlerService.settle(this.eruptBuildModel, (field, form) =>
            this.dataService.onChange(this.eruptModel.eruptName, field, form, this.parentEruptName)).subscribe();
    }

    //apply formData (populate values) and editExpr (edit config linkage) to the current form
    private applyFormChange(vo: { formData?: { [key: string]: any }, editExpr?: { [key: string]: string } }) {
        if (!vo) {
            return;
        }
        if (vo.formData) {
            for (let k of Object.keys(vo.formData)) {
                let eruptFieldModel: EruptFieldModel = this.eruptModel.eruptFieldModelMap.get(k);
                if (eruptFieldModel) {
                    // the handler returns stored values, the editors hold their own shapes
                    this.dataHandlerService.objectToEruptFieldValue(eruptFieldModel, vo.formData);
                }
            }
        }
        this.dataHandlerService.applyEditExpr(this.eruptModel, vo.editExpr);
    }

    // A TPL iframe just finished loading: remember it and hand it the form values
    tplFrameLoad(event: Event, field: EruptFieldModel) {
        const el = event.target as HTMLIFrameElement;
        // a re-render leaves detached frames behind, drop them before registering this one
        this.tplFrames = this.tplFrames.filter(f => f.el.isConnected && f.el !== el);
        const frame = {el: el, fieldName: field.fieldName};
        this.tplFrames.push(frame);
        IframeHeight(event);
        this.postTplMessage(frame, "erupt-tpl:init");
    }

    private onTplMessage = (event: MessageEvent) => {
        const data = event.data;
        if (!data || typeof data.type !== "string" || !data.type.startsWith("erupt-tpl:")) {
            return;
        }
        // only answer the TPL frames this form owns, never a nested form's or a stranger's
        const frame = this.tplFrames.find(f => f.el.contentWindow === event.source);
        if (!frame) {
            return;
        }
        switch (data.type) {
            case "erupt-tpl:get":
                this.postTplMessage(frame, "erupt-tpl:init");
                break;
            case "erupt-tpl:set":
                this.applyFormChange(data);
                break;
            case "erupt-tpl:height":
                if (typeof data.height === "number" && data.height > 0) {
                    frame.el.style.height = data.height + "px";
                }
                break;
        }
    };

    private postTplMessage(frame: { el: HTMLIFrameElement, fieldName: string }, type: string) {
        const win = frame.el.contentWindow;
        if (!win) {
            return;
        }
        win.postMessage({
            type: type,
            eruptName: this.eruptModel.eruptName,
            fieldName: frame.fieldName,
            mode: this.mode,
            readonly: this.readonly,
            formData: this.dataHandlerService.eruptValueToObject(this.eruptBuildModel)
        }, "*");
    }

    // values changed somewhere in the form, tell the TPL frames once the burst settles
    private scheduleTplPush() {
        if (this.tplPushTimer || !this.tplFrames.length) {
            return;
        }
        this.tplPushTimer = setTimeout(() => {
            this.tplPushTimer = null;
            this.tplFrames = this.tplFrames.filter(f => f.el.isConnected);
            for (let frame of this.tplFrames) {
                this.postTplMessage(frame, "erupt-tpl:change");
            }
        }, 100);
    }

    clickEruptButton(field: EruptFieldModel) {
        this.buttonLoading[field.fieldName] = true;
        let formData = this.dataHandlerService.eruptValueToObject(this.eruptBuildModel);
        this.dataService.execEruptButton(this.eruptModel.eruptName, field.fieldName, formData, this.parentEruptName).subscribe({
            next: (res) => {
                this.buttonLoading[field.fieldName] = false;
                if (res.status === Status.SUCCESS) {
                    let vo = res.data;
                    this.applyFormChange(vo);
                    if (vo && vo.eval) {
                        try {
                            new Function(vo.eval)();
                        } catch (e) {
                            this.msg.error(e);
                        }
                    } else if (res.message) {
                        this.msg.success(res.message);
                    }
                }
            },
            error: () => {
                this.buttonLoading[field.fieldName] = false;
            }
        });
    }

    isBoolSwitch(eruptFieldModel: EruptFieldModel): boolean {
        return this.dataHandlerService.isBoolSwitch(eruptFieldModel.eruptFieldJson.edit);
    }

    // left out of this form by the user's field permissions (edit.hideIn); a record only being viewed shows it
    isHidden(eruptFieldModel: EruptFieldModel): boolean {
        const hideIn = eruptFieldModel.eruptFieldJson.edit?.hideIn;
        return !!hideIn && !this.readonly && (this.mode === Scene.ADD ? hideIn.add : this.mode === Scene.EDIT && hideIn.edit);
    }

    isReadonly(eruptFieldModel: EruptFieldModel): boolean {
        if (this.readonly) {
            return true;
        }
        let ro = eruptFieldModel.eruptFieldJson.edit.readOnly;
        if (this.mode === Scene.ADD) {
            return ro.add;
        } else {
            return ro.edit;
        }
    }

    ngDoCheck() {
        for (let eruptFieldModel of this.eruptModel.eruptFieldModels) {
            if (eruptFieldModel.eruptFieldJson.edit.$valueDiff?.diff(eruptFieldModel.eruptFieldJson.edit)) {
                eruptFieldModel.eruptFieldJson.edit.$valueSubject.next(eruptFieldModel.eruptFieldJson.edit.$value);
                this.tplDirty = true;
            }
        }
        if (this.tplDirty) {
            this.tplDirty = false;
            this.scheduleTplPush();
        }
        if (this.dynamicByFieldModels) {
            for (let model of this.dynamicByFieldModels) {
                let dynamicBy = model.eruptFieldJson.edit.dynamic;
                let edit = this.eruptModel.eruptFieldModelMap.get(dynamicBy.dependField).eruptFieldJson.edit;
                if (edit.$beforeValue != edit.$value) {
                    edit.$beforeValue = edit.$value;
                    this.dynamicByFieldModels.forEach(m => {
                        this.dynamicByCheck(m);
                    });
                }
            }
        }
    }

    dynamicByCheck(model: EruptFieldModel) {
        let dynamicBy = model.eruptFieldJson.edit.dynamic;
        let value = this.eruptModel.eruptFieldModelMap.get(dynamicBy.dependField).eruptFieldJson.edit.$value;
        try {
            let match = !!new Function("value", "return " + dynamicBy.condition)(value);
            if (match) {
                this.dynamicMatch(model, dynamicBy.noMatch, false)
                this.dynamicMatch(model, dynamicBy.match, true)
            } else {
                this.dynamicMatch(model, dynamicBy.match, false)
                this.dynamicMatch(model, dynamicBy.noMatch, true)
            }
        } catch (e) {
            console.error(model.fieldName + " DynamicBy expr err: " + e)
        }

    }

    dynamicMatch(model: EruptFieldModel, formCtrl: FormCtrl, match: boolean) {
        if (match) {
            model.eruptFieldJson.edit.show = true;
        }
        switch (formCtrl) {
            case FormCtrl.SHOW:
                model.eruptFieldJson.edit.show = match
                break
            case FormCtrl.HIDE:
                model.eruptFieldJson.edit.show = !match
                break
            case FormCtrl.NOTNULL:
                model.eruptFieldJson.edit.notNull = match || this.requiredHere(model)
                break
            case FormCtrl.READONLY:
                model.eruptFieldJson.edit.readOnly = {
                    edit: match,
                    add: match
                }
                break
        }
    }

    toggleDivideGroup(fieldName: string): void {
        this.divideCollapsed[fieldName] = !this.divideCollapsed[fieldName];
    }

    isDivideCollapsed(field: EruptFieldModel): boolean {
        if (field.eruptFieldJson.edit.type === EditType.DIVIDE) return false;
        const group = this.divideGroupMap.get(field.fieldName);
        return group ? !!this.divideCollapsed[group] : false;
    }

    isGroupCollapsed(field: EruptFieldModel): boolean {
        const group = this.fieldToGroupMap.get(field.fieldName);
        return group ? !!this.divideCollapsed[group] : false;
    }

    private fieldStep(field: EruptFieldModel): number {
        const key = field.eruptFieldJson.edit.type === EditType.DIVIDE
            ? field.fieldName : this.divideGroupMap.get(field.fieldName);
        // fields before the first DIVIDE belong to step 0
        return (key && this.stepIndexMap.get(key)) || 0;
    }

    stepVisible(field: EruptFieldModel): boolean {
        if (!this.formSteps) {
            return true;
        }
        // the steps header replaces divider rendering
        if (field.eruptFieldJson.edit.type === EditType.DIVIDE) {
            return false;
        }
        return this.fieldStep(field) === this.currentStep;
    }

    prevStep(): void {
        if (this.currentStep > 0) {
            this.currentStep--;
        }
    }

    nextStep(): void {
        if (this.validateStep(this.currentStep)) {
            this.currentStep++;
        }
    }

    // steps header click: backward jump is free, forward jump validates each step passed over
    stepJumpTo(index: number): void {
        if (index <= this.currentStep) {
            this.currentStep = index;
            return;
        }
        for (let i = this.currentStep; i < index; i++) {
            if (!this.validateStep(i)) {
                this.currentStep = i;
                return;
            }
        }
        this.currentStep = index;
    }

    private validateStep(index: number): boolean {
        const field = this.missing().find(model => this.fieldStep(model) === index);
        if (field) {
            this.msg.warning(field.eruptFieldJson.edit.title + " " + this.i18n.fanyi("edit_type.step_required"));
            return false;
        }
        return this.numbersValid(model => this.fieldStep(model) === index);
    }

    // false when a number of the form cannot be stored as typed: it is marked and brought on screen
    // line: the 1-based row of a grid the form is, which the message then names
    numbersValid(among?: (field: EruptFieldModel) => boolean, line?: number): boolean {
        const refused = refusedNumber(this.eruptBuildModel, among);
        if (!refused) {
            return true;
        }
        refused.number.eruptFieldJson.edit.$typing = false;
        this.reveal(refused.field);
        this.locate(refused.field);
        const text = `${refused.number.eruptFieldJson.edit.title} ${this.numberError(refused.number)}`;
        if (refused.row) {
            const tab = this.tabErupts.map(t => this.eruptModel.eruptFieldModelMap.get(t.key))
                .filter(f => f.eruptFieldJson.edit.show && !this.isHidden(f)).indexOf(refused.field);
            this.tabIndex = Math.max(0, tab);
            this.msg.warning(`${refused.field.eruptFieldJson.edit.title} #${refused.row}: ${text}`);
        } else if (this.headless) {
            this.msg.warning((line ? `#${line}: ` : "") + text);
        }
        return false;
    }

    readonly numberLimits = numberLimits;

    private numberError(field: EruptFieldModel): string | null {
        const refusal = numberRefusal(field.eruptFieldJson.edit);
        return refusal && refusal.args.reduce<string>((text, arg, i) => text.replace(`{${i}}`, `${arg}`), this.i18n.fanyi(refusal.key));
    }

    // the required fields still empty, in form order
    missing(): EruptFieldModel[] {
        if (this.readonly) {
            return [];
        }
        return this.eruptModel.eruptFieldModels.filter(model => {
            const edit = model.eruptFieldJson.edit;
            return edit && edit.show && edit.title && edit.notNull && edit.type !== EditType.DIVIDE && this.isEmptyValue(model);
        });
    }

    // brings a field on screen: turns to its step, then scrolls to its label and focuses its control
    locate(field: EruptFieldModel) {
        if (this.formSteps) {
            this.currentStep = Math.max(0, this.fieldStep(field));
        }
        setTimeout(() => {
            const title = field.eruptFieldJson.edit.title;
            const label = Array.from((<HTMLElement>this.host.nativeElement).querySelectorAll(".se__label"))
                .find(el => el.textContent.trim() === title);
            const item = label?.closest("se");
            item?.scrollIntoView({behavior: "smooth", block: "center"});
            (<HTMLElement>item?.querySelector("input, textarea, [tabindex]"))?.focus({preventScroll: true});
        });
    }

    // a server refusal naming this form's fields: mark each under its control and bring the first on screen
    private showFieldErrors(e: FieldErrorsEvent) {
        if (this.headless || e.erupt !== this.eruptModel.eruptName) {
            return;
        }
        this.marked.forEach(edit => delete edit.$error);
        this.marked = [];
        let first: EruptFieldModel = null;
        for (const error of e.errors) {
            const field = this.errorField(error.field);
            // a sub-table reports each of its rows: the table keeps the first
            if (!field || field.eruptFieldJson.edit.$error) {
                continue;
            }
            const edit = field.eruptFieldJson.edit;
            edit.$error = error.message;
            edit.$errorValue = edit.$value;
            this.marked.push(edit);
            first ??= field;
        }
        if (first) {
            this.locate(first);
        }
    }

    // the field a refusal path points at, with its divide and group opened: a path into a COMBINE
    // reaches the inner field, a sub-table row stops at the table
    private errorField(path: string): EruptFieldModel {
        const names = path.split(".");
        let field = this.eruptModel.eruptFieldModelMap.get(names[0]);
        if (!field) {
            return null;
        }
        this.reveal(field);
        for (let i = 1; i < names.length && field.eruptFieldJson.edit.type === EditType.COMBINE; i++) {
            const inner = this.eruptBuildModel.combineErupts[field.fieldName]?.eruptFieldModelMap.get(names[i]);
            if (!inner) {
                break;
            }
            field = inner;
        }
        return field;
    }

    // opens the divide and the group a field is folded into
    private reveal(field: EruptFieldModel) {
        for (let name = this.fieldToGroupMap.get(field.fieldName) || this.divideGroupMap.get(field.fieldName); name;
             name = this.fieldToGroupMap.get(name) || this.divideGroupMap.get(name)) {
            this.divideCollapsed[name] = false;
        }
    }

    // what is shown under a field: the server refusal until its value changes, or a number out of its limits
    fieldError(field: EruptFieldModel): string | null {
        const edit = field.eruptFieldJson.edit;
        if (edit.$error && edit.$value === edit.$errorValue) {
            return edit.$error;
        }
        return edit.$typing ? null : this.numberError(field);
    }

    // the refusal as a CSS string, which the stylesheet prints under the control; the label above already
    // names the field, so a message opening with its title loses it
    fieldErrorCss(field: EruptFieldModel): string | null {
        let error = this.fieldError(field);
        if (!error) {
            return null;
        }
        const title = field.eruptFieldJson.edit.title + " ";
        if (error.startsWith(title)) {
            error = error.substring(title.length);
        }
        return JSON.stringify(error.replace(/\s+/g, " "));
    }

    private isEmptyValue(model: EruptFieldModel): boolean {
        let edit = model.eruptFieldJson.edit;
        if (edit.type === EditType.ATTACHMENT) {
            return !edit.$viewValue || edit.$viewValue.length === 0;
        }
        // rows under edit live in $tempValue; $value is the row list loaded at init
        if (edit.$tempValue && (edit.type === EditType.MULTI_FORM || edit.type === EditType.TAB_TABLE_ADD)) {
            return edit.$tempValue.length === 0;
        }
        if (edit.type === EditType.MULTI_FORM) {
            return true;
        }
        let value = edit.$value;
        if (value === null || value === undefined || value === "") {
            return true;
        }
        return Array.isArray(value) && value.length === 0;
    }

    ngOnDestroy(): void {
        this.fieldErrors?.unsubscribe();
        window.removeEventListener("message", this.onTplMessage);
        clearTimeout(this.tplPushTimer);
        this.tplFrames = [];
    }

    eruptEditValidate(): boolean {
        for (let key in this.uploadFilesStatus) {
            if (!this.uploadFilesStatus[key]) {
                this.msg.warning(this.i18n.fanyi("edit_type.uploading"));
                return false;
            }
        }
        if (this.formSteps) {
            // jump to the first step with an unfilled required field
            for (let i = 0; i < this.steps.length; i++) {
                if (!this.validateStep(i)) {
                    this.currentStep = i;
                    return false;
                }
            }
        }
        return this.numbersValid();
    }

    upLoadNzChange({file, fileList}, field: EruptFieldModel) {
        const status = file.status;
        if (file.status === "uploading") {
            this.uploadFilesStatus[file.uid] = false;
        }
        if (status === "done") {
            this.uploadFilesStatus[file.uid] = true;
            if ((<EruptApiModel>file.response).status === Status.ERROR) {
                this.modal.error({
                    nzTitle: "ERROR",
                    nzContent: file.response.message
                });
                field.eruptFieldJson.edit.$viewValue.pop();
            } else if (file.response?.data) {
                file.url = DataService.previewAttachment(file.response.data);
            }
        } else if (status === "error") {
            this.uploadFilesStatus[file.uid] = true;
            this.msg.error(`${file.name} ${this.i18n.fanyi("edit_type.upload_failed")}`);
        }
    }


    previewImageHandler = (file: NzUploadFile) => {
        let url = file.url || file.thumbUrl;
        if (!url && file.response?.data) {
            url = DataService.previewAttachment(file.response.data);
        }
        if (url) {
            this.imageService.preview([{src: url, alt: file.name}]);
        }
    };

    copy(val) {
        if (!val) {
            val = "";
        }
        this.clipboard.copy(val);
    }

    // NUMBER thousands separator (display only). Stable references so nz-input-number
    // does not re-run change detection on every cycle.
    thousandsFormatter = (val: number | string): string => {
        if (val === null || val === undefined || val === '') return '';
        const [int, dec] = `${val}`.split('.');
        const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return dec === undefined ? grouped : `${grouped}.${dec}`;
    };

    thousandsParser = (val: string): any => (val || '').replace(/,/g, '');

    // COLOR preset swatches, memoized per field to keep the @Input reference stable.
    private colorPresetsCache = new Map<string, any[]>();

    colorPresets(field: EruptFieldModel): any[] {
        const presets = field.eruptFieldJson.edit.colorType?.presets;
        if (!presets || presets.length === 0) return null;
        const key = field.fieldName;
        if (!this.colorPresetsCache.has(key)) {
            this.colorPresetsCache.set(key, [{label: this.i18n.fanyi("edit_type.color_presets"), colors: presets}]);
        }
        return this.colorPresetsCache.get(key);
    }

    // ng-zorro's clear button leaves an alpha of 0 behind, and with alpha disabled no slider can
    // undo it: every later pick keeps the colour transparent. An 8-digit hex ending in 00 is that
    // cleared state, so the model empties and the panel starts over from an opaque colour.
    // A real clear: ng-zorro's own clear only drops the alpha to 0, which a field with alpha keeps
    // as a transparent color instead of no value
    colorClear(field: EruptFieldModel): void {
        field.eruptFieldJson.edit.$value = null;
    }

    colorModelChange(field: EruptFieldModel, value: string): void {
        if (!field.eruptFieldJson.edit.colorType?.alpha && /^#[0-9a-f]{6}00$/i.test(value || '')) {
            field.eruptFieldJson.edit.$value = null;
        }
    }

    onAttachmentDrop(event: CdkDragDrop<any>, field: EruptFieldModel): void {
        moveItemInArray(field.eruptFieldJson.edit.$viewValue, event.previousIndex, event.currentIndex);
    }

    removeFile(file: any, field: EruptFieldModel): void {
        const list = field.eruptFieldJson.edit.$viewValue;
        const idx = list.indexOf(file);
        if (idx >= 0) list.splice(idx, 1);
    }

    uploadAccept(accept: string[]): string[] {
        if (!accept || accept.length == 0) {
            return null;
        }
        return accept.map(it => '.' + it)
    }

    //fill form fields from backend data
    fillForm(data: any) {
        for (let key in data) {
            if (this.eruptModel.eruptFieldModelMap.get(key)) {
                this.eruptModel.eruptFieldModelMap.get(key).eruptFieldJson.edit.$value = data[key];
            }
        }
    }

    clearSign(edit: Edit): void {
        edit.$value = null;
    }

    openSign(edit: Edit) {
        this.modal.create({
            nzTitle: this.i18n.fanyi("edit_type.signature"),
            nzDraggable: true,
            nzContent: SignaturePadComponent,
            nzMaskClosable: false,
            nzWidth: '50%',
            nzOkText: this.i18n.fanyi("global.save"),
            nzCancelText: this.i18n.fanyi("global.cancel"),
            nzOnOk: (sign: SignaturePadComponent) => {
                edit.$value = sign.getSign();
            },
            nzOnCancel: () => {

            }
        });
    }

}
