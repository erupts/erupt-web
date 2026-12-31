import {HostListener, Component, DoCheck, EventEmitter, Input, KeyValueDiffers, OnDestroy, OnInit, Output, QueryList, TemplateRef, ViewChildren} from '@angular/core';
import {EruptModel} from "../../model/erupt.model";
import {EditType} from "../../model/erupt.enum";
import {colRules} from "@shared/model/util.model";
import {ChoiceComponent} from "../choice/choice.component";
import {BehaviorSubject} from "rxjs";
import {EruptFieldModel} from "../../model/erupt-field.model";
import {QueryExpression} from "../../model/erupt.vo";
import {I18NService} from "@core";

@Component({
    standalone: false,
    selector: 'erupt-search',
    templateUrl: './search.component.html',
    styleUrls: ['./search.component.less']
})
export class SearchComponent implements OnInit, OnDestroy, DoCheck {

    @Input() searchEruptModel: EruptModel;

    @Output() search = new EventEmitter();

    @Input() size: "large" | "small" | "default" = "large";

    @ViewChildren('choice') choices: QueryList<ChoiceComponent>;

    editType = EditType;

    // three conditions a row, four once the page is wide (xxl): a quarter of a common screen is too narrow for a range
    @Input() col = {...colRules[4], xl: 8};

    @Input() collapsed: boolean = true;

    @Output() collapsedChange = new EventEmitter<boolean>();

    @Output() operatorChange = new EventEmitter<void>();

    // @Layout(autoQuery): a changed pick-type condition queries the table on its own
    @Input() autoQuery: boolean = false;

    // the host's own buttons (a reset), on the right of the footer line
    @Input() actions?: TemplateRef<void>;

    @Output() autoSearch = new EventEmitter<void>();

    // Pick-type conditions as last seen, so only a real change triggers autoSearch
    private picked: string;

    private pending: any;

    private static readonly AUTO_QUERY_DELAY = 300;

    private static readonly PICK_TYPES = [EditType.CHOICE, EditType.BOOLEAN, EditType.DATE, EditType.REFERENCE_TABLE];

    // one row of conditions stays in view when collapsed, as many as the grid puts on a row
    get VISIBLE_COUNT(): number {
        return window.innerWidth >= 1600 ? 4 : 3;
    }

    // the row's size follows the window; nothing else tells the view to look again
    @HostListener('window:resize')
    onResize(): void {
    }

    constructor(private differs: KeyValueDiffers, private i18n: I18NService) {
    }

    // the conditions the form can draw: a @Search field of a kind it has no input for takes no place in it
    get searchFields() {
        return this.searchEruptModel.eruptFieldModels.filter(
            f => f.eruptFieldJson.edit && f.eruptFieldJson.edit.search.value
                && SearchComponent.DRAWN_TYPES.includes(this.getDisplayType(f))
        );
    }

    private static readonly DRAWN_TYPES = [EditType.INPUT, EditType.NUMBER, EditType.CHOICE, EditType.TAGS, EditType.DATE,
        EditType.REFERENCE_TABLE, EditType.BOOLEAN, EditType.AUTO_COMPLETE];

    get showToggle(): boolean {
        return this.searchFields.length > this.VISIBLE_COUNT;
    }

    // a condition takes part in the query: a null test always, otherwise once it holds a value
    hasValue(field: EruptFieldModel): boolean {
        if (this.isNullOp(field)) return true;
        const edit = field.eruptFieldJson.edit;
        const filled = (v: any) => Array.isArray(v) ? v.length > 0 : v != null && v !== '';
        return filled(edit.$value) || filled(edit.$l_val) || filled(edit.$r_val);
    }

    // set conditions folded away, so a collapsed panel does not hide what narrows the table
    get hiddenActiveCount(): number {
        return this.collapsed ? this.searchFields.slice(this.VISIBLE_COUNT).filter(f => this.hasValue(f)).length : 0;
    }

    // few conditions leave room on their row: the buttons close it instead of opening a footer line
    get inlineActions(): boolean {
        return !!this.actions && this.searchFields.length < this.VISIBLE_COUNT
            && !this.searchFields.some(f => f.eruptFieldJson.edit.type === EditType.TAGS);
    }

    isVisible(field: any): boolean {
        if (!this.collapsed) return true;
        return this.searchFields.indexOf(field) < this.VISIBLE_COUNT;
    }

    ngDoCheck(): void {
        for (let eruptFieldModel of this.searchEruptModel.eruptFieldModels) {
            if (eruptFieldModel.eruptFieldJson.edit.$valueDiff.diff(eruptFieldModel.eruptFieldJson.edit)) {
                eruptFieldModel.eruptFieldJson.edit.$valueSubject.next(eruptFieldModel.eruptFieldJson.edit.$value);
            }
        }
        if (this.autoQuery) {
            const picked = this.pickedValues();
            if (this.picked !== undefined && picked !== this.picked) {
                // debounced: picking several options or both ends of a range is one query, and it
                // runs out of this check pass since the query changes the table's bindings
                clearTimeout(this.pending);
                this.pending = setTimeout(() => this.autoSearch.emit(), SearchComponent.AUTO_QUERY_DELAY);
            }
            this.picked = picked;
        }
    }

