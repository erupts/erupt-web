import {Component, HostListener, OnDestroy, OnInit, TemplateRef, ViewChild, inject} from "@angular/core";
import {ClipboardService} from '@shared/service/clipboard.service';
import {ActivatedRoute, Router} from "@angular/router";
import {Location} from "@angular/common";
import {Subscription} from "rxjs";
import {CdkDragDrop, moveItemInArray} from "@angular/cdk/drag-drop";
import {NzMessageService} from "ng-zorro-antd/message";
import {NzModalService} from "ng-zorro-antd/modal";
import {I18NService, leaveReuseTab, setReuseTabTitle} from "@core";
import {ReuseTabService} from "@delon/abc/reuse-tab";
import {AttachmentEnum, BoolEnum, ChoiceEnum, DateEnum, EditType, FormSize, PagingType, Scene} from "../erupt/model/erupt.enum";
import {EruptBuildModel} from "../erupt/model/erupt-build.model";
import {KV} from "../erupt/model/util.model";
import {DataHandlerService} from "../erupt/service/data-handler.service";
import {DesignerService} from "./service/designer.service";
import {
    CardLayout,
    CoverEffect,
    DesignerField,
    DesignerForm,
    DesignerVis,
    EXTEND_COLUMN_PREFIX,
    EXTEND_TYPES,
    ExtendCodeField,
    ExtendColumn,
    ExtendImpact,
    FieldVisibility,
    PALETTE_GROUPS,
    PaletteGroup,
    PaletteItem,
    VisType
} from "./model/designer.model";

const DRAFT_KEY = "erupt-designer-draft";

@Component({
    standalone: false,
    selector: "erupt-designer",
    templateUrl: "./designer.component.html",
    styleUrls: ["./designer.component.less"]
})
export class DesignerComponent implements OnInit, OnDestroy {

    private clipboard = inject(ClipboardService);

    // the palette: in extend mode the types a column cannot hold stay visible but disabled
    paletteGroups: PaletteGroup[] = PALETTE_GROUPS;
    readonly editType = EditType;
    // Compact toolbar for the callout content editor in the narrow props panel
    readonly calloutToolbar: string[] = [
        'bold', 'italic', 'underline', '|',
        'fontColor', 'fontBackgroundColor', '|',
        'link', 'numberedList', 'bulletedList', '|',
        'undo', 'redo'
    ];
    readonly dateEnum = DateEnum;
    readonly choiceEnum = ChoiceEnum;
    readonly boolEnum = BoolEnum;
    readonly attachmentEnum = AttachmentEnum;
    readonly Scene = Scene;
    readonly formSize = FormSize;
    readonly visType = VisType;
    readonly fieldVisibility = FieldVisibility;
    readonly coverEffect = CoverEffect;
    readonly cardLayout = CardLayout;

    form: DesignerForm = this.emptyForm();

    selected: DesignerField | null = null;

    // field name before editing; used on blur to sync all references (template binding, cannot be private)
    renameFrom: string | null = null;

    // form (class-level) config drawer
    formConfigVisible: boolean = false;

    // multi-view config drawer
    visConfigVisible: boolean = false;

    // live preview (disguised annotation → real erupt render pipeline)
    previewVisible: boolean = false;
    previewLoading: boolean = false;
    previewBuild: EruptBuildModel | null = null;

    // annotation code export (nz-code-editor / Monaco read-only, opened via NzModalService)
    codeLoading: boolean = false;
    code: string | null = null;
    readonly codeEditorOption = {language: "java", readOnly: true, minimap: {enabled: false}, automaticLayout: true, scrollBeyondLastLine: false};

    @ViewChild("codeModalTpl") codeModalTpl!: TemplateRef<unknown>;

    @ViewChild("impactTpl") impactTpl!: TemplateRef<unknown>;

    // extend mode: the table's columns a new field can be bound to, and what the publish asked about would do
    extendColumns: ExtendColumn[] = [];

    impact: ExtendImpact | null = null;

    // class name bound when entering from a form-design list row action (backend persistence mode)
    boundClassName: string | null = null;

    publishing: boolean = false;

    // extend mode: the code model whose added fields are designed (route extend/:erupt)
    extendErupt: string | null = null;

