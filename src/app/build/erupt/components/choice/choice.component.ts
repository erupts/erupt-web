import {Component, Input, OnInit} from '@angular/core';
import {ChoiceEnum} from "../../model/erupt.enum";
import {EruptFieldModel, VL} from "../../model/erupt-field.model";
import {DataService} from "@shared/service/data.service";
import {EruptModel} from "../../model/erupt.model";
import {NzMessageService} from "ng-zorro-antd/message";
import {I18NService} from "@core";
import {EditTypeComponent} from "../edit-type/edit-type.component";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {DataHandlerService} from "../../service/data-handler.service";
import {safeColor} from "../../util/choice-color";

@Component({
    standalone: false,
    selector: 'erupt-choice',
    templateUrl: './choice.component.html',
    styleUrls: ['./choice.component.less'],
    styles: []
})
export class ChoiceComponent implements OnInit {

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

    ngOnInit() {
        if (this.eruptField.eruptFieldJson.edit.choiceType.dependField) {
            // The value the field it depends on first holds is the record's, not a change: the options
            // are read for it, but the value of this one is kept even when they do not offer it
            // (opening a record, or a sheet mounting its row, must not change it)
            let depended: string = null;
            this.eruptModel.eruptFieldModelMap.get(this.eruptField.eruptFieldJson.edit.choiceType.dependField).eruptFieldJson.edit.$valueSubject?.asObservable().subscribe(val => {
                const key = val == null || val === "" ? null : JSON.stringify(val);
                const changed = depended != null && key !== depended;
                depended = key ?? depended;
                let clean = () => {
                    if (changed && this.choiceVL.filter(it => it.value == this.eruptField.eruptFieldJson.edit.$value).length == 0) {
                        this.eruptField.eruptFieldJson.edit.$value = null;
                    }
                }
                this.dataService.findChoiceItemFilter(this.eruptModel.eruptName, this.eruptField.fieldName, this.getFormData(), this.eruptParentName).subscribe(data => {
                    // the record's own value stays on offer while it is kept, or the list would show it blank
                    const value = this.eruptField.eruptFieldJson.edit.$value;
                    const own = !changed && value != null && !data.some(it => it.value == value)
                        && this.eruptField.componentValue?.find(it => it.value == value);
                    this.choiceVL = own ? [own, ...data] : data;
                    clean();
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