    // Accept the current conditions as already queried, e.g. after the table cleared them and queried itself
    sync(): void {
        clearTimeout(this.pending);
        this.picked = this.pickedValues();
    }

    ngOnDestroy(): void {
        clearTimeout(this.pending);
    }

    private pickedValues(): string {
        return JSON.stringify(this.searchFields
            .filter(f => SearchComponent.PICK_TYPES.includes(this.getDisplayType(f)))
            .map(f => {
                const edit = f.eruptFieldJson.edit;
                return [edit.$value, edit.$l_val, edit.$r_val];
            }));
    }

    ngOnInit(): void {
        for (let model of this.searchEruptModel.eruptFieldModels) {
            model.eruptFieldJson.edit.$valueDiff = this.differs.find(model.eruptFieldJson.edit).create();
            model.eruptFieldJson.edit.$valueSubject = new BehaviorSubject<any>(null);
            let edit = model.eruptFieldJson.edit;
            if (edit?.search?.value && edit.$operator == null) {
                // Operator configured on @Search wins; otherwise fall back to the first selectable option.
                if (edit.search.operator) {
                    edit.$operator = edit.search.operator;
                } else {
                    const opts = this.getOperatorOptions(model);
                    if (opts.length) {
                        edit.$operator = opts[0].value;
                    }
                }
            }
        }
    }

    enterEvent(event) {
        if (event.which === 13) {
            this.search.emit();
        }
    }

    readonly qe = QueryExpression;

    private t(key: string): string {
        return this.i18n.fanyi(key);
    }

    getOperatorOptions(field: EruptFieldModel): {label: string, abbr: string, value: QueryExpression}[] {
        const edit = field.eruptFieldJson.edit;
        if (!edit) return [];
        switch (edit.type) {
            case EditType.INPUT:
            case EditType.PASSWORD:
            case EditType.TEXTAREA:
            case EditType.HTML_EDITOR:
            case EditType.CODE_EDITOR:
            case EditType.AUTO_COMPLETE:
            case EditType.COLOR:
            case EditType.ICON:
                return [
                    {abbr: '=',  label: `= ${this.t('query.op.eq')}`,        value: QueryExpression.EQ},
                    {abbr: '≠',  label: `≠ ${this.t('query.op.neq')}`,       value: QueryExpression.NEQ},
                    {abbr: '≈',  label: `≈ ${this.t('query.op.like')}`,      value: QueryExpression.LIKE},
                    {abbr: '≉',  label: `≉ ${this.t('query.op.not_like')}`,  value: QueryExpression.NOT_LIKE},
                    {abbr: '∈',  label: `∈ ${this.t('query.op.in')}`,        value: QueryExpression.IN},
                    {abbr: '∉',  label: `∉ ${this.t('query.op.not_in')}`,   value: QueryExpression.NOT_IN},
                    {abbr: '∅',  label: `∅ ${this.t('query.op.null')}`,      value: QueryExpression.NULL},
                    {abbr: '!∅', label: `!∅ ${this.t('query.op.not_null')}`, value: QueryExpression.NOT_NULL},
                ];
            case EditType.SLIDER:
            case EditType.RATE:
            case EditType.NUMBER:
                return [
                    {abbr: '=',  label: `= ${this.t('query.op.eq')}`,         value: QueryExpression.EQ},
                    {abbr: '≠',  label: `≠ ${this.t('query.op.neq')}`,        value: QueryExpression.NEQ},
                    {abbr: '>',  label: `> ${this.t('query.op.gt')}`,         value: QueryExpression.GT},
                    {abbr: '≥',  label: `≥ ${this.t('query.op.gte')}`,        value: QueryExpression.GTE},
                    {abbr: '<',  label: `< ${this.t('query.op.lt')}`,         value: QueryExpression.LT},
                    {abbr: '≤',  label: `≤ ${this.t('query.op.lte')}`,        value: QueryExpression.LTE},
                    {abbr: '~',  label: `~ ${this.t('query.op.range')}`,      value: QueryExpression.RANGE},
                    {abbr: '∈',  label: `∈ ${this.t('query.op.in')}`,         value: QueryExpression.IN},
                    {abbr: '∉',  label: `∉ ${this.t('query.op.not_in')}`,     value: QueryExpression.NOT_IN},
                    {abbr: '∅',  label: `∅ ${this.t('query.op.null')}`,       value: QueryExpression.NULL},
                    {abbr: '!∅', label: `!∅ ${this.t('query.op.not_null')}`,  value: QueryExpression.NOT_NULL},
                ];
            case EditType.DATE:
                return [
                    {abbr: '~',  label: `~ ${this.t('query.op.range')}`,      value: QueryExpression.RANGE},
                    {abbr: '=',  label: `= ${this.t('query.op.eq')}`,         value: QueryExpression.EQ},
                    {abbr: '>',  label: `> ${this.t('query.op.gt')}`,         value: QueryExpression.GT},
                    {abbr: '≥',  label: `≥ ${this.t('query.op.gte')}`,        value: QueryExpression.GTE},
                    {abbr: '<',  label: `< ${this.t('query.op.lt')}`,         value: QueryExpression.LT},
                    {abbr: '≤',  label: `≤ ${this.t('query.op.lte')}`,        value: QueryExpression.LTE},
                    {abbr: '∅',  label: `∅ ${this.t('query.op.null')}`,       value: QueryExpression.NULL},
                    {abbr: '!∅', label: `!∅ ${this.t('query.op.not_null')}`,  value: QueryExpression.NOT_NULL},
                ];
            case EditType.REFERENCE_TABLE:
            case EditType.REFERENCE_TREE:
                return [
                    {abbr: '=',  label: `= ${this.t('query.op.eq')}`,         value: QueryExpression.EQ},
                    {abbr: '≠',  label: `≠ ${this.t('query.op.neq')}`,        value: QueryExpression.NEQ},
                    {abbr: '∈',  label: `∈ ${this.t('query.op.in')}`,         value: QueryExpression.IN},
                    {abbr: '∉',  label: `∉ ${this.t('query.op.not_in')}`,     value: QueryExpression.NOT_IN},
                    {abbr: '∅',  label: `∅ ${this.t('query.op.null')}`,       value: QueryExpression.NULL},
                    {abbr: '!∅', label: `!∅ ${this.t('query.op.not_null')}`,  value: QueryExpression.NOT_NULL},
                ];
            case EditType.CHOICE:
                return [
                    {abbr: '=',  label: `= ${this.t('query.op.eq')}`,         value: QueryExpression.EQ},
                    {abbr: '≠',  label: `≠ ${this.t('query.op.neq')}`,        value: QueryExpression.NEQ},
                    {abbr: '∈',  label: `∈ ${this.t('query.op.in')}`,         value: QueryExpression.IN},
                    {abbr: '∉',  label: `∉ ${this.t('query.op.not_in')}`,     value: QueryExpression.NOT_IN},
                    {abbr: '∅',  label: `∅ ${this.t('query.op.null')}`,       value: QueryExpression.NULL},
                    {abbr: '!∅', label: `!∅ ${this.t('query.op.not_null')}`,  value: QueryExpression.NOT_NULL},
                ];
            default:
                return [];
        }
    }