    // extend mode: the model's annotated fields, read only
    codeFields: ExtendCodeField[] = [];

    // extend mode: the added fields already published, so with a column of their own
    publishedNames: Set<string> = new Set<string>();

    // has unpublished changes
    dirty: boolean = false;

    // palette panel search keyword
    paletteKeyword: string = "";

    paletteDragging: boolean = false;

    // registered Erupt models for reference-type field linking options (key=class name, value=feature name)
    eruptOptions: KV<string, string>[] = [];

    // field kv (key=fieldName, value=title) of the currently selected reference field's linked erupt
    linkedEruptFields: KV<string, string>[] = [];

    private keySeq: number = 0;

    private router$: Subscription;

    constructor(private route: ActivatedRoute,
                private location: Location,
                private designerService: DesignerService,
                private dataHandlerService: DataHandlerService,
                private i18n: I18NService,
                private msg: NzMessageService,
                private modal: NzModalService,
                private reuseTab: ReuseTabService,
                private router: Router) {
    }

    ngOnInit(): void {
        this.designerService.erupts().subscribe(res => this.eruptOptions = res.data || []);
        this.router$ = this.route.params.subscribe(params => {
            this.boundClassName = params["className"] || null;
            this.selected = null;
            if (this.route.snapshot.data["extend"]) {
                this.loadExtend(params["erupt"]);
            } else if (this.boundClassName) {
                this.designerService.getConfig(this.boundClassName).subscribe(res => {
                    if (res.data.config) {
                        this.form = this.normalize(JSON.parse(res.data.config));
                    } else {
                        this.form = this.emptyForm();
                        this.form.erupt.name = res.data.name;
                    }
                    this.form.className = res.data.className;
                    setReuseTabTitle(this.reuseTab, this.route, res.data.name || res.data.className);
                    this.keySeq = this.form.fields.length;
                    this.dirty = false;
                });
            } else {
                let draft = localStorage.getItem(DRAFT_KEY);
                if (draft) {
                    try {
                        this.form = this.normalize(JSON.parse(draft));
                        this.keySeq = this.form.fields.length;
                    } catch (e) {
                        this.form = this.emptyForm();
                    }
                }
            }
        });
    }

    // extend mode: the model's annotated fields read only, its added fields as the design
    private loadExtend(erupt: string): void {
        this.extendErupt = erupt;
        this.paletteGroups = PALETTE_GROUPS.map(group => ({
            ...group,
            items: group.items.map(item => EXTEND_TYPES.has(item.type) ? item
                : {...item, disabled: true, disabledTip: "designer.extend.code_only"})
        }));
        this.designerService.extendDesign(erupt).subscribe(res => {
            let design = res.data;
            let empty = this.emptyForm();
            this.form = this.normalize({...empty, ...design.form, erupt: {...empty.erupt, ...(design.form.erupt || {}), name: design.name}});
            this.form.fields.forEach(f => f.key = f.key || "f" + (++this.keySeq) + "_" + Date.now());
            this.codeFields = design.codeFields;
            this.extendColumns = design.columns || [];
            this.publishedNames = new Set(this.form.fields.map(f => f.fieldName));
            setReuseTabTitle(this.reuseTab, this.route, design.name);
            this.dirty = false;
        });
    }

    ngOnDestroy(): void {
        this.router$ && this.router$.unsubscribe();
    }

    // Publish: save design and register runtime model without restart
    publish(): void {
        if (this.extendErupt) {
            this.publishExtend();
            return;
        }
        if (!this.boundClassName || !this.validate(true)) return;
        this.publishing = true;
        this.designerService.publish(this.boundClassName, this.form).subscribe({
            next: res => {
                this.publishing = false;
                if (res.success) {
                    this.dirty = false;
                    this.msg.success(this.i18n.fanyi("designer.publish_success") + ": " + this.boundClassName);
                } else {
                    this.msg.error(res.message);
                }
            },
            error: () => this.publishing = false
        });
    }

    // extend mode: the columns another field of the design has not taken, narrowed by what is typed
    bindableColumns(field: DesignerField): ExtendColumn[] {
        let taken = new Set(this.form.fields.filter(f => f !== field && f.column).map(f => f.column));
        let typed = (field.column || "").toLowerCase();
        return this.extendColumns.filter(c => !taken.has(c.name) && c.name.toLowerCase().includes(typed));
    }

