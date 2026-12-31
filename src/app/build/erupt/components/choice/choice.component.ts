import {Component, DoCheck, Input, OnInit} from '@angular/core';
import {ChoiceEnum} from "../../model/erupt.enum";
import {EruptFieldModel, VL} from "../../model/erupt-field.model";
import {Subscription} from "rxjs";
import {DataService} from "@shared/service/data.service";
import {EruptModel} from "../../model/erupt.model";
import {NzMessageService} from "ng-zorro-antd/message";
import {I18NService} from "@core";
import {EditTypeComponent} from "../edit-type/edit-type.component";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {DataHandlerService} from "../../service/data-handler.service";
import {safeColor} from "../../util/choice-color";
import {PARENT_FIELD} from "../../util/sub-row.util";

@Component({
    standalone: false,
    selector: 'erupt-choice',
    templateUrl: './choice.component.html',
    styleUrls: ['./choice.component.less'],
    styles: []
})
export class ChoiceComponent implements OnInit, DoCheck {

    @Input() eruptModel: EruptModel;

    @Input() eruptBuildModel: EruptBuildModel;

    @Input() eruptField: EruptFieldModel;

    @Input() editType: EditTypeComponent;

    @Input() eruptParentName: string;

    @Input() readonly: boolean = false;

    @Input() checkAll: boolean = false;

    @Input() size: 'large' | 'small' | "default" = "default";

    isLoading = false;

    choiceEnum = ChoiceEnum;

    @Input() selectMode: boolean = false;

    // render the select in multiple mode (e.g. search with IN / NOT_IN operator)
    @Input() multiple: boolean = false;

    choiceVL: VL[] = [];

    constructor(private dataService: DataService,
                private msg: NzMessageService,
                private i18n: I18NService,
                private dataHandlerService: DataHandlerService) {
    }

    // options that follow the form the row sits in are handed to the row by its grid, which asks them once for all its rows
    private handed: boolean = false;

    ngDoCheck() {
        if (this.handed && this.choiceVL !== this.eruptField.componentValue) {
            this.choiceVL = this.eruptField.componentValue || [];
        }
    }

    ngOnInit() {
        if (this.eruptField.eruptFieldJson.edit.choiceType.dependField?.startsWith(PARENT_FIELD)) {
            this.handed = true;
            this.choiceVL = this.eruptField.componentValue || [];
        } else if (this.eruptField.eruptFieldJson.edit.choiceType.dependField) {
            // The value the field it depends on first holds is the record's, not a change: the options
            // are read for it, but the value of this one is kept even when they do not offer it
            // (opening a record, or a sheet mounting its row, must not change it)
            let depended: string = null, changed = false;
            let asking: Subscription; // an older question answered late must not replace the options of the newer one
            this.eruptModel.eruptFieldModelMap.get(this.eruptField.eruptFieldJson.edit.choiceType.dependField).eruptFieldJson.edit.$valueSubject?.asObservable().subscribe(val => {
                const key = val == null || val === "" ? null : JSON.stringify(val);
                changed ||= depended != null && key !== depended;
                depended = key ?? depended;
                let clean = () => {
                    if (changed && this.choiceVL.filter(it => it.value == this.eruptField.eruptFieldJson.edit.$value).length == 0) {
                        this.eruptField.eruptFieldJson.edit.$value = null;
                    }
                }
                asking?.unsubscribe();
                asking = this.dataService.findChoiceItemFilter(this.eruptModel.eruptName, this.eruptField.fieldName, this.getFormData(), this.eruptParentName).subscribe(data => {
                    // the record's own value stays on offer while it is kept, or the list would show it blank
                    const value = this.eruptField.eruptFieldJson.edit.$value;
                    const own = !changed && value != null && !data.some(it => it.value == value)
                        && this.eruptField.componentValue?.find(it => it.value == value);
                    this.choiceVL = own ? [own, ...data] : data;
                    clean();
                    changed = false;
                })
            })
        } else {
            this.choiceVL = this.eruptField.componentValue
        }
    }

    getFormData(): object {
        return this.eruptBuildModel
            ? this.dataHandlerService.eruptValueToObject(this.eruptBuildModel)
            : {};
    }

    // the colour of the picked value, for the pill the select shows it in
    colorOf(value: any): string {
        const vl = this.choiceVL.find(it => it.value == value);
        return safeColor(vl?.color);
    }

    refresh() {
        this.isLoading = true;
        this.dataService.findChoiceItemFilter(this.eruptModel.eruptName, this.eruptField.fieldName, this.getFormData(), this.eruptParentName).subscribe(data => {
            this.eruptField.componentValue = data;
            this.choiceVL = data;
            this.isLoading = false;
        });
    }

}