    getDisplayType(field: EruptFieldModel): EditType {
        const type = field.eruptFieldJson.edit.type;
        if (type === EditType.TEXTAREA || type === EditType.HTML_EDITOR || type === EditType.CODE_EDITOR || type === EditType.PASSWORD
            || type === EditType.COLOR || type === EditType.ICON) {
            return EditType.INPUT;
        }
        if (type === EditType.REFERENCE_TREE) {
            return EditType.REFERENCE_TABLE;
        }
        if (type === EditType.SLIDER || type === EditType.RATE) {
            return EditType.NUMBER;
        }
        return type;
    }

    isNullOp(field: EruptFieldModel): boolean {
        const op = field.eruptFieldJson.edit?.$operator;
        return op === QueryExpression.NULL || op === QueryExpression.NOT_NULL;
    }

    isRangeOp(field: EruptFieldModel): boolean {
        return field.eruptFieldJson.edit?.$operator === QueryExpression.RANGE;
    }

    numMin(field: EruptFieldModel): number {
        const e = field.eruptFieldJson.edit;
        return e.numberType?.min ?? e.sliderType?.min ?? 0;
    }

    numMax(field: EruptFieldModel): number {
        const e = field.eruptFieldJson.edit;
        return e.numberType?.max ?? e.sliderType?.max ?? e.rateType?.count;
    }

    isTagsInputOp(field: EruptFieldModel): boolean {
        const op = field.eruptFieldJson.edit?.$operator;
        return op === QueryExpression.IN || op === QueryExpression.NOT_IN;
    }

    toggleCollapsed(): void {
        this.collapsed = !this.collapsed;
        this.collapsedChange.emit(this.collapsed);
    }

    onOperatorChange(field: EruptFieldModel): void {
        field.eruptFieldJson.edit.$value = null;
        field.eruptFieldJson.edit.$l_val = null;
        field.eruptFieldJson.edit.$r_val = null;
        this.operatorChange.emit();
    }

    // Operator locked via @Search(lockOperator = true): the operator selector is hidden so the user cannot change it
    isOperatorLocked(field: EruptFieldModel): boolean {
        return !!field.eruptFieldJson.edit?.search?.lockOperator;
    }

}