    // extend mode: show what the publish does to the table first (adding a column has its price),
    // then add the new fields' columns (the server names them) and reload the design
    private publishExtend(): void {
        if (!this.validate()) return;
        let publish = () => {
            this.publishing = true;
            this.designerService.extendPublish(this.extendErupt, this.form).subscribe({
                next: res => {
                    this.publishing = false;
                    if (res.success) {
                        this.msg.success(this.i18n.fanyi("designer.extend.published"));
                        this.selected = null;
                        this.loadExtend(this.extendErupt);
                    } else {
                        this.msg.error(res.message);
                    }
                },
                error: () => this.publishing = false
            });
        };
        this.publishing = true;
        this.designerService.extendImpact(this.extendErupt, this.form).subscribe({
            next: res => {
                this.publishing = false;
                if (!res.success) {
                    this.msg.error(res.message);
                    return;
                }
                this.impact = res.data;
                if (!this.impact.add.length && !this.impact.bind.length) {
                    publish();
                    return;
                }
                this.modal.create({
                    nzTitle: this.i18n.fanyi("designer.extend.publish_confirm"),
                    nzContent: this.impactTpl,
                    nzWidth: 520,
                    nzOkDanger: this.impact.risk === "HIGH",
                    nzOkText: this.i18n.fanyi("designer.publish"),
                    nzCancelText: this.i18n.fanyi("global.cancel"),
                    nzOnOk: publish
                });
            },
            error: () => this.publishing = false
        });
    }

    emptyForm(): DesignerForm {
        return {
            pkg: "com.example.model",
            className: "",
            tableName: "",
            erupt: {
                name: "",
                power: {add: true, edit: true, delete: true, query: true, viewDetails: true, export: true, importable: true, print: true, cellEdit: true, batchEdit: true, sheetEdit: true},
                layout: {formSize: FormSize.DEFAULT, formSteps: false, pagingType: PagingType.BACKEND, pageSize: 10, tableLeftFixed: 0, tableRightFixed: 0},
                vis: []
            },
            fields: []
        };
    }

    // Old configs may lack newer nodes; backfill defaults to avoid template null binding
    private normalize(form: DesignerForm): DesignerForm {
        let empty = this.emptyForm();
        form.erupt.power = {...empty.erupt.power, ...form.erupt.power};
        form.erupt.layout = {...empty.erupt.layout, ...form.erupt.layout};
        form.erupt.vis = (form.erupt.vis || []).map(v => {
            v.key = v.key || this.nextVisKey();
            this.initVisSub(v);
            return v;
        });
        return form;
    }

    // ---------------- Canvas ----------------

    drop(event: CdkDragDrop<DesignerField[] | PaletteItem[]>): void {
        if (event.previousContainer === event.container) {
            if (event.previousIndex === event.currentIndex) return;
            moveItemInArray(this.form.fields, event.previousIndex, event.currentIndex);
        } else {
            let item = <PaletteItem>event.previousContainer.data[event.previousIndex];
            let field = this.createField(item);
            this.form.fields.splice(event.currentIndex, 0, field);
            this.select(field);
        }
        this.saveDraft();
    }

    addFromPalette(item: PaletteItem): void {
        if (item.disabled) return;
        let field = this.createField(item);
        this.form.fields.push(field);
        this.select(field);
        this.saveDraft();
    }

    private createField(item: PaletteItem): DesignerField {
        let title = this.i18n.fanyi(item.label);
        let field: DesignerField = {
            key: "f" + (++this.keySeq) + "_" + Date.now(),
            fieldName: this.nextFieldName(),
            edit: {
                title: title,
                type: item.type,
                notNull: false,
                search: {value: false},
                ...(item.edit ? JSON.parse(JSON.stringify(item.edit)) : {})
            }
        };
        if (!item.noView) field.view = {title: title};
        if (item.needLink) field.linkErupt = "";
        return field;
    }

