import {Directive, inject} from "@angular/core";
import {NzInputNumberComponent} from "ng-zorro-antd/input-number";
import {fitsPrecision} from "../../util/number-limit";

/**
 * A number box that keeps what was typed. ng-zorro clamps a number out of range and rounds extra decimals
 * on blur, so another number than the one typed is saved without a word; with this the form gets the number
 * as typed and says what is wrong with it (numberRefusal). The arrows still stop at the limits.
 *
 * shortcut: replaces private methods of ng-zorro 21, keep-typed.directive.spec.ts tells when an upgrade breaks it
 */
@Directive({
    standalone: false,
    selector: "nz-input-number[eruptKeepTyped]"
})
export class KeepTypedDirective {

    constructor() {
        const box: any = inject(NzInputNumberComponent);
        const byTyping = box.setValueByTyping;
        const typed = (): number => +(box.nzParser() ? box.nzParser()(box.displayValue()) : box.displayValue().trim().replace(/,/g, "").replace(/。/g, "."));
        box.updateValue = (value: any) => {
            value = value == null ? null : +value;
            if (box.value() !== value) {
                box.value.set(value);
                box.onChange(value);
            }
        };
        box.setValue = (value: any) => {
            value = value == null ? null : +value;
            const precision = box.nzPrecision();
            const rounds = !box.nzFormatter() && precision != null && value != null && !fitsPrecision(value, precision);
            box.displayValue.set(value == null ? "" : rounds ? String(value) : (box.nzFormatter() ?? box.defaultFormatter)(value));
            box.updateValue(value);
        };
        box.setValueByTyping = (text: string) => {
            byTyping.call(box, text);
            if (text.trim() && !isNaN(typed())) {
                box.updateValue(typed());
            }
        };
        box.fixValue = () => {
            if (box.displayValue() !== "") {
                box.setValue(box.displayValue().trim() && !isNaN(typed()) ? typed() : box.value());
            }
        };
    }

}
