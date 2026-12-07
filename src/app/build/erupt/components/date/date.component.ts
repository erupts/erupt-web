import {Component, Input, OnInit} from '@angular/core';
import {Edit, EruptFieldModel} from "../../model/erupt-field.model";
import {DateEnum, PickerMode} from "../../model/erupt.enum";
import {DatePipe} from "@angular/common";
import {DisabledDateFn, NzDateMode, PresetRanges} from "ng-zorro-antd/date-picker";
import {endOfDay, startOfDay} from 'date-fns';
import {parseDate, quickDateRanges} from "@shared/util/date.util";
import {I18NService} from "@core";

@Component({
    standalone: false,
    selector: 'erupt-date',
    templateUrl: './date.component.html',
    styles: []
})
export class DateComponent implements OnInit {

    @Input() size: 'large' | 'small' | "default" = "default";

    @Input() field: EruptFieldModel;

    @Input() range: boolean = false;

    @Input() readonly: boolean;

    private datePipe: DatePipe;

    edit: Edit;

    dateRanges: PresetRanges = {};

    dateEnum = DateEnum;

    startToday: Date;

    endToday: Date;

    minDate: Date;

    maxDate: Date;

    rangeMode: NzDateMode;

    constructor(private i18n: I18NService) {
        this.datePipe = i18n.datePipe;
    }

    ngOnInit() {
        this.init();
    }

    init() {
        this.startToday = startOfDay(new Date());
        this.endToday = endOfDay(new Date());
        this.dateRanges = <any>quickDateRanges(key => this.i18n.fanyi(key));
        this.edit = this.field.eruptFieldJson.edit;
        // Explicit min / max bounds (yyyy-MM-dd). Empty means unbounded.
        const dt = this.edit.dateType;
        this.minDate = dt.min ? startOfDay(parseDate(dt.min, 'yyyy-MM-dd')) : null;
        this.maxDate = dt.max ? endOfDay(parseDate(dt.max, 'yyyy-MM-dd')) : null;
        if (this.range) {
            switch (this.field.eruptFieldJson.edit.dateType.type) {
                case DateEnum.DATE:
                case DateEnum.DATE_TIME:
                    this.rangeMode = 'date'
                    break;
                case DateEnum.WEEK:
                    this.rangeMode = 'week'
                    break;
                case DateEnum.MONTH:
                    this.rangeMode = 'month'
                    break;
                case DateEnum.QUARTER:
                    this.rangeMode = 'quarter'
                    break;
                case DateEnum.YEAR:
                    this.rangeMode = 'year'
                    break;
            }
        }
    }

    disabledDate: DisabledDateFn = (date) => {
        // Explicit bounds take priority and combine with the relative picker mode.
        if (this.minDate && date.getTime() < this.minDate.getTime()) {
            return true;
        }
        if (this.maxDate && date.getTime() > this.maxDate.getTime()) {
            return true;
        }
        if (this.edit.dateType.pickerMode == PickerMode.FUTURE) {
            return date.getTime() < this.startToday.getTime();
        } else if (this.edit.dateType.pickerMode == PickerMode.HISTORY) {
            return date.getTime() > this.endToday.getTime();
        }
        return false;
    };


}