    private nextFieldName(): string {
        // extend mode: a placeholder in the server's naming; the server gives every new field its own column on publish
        if (this.extendErupt) {
            let max = 0;
            for (let f of this.form.fields) {
                let n = f.fieldName.startsWith(EXTEND_COLUMN_PREFIX) ? Number(f.fieldName.substring(EXTEND_COLUMN_PREFIX.length)) : NaN;
                if (!isNaN(n)) max = Math.max(max, n);
            }
            return EXTEND_COLUMN_PREFIX + (max + 1);
        }
        let i = this.form.fields.length + 1;
        while (this.form.fields.some(f => f.fieldName === "field" + i)) i++;
        return "field" + i;
    }

    select(field: DesignerField, event?: MouseEvent): void {
        event && event.stopPropagation();
        this.ensureRefTypeConfig(field);
        this.selected = field;
        if (this.needLink(field.edit.type)) {
            this.loadLinkedFields(field.linkErupt);
        } else {
            this.linkedEruptFields = [];
        }
    }

    loadLinkedFields(eruptName: string | null | undefined): void {
        if (!eruptName) {
            this.linkedEruptFields = [];
            return;
        }
        this.designerService.eruptFields(eruptName).subscribe({
            next: res => this.linkedEruptFields = res.data || [],
            error: () => (this.linkedEruptFields = [])
        });
    }

    onLinkEruptChange(eruptName: string | null): void {
        this.saveDraft();
        this.loadLinkedFields(eruptName);
        if (this.selected) {
            const e = this.selected.edit;
            if (e.referenceTableType) {
                e.referenceTableType.id = "id";
                e.referenceTableType.label = undefined;
            }
            if (e.referenceTreeType) {
                e.referenceTreeType.id = "id";
                e.referenceTreeType.label = undefined;
                e.referenceTreeType.pid = undefined;
            }
            if (e.checkboxType) {
                e.checkboxType.id = "id";
                e.checkboxType.label = undefined;
            }
            if (e.transferType) {
                e.transferType.id = "id";
                e.transferType.label = undefined;
            }
        }
    }

    private ensureRefTypeConfig(field: DesignerField): void {
        const e = field.edit;
        if (e.type === EditType.REFERENCE_TABLE || e.type === EditType.TAB_TABLE_REFER) {
            e.referenceTableType = e.referenceTableType || {};
        }
        if (e.type === EditType.REFERENCE_TREE || e.type === EditType.TAB_TREE) {
            e.referenceTreeType = e.referenceTreeType || {};
        }
        if (e.type === EditType.CHECKBOX) {
            e.checkboxType = e.checkboxType || {};
        }
        if (e.type === EditType.TRANSFER) {
            e.transferType = e.transferType || {};
        }
        if (e.type === EditType.TEXTAREA) {
            e.textareaType = e.textareaType || {};
        }
        if (e.type === EditType.TPL) {
            e.tplType = e.tplType || {path: "", engine: "Native", enable: true};
        }
        if (e.type === EditType.AUTO_COMPLETE) {
            e.autoCompleteType = e.autoCompleteType || {values: [], triggerLength: 1};
        }
    }

    deselect(): void {
        this.selected = null;
    }

    back(): void {
        leaveReuseTab(this.reuseTab, this.router, this.location, this.extendErupt ? '/' : '/designer');
    }

    // Delete key removes selected field (no-op when an input is focused)
    @HostListener("document:keydown.delete", ["$event"])
    onDeleteKey(event: Event): void {
        let tag = (<HTMLElement>event.target).tagName;
        if (this.selected && tag !== "INPUT" && tag !== "TEXTAREA") {
            this.removeField(this.selected, <MouseEvent>event);
        }
    }

    paletteItems(group: PaletteGroup): PaletteItem[] {
        if (!this.paletteKeyword) return group.items;
        let keyword = this.paletteKeyword.toLowerCase();
        return group.items.filter(it => this.i18n.fanyi(it.label).toLowerCase().includes(keyword)
            || it.type.toLowerCase().includes(keyword));
    }

    copyField(field: DesignerField, event: MouseEvent): void {
        event.stopPropagation();
        let copy: DesignerField = JSON.parse(JSON.stringify(field));
        copy.key = "f" + (++this.keySeq) + "_" + Date.now();
        // a copy is a new field, not the source under another name; keeping the id would make
        // publish treat it as a rename and move the source column's data onto the copy
        delete copy.id;
        copy.fieldName = this.nextFieldName();
        this.form.fields.splice(this.form.fields.indexOf(field) + 1, 0, copy);
        this.select(copy);
        this.saveDraft();
    }

