import {Component, Input, OnInit} from '@angular/core';
import {MultiChoiceEnum} from "../../model/erupt.enum";
import {EruptModel} from "../../model/erupt.model";
import {EruptFieldModel} from "../../model/erupt-field.model";
import {Subscription} from "rxjs";
import {DataService} from "@shared/service/data.service";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {DataHandlerService} from "../../service/data-handler.service";
import {TransferOption} from "../transfer/transfer.component";
import {safeColor} from "../../util/choice-color";

@Component({
    standalone: false,
    selector: 'erupt-multi-choice',
    templateUrl: './multi-choice.component.html',
    styleUrls: ['./multi-choice.component.less']
})
export class MultiChoiceComponent implements OnInit {

    @Input() eruptModel: EruptModel;

    @Input() eruptBuildModel: EruptBuildModel;

    @Input() eruptField: EruptFieldModel;

    @Input() readonly: boolean = false;

    @Input() size: 'large' | 'small' | "default" = "default";

    @Input() eruptParentName: string;

    multiChoiceEnum = MultiChoiceEnum;

    constructor(private dataService: DataService,
                private dataHandlerService: DataHandlerService) {
    }

    ngOnInit(): void {
        if (this.eruptField.eruptFieldJson.edit.multiChoiceType.dependField) {
            let depended: string = null, changed = false;
            let asking: Subscription; // an older question answered late must not replace the options of the newer one
            this.eruptModel.eruptFieldModelMap.get(this.eruptField.eruptFieldJson.edit.multiChoiceType.dependField)
                .eruptFieldJson.edit.$valueSubject?.asObservable().subscribe(val => {
                // (as a choice does: the value the field depended on first holds is no change of it)
                const key = val == null || val === "" ? null : JSON.stringify(val);
                changed ||= depended != null && key !== depended;
                depended = key ?? depended;
                asking?.unsubscribe();
                asking = this.dataService.findChoiceItemFilter(this.eruptModel.eruptName, this.eruptField.fieldName, this.getFormData(), this.eruptParentName).subscribe(data => {
                    this.eruptField.componentValue = data;
                    if (changed && this.eruptField.eruptFieldJson.edit.$value) {
                        this.eruptField.eruptFieldJson.edit.$value = this.eruptField.eruptFieldJson.edit.$value.filter((value) => {
                            return this.eruptField.componentValue.some(cv => cv.value == String(value));
                        })
                    }
                    changed = false;
                })
            })
        }
    }

    // VL list as transfer options, memoized on the componentValue reference (dependField reloads replace it)
    private transferSrc: any[];

    private transferCache: TransferOption[];

    get transferOptions(): TransferOption[] {
        const items = this.eruptField.componentValue;
        if (!this.transferCache || this.transferSrc !== items) {
            this.transferSrc = items;
            this.transferCache = (items || []).map(vl => ({
                key: this.isNumeric(vl.value) ? parseInt(vl.value) : vl.value,
                title: vl.label,
                description: vl.desc,
                disabled: vl.disable
            }));
        }
        return this.transferCache;
    }

    getFormData(): object {
        return this.eruptBuildModel
            ? this.dataHandlerService.eruptValueToObject(this.eruptBuildModel)
            : {};
    }

    isNumeric(str: string): boolean {
        return !isNaN(parseFloat(str)) && isFinite(parseFloat(str));
    }

    includes(arr: any[], ele: any) {
        if (arr) {
            return arr.some(item => item == ele)
        }
        return false;
    }

    onCheckChange(value: any, checked: boolean) {
        const values: any[] = this.eruptField.eruptFieldJson.edit.$value || [];
        if (checked) {
            if (!this.includes(values, value)) values.push(value);
        } else {
            const idx = values.findIndex(v => v == value);
            if (idx !== -1) values.splice(idx, 1);
        }
        this.eruptField.eruptFieldJson.edit.$value = [...values];
    }

    isAllChecked(): boolean {
        const items = this.eruptField.componentValue;
        const values = this.eruptField.eruptFieldJson.edit.$value;
        if (!items?.length || !values?.length) return false;
        return items.filter(v => !v.disable).every(v => this.includes(values, v.value));
    }

    isIndeterminate(): boolean {
        const items = this.eruptField.componentValue;
        const values = this.eruptField.eruptFieldJson.edit.$value;
        if (!items?.length || !values?.length) return false;
        return !this.isAllChecked() && items.some(v => this.includes(values, v.value));
    }

    toggleAll(checked: boolean) {
        if (checked) {
            this.eruptField.eruptFieldJson.edit.$value = this.eruptField.componentValue
                .filter(v => !v.disable)
                .map(v => this.isNumeric(v.value) ? parseInt(v.value) : v.value);
        } else {
            this.eruptField.eruptFieldJson.edit.$value = [];
        }
    }

    getValueColor(value: any): string {
        const item = this.eruptField.componentValue?.find(vl => {
            const vlValue = this.isNumeric(vl.value) ? parseInt(vl.value) : vl.value;
            return vlValue == value;
        });
        return safeColor(item?.color);
    }

    protected readonly parseInt = parseInt;

}
