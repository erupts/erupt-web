import {Component, EventEmitter, Inject, Input, OnInit, Output} from '@angular/core';
import {Bi, Dimension, DimType} from "../model/bi.model";
import {colRules} from "@shared/model/util.model";
import {ReferenceComponent} from "../components/reference/reference.component";
import {PresetRanges} from "ng-zorro-antd/date-picker";
import {quickDateRanges} from "@shared/util/date.util";
import {DatePipe} from "@angular/common";
import {NzModalService} from "ng-zorro-antd/modal";
import {I18NService} from "@core";
import {ReferenceTableComponent} from "../components/reference-table/reference-table.component";

@Component({
    standalone: false,
    selector: 'bi-dimension',
    templateUrl: './dimension.component.html',
    styleUrls: ['./dimension.component.less'],
    styles: []
})
export class DimensionComponent implements OnInit {

    @Input() bi: Bi;

    @Output() search = new EventEmitter();

    col = colRules[3];

    dimType = DimType;

    dateRanges: PresetRanges = {};

    private datePipe: DatePipe = new DatePipe("zh-cn");

    constructor(@Inject(NzModalService) private modal: NzModalService, private i18n: I18NService) {
    }

    ngOnInit() {
        this.dateRanges = <any>quickDateRanges(key => this.i18n.fanyi(key));
    }

    enterEvent(event) {
        if (event.which === 13) {
            this.search.emit();
        }
    }

    ref(dim: Dimension) {
        let ref = this.modal.create({
            nzWrapClassName: "modal-xs",
            nzDraggable:true,
            nzKeyboard: true,
            nzStyle: {top: "30px"},
            nzTitle: dim.title,
            nzContent: ReferenceComponent,
            nzOnOk: (res) => {
                res.confirmNodeChecked();
            }
        });
        Object.assign(ref.getContentComponent(), {
            dimension: dim,
            code: this.bi.code,
            bi: this.bi
        })
    }

    refTable(dim: Dimension) {
        let ref = this.modal.create({
            nzDraggable:true,
            nzStyle: {top: "20px"},
            nzWrapClassName: "modal-xxl",
            nzBodyStyle: {
                padding: '0',
            },
            nzKeyboard: false,
            nzTitle: dim.title,
            nzContent: ReferenceTableComponent,
            nzOnOk: (res) => {
                res.confirmChecked();
            }
        });
        Object.assign(ref.getContentComponent(), {
            dimension: dim,
            code: this.bi.code,
            bi: this.bi
        })
    }

    clearRef(dim: Dimension) {
        dim.$viewValue = null;
        dim.$value = null;
    }

}