    removeField(field: DesignerField, event: MouseEvent): void {
        event.stopPropagation();
        this.form.fields.splice(this.form.fields.indexOf(field), 1);
        this.remapFieldRefs(field.fieldName, null);   // clean up all references after removal
        if (this.selected === field) this.selected = null;
        this.saveDraft();
    }

    // field name blur: sync all references (groups, vis, sort) from old name to new name
    commitRename(field: DesignerField): void {
        let old = this.renameFrom;
        this.renameFrom = null;
        if (old == null || old === field.fieldName) return;
        this.remapFieldRefs(old, field.fieldName);
        this.saveDraft();
    }

    // field name ref migration: null newName means delete refs, otherwise rewrite to new name
    private remapFieldRefs(oldName: string, newName: string | null): void {
        if (!oldName) return;
        let mapArr = (arr?: string[]) => !arr ? arr
            : newName === null ? arr.filter(n => n !== oldName) : arr.map(n => n === oldName ? newName : n);
        let mapVal = (v?: string) => v === oldName ? (newName ?? undefined) : v;
        // group fields
        for (let f of this.form.fields) {
            if (f.edit.groupType?.fields) f.edit.groupType.fields = mapArr(f.edit.groupType.fields);
        }
        // default sort
        if (this.orderByField === oldName) this.setOrderBy(newName ?? "", this.orderByDir);
        // field references across all vis types
        for (let v of this.form.erupt.vis || []) {
            v.fields = mapArr(v.fields);
            if (v.boardView) v.boardView.groupField = mapVal(v.boardView.groupField);
            if (v.cardView) v.cardView.coverField = mapVal(v.cardView.coverField);
            if (v.ganttView) {
                v.ganttView.startDateField = mapVal(v.ganttView.startDateField);
                v.ganttView.endDateField = mapVal(v.ganttView.endDateField);
                v.ganttView.groupField = mapVal(v.ganttView.groupField);
                v.ganttView.pidField = mapVal(v.ganttView.pidField);
                v.ganttView.progressField = mapVal(v.ganttView.progressField);
                v.ganttView.colorField = mapVal(v.ganttView.colorField);
            }
            if (v.calendarView) {
                v.calendarView.dateField = mapVal(v.calendarView.dateField);
                v.calendarView.endDateField = mapVal(v.calendarView.endDateField);
                v.calendarView.colorField = mapVal(v.calendarView.colorField);
            }
        }
    }

    // sync view column title with edit title
    titleChange(field: DesignerField): void {
        if (field.view) field.view.title = field.edit.title;
        this.saveDraft();
    }

    saveDraft(): void {
        this.dirty = true;
        // in backend persistence mode, publish is the source of truth; local draft is only for sandbox mode
        if (!this.boundClassName && !this.extendErupt) {
            localStorage.setItem(DRAFT_KEY, JSON.stringify(this.form));
        }
    }

    clear(): void {
        this.modal.confirm({
            nzTitle: this.i18n.fanyi("designer.clear_confirm"),
            nzOkText: this.i18n.fanyi("global.ok"),
            nzCancelText: this.i18n.fanyi("global.cancel"),
            nzOnOk: () => {
                this.form = this.emptyForm();
                this.selected = null;
                this.saveDraft();
            }
        });
    }

    // ---------------- Option Editing ----------------

    addVl(vl: { value: string; label: string }[]): void {
        vl.push({value: String(vl.length + 1), label: ""});
        this.saveDraft();
    }

    removeVl(vl: { value: string; label: string }[], index: number): void {
        vl.splice(index, 1);
        this.saveDraft();
    }

    // ---------------- Multi-view (vis) ----------------

    private nextVisKey(): string {
        return "vis" + (++this.keySeq) + "_" + Date.now();
    }

    // fields available for vis selection: all form fields (by field name)
    visFieldOptions(): { name: string; label: string }[] {
        return this.form.fields
            .filter(f => f.edit.type !== this.editType.DIVIDE && f.edit.type !== this.editType.GROUP
                && f.edit.type !== this.editType.EMPTY && f.edit.type !== this.editType.TPL)
            .map(f => ({name: f.fieldName, label: f.edit.title + " (" + f.fieldName + ")"}));
    }

