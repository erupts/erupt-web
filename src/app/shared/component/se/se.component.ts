import {
    ChangeDetectionStrategy,
    Component,
    computed,
    contentChild,
    DestroyRef,
    Directive,
    effect,
    inject,
    input,
    signal,
    ViewEncapsulation
} from "@angular/core";
import {NgModel} from "@angular/forms";
import {Subscription} from "rxjs";
import {NzFormStatusService} from "ng-zorro-antd/core/form";
import {NzIconDirective} from "ng-zorro-antd/icon";
import {NzTooltipDirective} from "ng-zorro-antd/tooltip";

export type SELayout = "horizontal" | "vertical" | "inline";

// Half of this is the padding each side of an item, and the negative margin of the container
const GUTTER = 32;

// The width a label takes beside its control
const LABEL_WIDTH = 150;

let nextId = 0;

/**
 * The form a group of {@link SEComponent} sits in: it settles whether labels stand beside their
 * controls or above them. The markup and class names are those of the @delon/abc component this
 * replaces, so every style written against them still applies.
 */
@Directive({
    selector: "[se-container]",
    host: {
        class: "ant-row se__container",
        "[class.se__horizontal]": "nzLayout() === 'horizontal'",
        "[class.se__vertical]": "nzLayout() === 'vertical'",
        "[class.se__inline]": "nzLayout() === 'inline'",
        "[class.se__compact]": "nzLayout() === 'inline'",
        "[style.margin-left.px]": "-gutter() / 2",
        "[style.margin-right.px]": "-gutter() / 2"
    }
})
export class SEContainerDirective {

    nzLayout = input<SELayout>("horizontal");

    gutter = computed(() => this.nzLayout() === "horizontal" ? GUTTER : 0);

}

/**
 * One labelled control of a form: the label with its required mark and help icon, then whatever
 * is projected. A control bound with ngModel turns the item red once it is edited into an invalid
 * state, and is what a click on the label focuses.
 */
@Component({
    selector: "se",
    template: `
        <div class="ant-form-item-label" [class.se__nolabel]="!label()" [style.width.px]="labelWidth()">
            @if (label(); as text) {
                <label class="se__label" [attr.for]="controlId()" [class.ant-form-item-required]="required()">
                    <span class="se__label-text">{{ text }}</span>
                    @if (optionalHelp(); as help) {
                        <span class="se__label-optional se__label-optional-no-text">
                            <nz-icon nz-tooltip [nzTooltipTitle]="help" nzType="question-circle"/>
                        </span>
                    }
                </label>
            }
        </div>
        <div class="ant-form-item-control se__control">
            <div class="ant-form-item-control-input">
                <div class="ant-form-item-control-input-content">
                    <ng-content/>
                </div>
            </div>
        </div>
    `,
    host: {
        "[class]": "cls()",
        "[class.ant-form-item-has-error]": "invalid()",
        "[style.padding-left.px]": "container.gutter() / 2",
        "[style.padding-right.px]": "container.gutter() / 2"
    },
    providers: [NzFormStatusService],
    imports: [NzIconDirective, NzTooltipDirective],
    changeDetection: ChangeDetectionStrategy.OnPush,
    encapsulation: ViewEncapsulation.None
})
export class SEComponent {

    label = input<string>();

    required = input<boolean>(false);

    optionalHelp = input<string>();

    protected container = inject(SEContainerDirective);

    private status = inject(NzFormStatusService);

    private control = contentChild(NgModel);

    protected controlId = signal<string | null>(null);

    protected invalid = signal(false);

    protected labelWidth = computed(() => this.container.nzLayout() === "horizontal" ? LABEL_WIDTH : null);

    // Beside their labels the items share a row two by two, one to a row on a phone
    protected cls = computed(() => "ant-form-item se__item"
        + (this.container.nzLayout() === "horizontal" ? " ant-col-xs-24 ant-col-sm-12" : ""));

    constructor() {
        let watching: Subscription | undefined;
        inject(DestroyRef).onDestroy(() => watching?.unsubscribe());
        effect(() => {
            const control = this.control();
            watching?.unsubscribe();
            if (!control) return;
            watching = control.statusChanges?.subscribe(status => this.mark(control, status === "INVALID"));
            const accessor: any = control.valueAccessor;
            const el: HTMLElement | undefined = (accessor?.elementRef ?? accessor?._elementRef)?.nativeElement;
            if (el) {
                this.controlId.set(el.id ||= `_se-${++nextId}`);
            }
        });
    }

    // A control nobody has touched yet is not reported, however empty it is
    private mark(control: NgModel, invalid: boolean) {
        if (control.disabled) return;
        this.invalid.set(invalid && !!control.dirty);
        this.status.formStatusChanges.next({status: this.invalid() ? "error" : "", hasFeedback: false});
    }

}

export const SE_COMPONENTS = [SEContainerDirective, SEComponent];