    // default sort: derive field and direction from the orderBy expression (e.g. "createTime desc") to avoid manual entry
    get orderByField(): string {
        return (this.form.erupt.orderBy || "").trim().split(/\s+/)[0] || "";
    }

    set orderByField(field: string) {
        this.setOrderBy(field, this.orderByDir);
    }

    get orderByDir(): "asc" | "desc" {
        return (this.form.erupt.orderBy || "").trim().split(/\s+/)[1]?.toLowerCase() === "desc" ? "desc" : "asc";
    }

    set orderByDir(dir: "asc" | "desc") {
        this.setOrderBy(this.orderByField, dir);
    }

    private setOrderBy(field: string, dir: "asc" | "desc"): void {
        this.form.erupt.orderBy = field ? field + " " + dir : "";
        this.saveDraft();
    }

    addVis(): void {
        let vis: DesignerVis = {
            key: this.nextVisKey(),
            title: this.i18n.fanyi("designer.vis.default_title"),
            type: VisType.TABLE,
            fieldVisibility: FieldVisibility.EXCLUDE,
            fields: []
        };
        this.form.erupt.vis = this.form.erupt.vis || [];
        this.form.erupt.vis.push(vis);
        this.saveDraft();
    }

    removeVis(index: number): void {
        this.form.erupt.vis!.splice(index, 1);
        this.saveDraft();
    }

    // icon for each vis type
    visIcon(type: VisType | undefined): string {
        switch (type) {
            case VisType.CARD:
                return "appstore";
            case VisType.BOARD:
                return "project";
            case VisType.GANTT:
                return "bar-chart";
            case VisType.CALENDAR:
                return "calendar";
            default:
                return "table";
        }
    }

    // initialize the type-specific sub-config when vis type changes
    visTypeChange(vis: DesignerVis): void {
        this.initVisSub(vis);
        this.saveDraft();
    }

    // ensure the type-specific sub-config exists to avoid template null binding
    private initVisSub(vis: DesignerVis): void {
        switch (vis.type) {
            case VisType.BOARD:
                vis.boardView = vis.boardView || {};
                break;
            case VisType.CARD:
                vis.cardView = vis.cardView || {coverEffect: CoverEffect.CLIP, layout: CardLayout.GRID};
                break;
            case VisType.GANTT:
                vis.ganttView = vis.ganttView || {};
                break;
            case VisType.CALENDAR:
                vis.calendarView = vis.calendarView || {};
                break;
        }
    }

    // ---------------- Preview / Code ----------------

    preview(): void {
        if (!this.validate()) return;
        this.previewLoading = true;
        (this.extendErupt ? this.designerService.extendPreview(this.extendErupt, this.form)
            : this.designerService.preview(this.form)).subscribe({
            next: build => {
                this.dataHandlerService.initErupt(build);
                this.dataHandlerService.emptyEruptValue(build);
                this.previewBuild = build;
                this.previewLoading = false;
                this.previewVisible = true;
            },
            error: () => this.previewLoading = false
        });
    }

    generateCode(): void {
        if (!this.validate()) return;
        this.codeLoading = true;
        (this.extendErupt ? this.designerService.extendJavaCode(this.extendErupt, this.form)
            : this.designerService.javaCode(this.form)).subscribe({
            next: res => {
                this.codeLoading = false;
                if (res.success) {
                    this.code = res.data;
                    this.openCodeModal();
                } else {
                    this.msg.error(res.message);
                }
            },
            error: () => this.codeLoading = false
        });
    }

    // Open code modal as a service (Monaco read-only + copy/close actions)
    private openCodeModal(): void {
        let ref = this.modal.create({
            nzTitle: (this.form.className || "Model") + ".java",
            nzContent: this.codeModalTpl,
            nzWidth: 860,
            nzStyle: {top: "30px"},
            nzBodyStyle: {padding: "0"},
            nzFooter: [
                {label: this.i18n.fanyi("global.copy"), onClick: () => this.copyCode()},
                {label: this.i18n.fanyi("global.close"), type: "primary", onClick: () => ref.destroy()}
            ]
        });
    }

    copyCode(): void {
        if (this.code) {
            this.clipboard.copy(this.code, this.i18n.fanyi("designer.copy_success"));
        }
    }

    // aligned with edit-type render rules: these types are always full-width
    private static readonly FULL_LINE_TYPES = new Set<EditType>([
        EditType.DIVIDE, EditType.GROUP, EditType.CALLOUT, EditType.COMBINE, EditType.TEXTAREA, EditType.MARKDOWN,
        EditType.TAGS, EditType.CHECKBOX, EditType.TRANSFER, EditType.ATTACHMENT, EditType.HTML_EDITOR, EditType.MAP,
        EditType.CODE_EDITOR, EditType.SIGNATURE, EditType.TAB_TABLE_ADD, EditType.TAB_TABLE_REFER, EditType.TAB_TREE,
        EditType.TPL, EditType.MULTI_FORM, EditType.KEY_VALUE
    ]);

    // whether a canvas field occupies a full row: FULL_LINE form size, naturally full-width types, or INPUT with fullSpan
    fullLine(field: DesignerField): boolean {
        if (this.form.erupt.layout?.formSize === FormSize.FULL_LINE) return true;
        if (field.edit.inputType?.fullSpan) return true;
        return DesignerComponent.FULL_LINE_TYPES.has(field.edit.type);
    }

    // whether the width of a field is the user's to choose: a naturally full-width type is not
    resizable(field: DesignerField): boolean {
        return this.form.erupt.layout?.formSize !== FormSize.FULL_LINE
            && !DesignerComponent.FULL_LINE_TYPES.has(field.edit.type);
    }

    // the columns of the three a field takes on the canvas
    span(field: DesignerField): number {
        if (this.fullLine(field)) return 3;
        return Math.min(Math.max(Math.floor(field.edit.colSpan) || 1, 1), 3);
    }

    setSpan(field: DesignerField, span: number): void {
        if (field.edit.inputType?.fullSpan) field.edit.inputType.fullSpan = false;
        if (this.span(field) === span) return;
        field.edit.colSpan = span === 1 ? undefined : span;
        this.saveDraft();
    }

    // the field whose right edge is being dragged
    resizing: DesignerField | null = null;

    // Dragging the right edge of a field snaps its width to one, two or three columns of the canvas
    startResize(field: DesignerField, event: MouseEvent, canvas: HTMLElement): void {
        event.preventDefault();
        event.stopPropagation();
        this.select(field);
        const box = (event.target as HTMLElement).closest(".canvas-field") as HTMLElement;
        const left = box.getBoundingClientRect().left;
        const style = getComputedStyle(canvas);
        const gap = parseFloat(style.columnGap) || 0;
        const inner = canvas.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const column = (inner - gap * 2) / 3;
        this.resizing = field;
        const move = (e: MouseEvent) => {
            const width = e.clientX - left;
            const span = Math.min(Math.max(Math.round((width + gap) / (column + gap)), 1), 3);
            if (span !== this.span(field)) {
                if (field.edit.inputType?.fullSpan) field.edit.inputType.fullSpan = false;
                field.edit.colSpan = span === 1 ? undefined : span;
            }
        };
        const up = () => {
            document.removeEventListener("mousemove", move);
            document.removeEventListener("mouseup", up);
            this.resizing = null;
            this.saveDraft();
        };
        document.addEventListener("mousemove", move);
        document.addEventListener("mouseup", up);
    }

    // whether a palette item type is naturally full-width (used to style the drag placeholder)
    paletteItemFullLine(type: EditType): boolean {
        return DesignerComponent.FULL_LINE_TYPES.has(type);
    }

    // only reference-type components require a linked model config
    private static readonly LINK_TYPES = new Set<EditType>([
        EditType.REFERENCE_TABLE, EditType.REFERENCE_TREE, EditType.CHECKBOX, EditType.TRANSFER,
        EditType.TAB_TABLE_ADD, EditType.TAB_TABLE_REFER, EditType.TAB_TREE, EditType.COMBINE, EditType.MULTI_FORM
    ]);

    needLink(type: EditType): boolean {
        return DesignerComponent.LINK_TYPES.has(type);
    }

    // types that can't be mocked with real controls — show a placeholder icon
    mockIcon(type: EditType): string {
        for (let group of this.paletteGroups) {
            for (let item of group.items) {
                if (item.type === type) return item.icon;
            }
        }
        return "appstore";
    }

    // the palette's name of a type (an i18n key), shown at the head of the property panel
    typeLabel(type: EditType): string {
        for (let group of this.paletteGroups) {
            for (let item of group.items) {
                if (item.type === type) return item.label;
            }
        }
        return type;
    }

    // checkVis: validate multi-view completeness only on publish (code gen/preview should not be blocked by incomplete vis)
    private validate(checkVis: boolean = false): boolean {
        if (this.form.fields.length === 0) {
            this.msg.warning(this.i18n.fanyi("designer.empty_canvas"));
            return false;
        }
        if (!this.form.className) {
            this.form.className = "DesignModel";
        }
        if (!this.form.erupt.name) {
            this.form.erupt.name = this.form.className;
        }
        let seen = new Set<string>();
        for (let field of this.form.fields) {
            if (!field.edit.title) {
                this.msg.warning(this.i18n.fanyi("designer.field_title_required") + ": " + field.fieldName);
                this.select(field);
                return false;
            }
            // extend mode: a new field may name its column; the server checks the name is free
            let named = this.extendErupt && !this.publishedNames.has(field.fieldName) && field.column;
            if (named ? !/^[A-Za-z][A-Za-z0-9_]{0,62}$/.test(named) : !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(field.fieldName)) {
                this.msg.warning(this.i18n.fanyi("designer.field_name_invalid") + ": " + (named || field.fieldName));
                this.select(field);
                return false;
            }
            if (seen.has(field.fieldName)) {
                this.msg.warning(this.i18n.fanyi("designer.field_name_duplicate") + ": " + field.fieldName);
                this.select(field);
                return false;
            }
            seen.add(field.fieldName);
            if (this.needLink(field.edit.type) && !field.linkErupt) {
                this.msg.warning(this.i18n.fanyi("designer.link_erupt_required") + ": " + field.edit.title);
                this.select(field);
                return false;
            }
            const e = field.edit;
            const missingRefField = (e.type === EditType.REFERENCE_TABLE || e.type === EditType.TAB_TABLE_REFER)
                && (!e.referenceTableType?.id || !e.referenceTableType?.label)
                || (e.type === EditType.REFERENCE_TREE || e.type === EditType.TAB_TREE)
                && (!e.referenceTreeType?.id || !e.referenceTreeType?.label)
                || e.type === EditType.CHECKBOX && (!e.checkboxType?.id || !e.checkboxType?.label)
                || e.type === EditType.TRANSFER && (!e.transferType?.id || !e.transferType?.label);
            if (missingRefField) {
                this.msg.warning(this.i18n.fanyi("designer.ref_field_required") + ": " + field.edit.title);
                this.select(field);
                return false;
            }
            if (e.type === EditType.TPL && !e.tplType?.path) {
                this.msg.warning(this.i18n.fanyi("designer.tpl_path_required") + ": " + field.edit.title);
                this.select(field);
                return false;
            }
        }
        if (checkVis) {
            for (let vis of this.form.erupt.vis || []) {
                if (!this.validateVis(vis)) return false;
            }
        }
        return true;
    }

    // basic vis validation: show warning and open vis drawer when required fields are missing
    private validateVis(vis: DesignerVis): boolean {
        let fail = (key: string) => {
            this.msg.warning(this.i18n.fanyi(key) + (vis.title ? ": " + vis.title : ""));
            this.visConfigVisible = true;
            return false;
        };
        if (!vis.title) return fail("designer.vis.title_required");
        if (vis.type === VisType.GANTT && (!vis.ganttView?.startDateField || !vis.ganttView?.endDateField)) {
            return fail("designer.vis.gantt_date_required");
        }
        if (vis.type === VisType.BOARD && !vis.boardView?.groupField) {
            return fail("designer.vis.board_group_required");
        }
        if (vis.type === VisType.CALENDAR && !vis.calendarView?.dateField) {
            return fail("designer.vis.calendar_date_required");
        }
        return true;
    }

}
