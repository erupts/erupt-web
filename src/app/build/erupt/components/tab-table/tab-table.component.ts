import {Component, HostListener, Inject, Input, OnChanges, OnInit, ViewChild} from "@angular/core";
import {EruptBuildModel} from "../../model/erupt-build.model";
import {DataService} from "@shared/service/data.service";
import {EditTypeComponent} from "../edit-type/edit-type.component";
import {colRules} from "@shared/model/util.model";
import {DataHandlerService} from "../../service/data-handler.service";
import {EruptFieldModel} from "../../model/erupt-field.model";
import {ReferenceTableComponent} from "../reference-table/reference-table.component";
import {BuildConfig} from "../../model/build-config";
import {Status} from "../../model/erupt-api.model";
import {EditType, Scene, SelectMode} from "../../model/erupt.enum";
import {UiBuildService} from "../../service/ui-build.service";
import {I18NService} from "@core";
import {STChange, STColumn, STColumnButton, STComponent} from "@shared/component/st";
import {NzMessageService} from "ng-zorro-antd/message";
import {NzModalService} from "ng-zorro-antd/modal";
import {gridFields} from "../../util/sub-row.util";


@Component({
    standalone: false,
    selector: "tab-table",
    templateUrl: "./tab-table.component.html",
    styles: [],
    styleUrls: ["./tab-table.component.less"]
})
export class TabTableComponent implements OnInit, OnChanges {

    @Input() eruptBuildModel: EruptBuildModel;

    @Input() tabErupt: {
        eruptBuildModel: EruptBuildModel;
        eruptFieldModel: EruptFieldModel;
    };

    @Input() mode: "refer-add" | "add" = "add";

    @ViewChild("st", {static: false}) st: STComponent;

    @Input() onlyRead: boolean = false;

    // menu-bound ancestor erupt: set when this tab is nested inside another sub-form (e.g. MULTI_FORM)
    @Input() eruptParentName: string;

    @Input() trail: string[];

    clientWidth = document.body.clientWidth;

    @HostListener("window:resize")
    onWindowResize() {
        this.clientWidth = document.body.clientWidth;
    }

    // rows are typed straight into the table (TabGridComponent) unless the sub model holds a
    // field only a whole form can draw, which keeps the modal per row
    get grid(): boolean {
        return !this.onlyRead && this.mode == "add" && this.gridCapable;
    }

    private gridCapable: boolean;

    column: STColumn[];

    tableWidth: string;

    checkedRow = [];

    stConfig = new BuildConfig().stConfig;

    loading = true;

    // temp pk sequence for unsaved rows; random values collide and break pk-based row matching
    private tempPkSeq: number = 0;

    constructor(private dataService: DataService,
                private uiBuildService: UiBuildService,
                private dataHandlerService: DataHandlerService,
                private i18n: I18NService,
                @Inject(NzModalService) private modal: NzModalService,
                @Inject(NzMessageService) private msg: NzMessageService) {
    }

    ngOnInit() {
        // a field no cell holds (a nested sub-table, ...) is edited in the row's dialog
        this.gridCapable = gridFields(this.tabErupt.eruptBuildModel.eruptModel, false).cells.length > 0;
        this.stConfig.stPage.front = true;
        let tabEdit = this.tabErupt.eruptFieldModel.eruptFieldJson.edit;
        if (tabEdit.$value) {

        } else {
            tabEdit.$value = [];
        }
        setTimeout(() => {
            this.loading = false;
        }, 300);
    }

    // columns follow the inputs: the record panel flips onlyRead in place when switching view <-> edit
    ngOnChanges() {
        let flatColumns: STColumn[];
        if (this.onlyRead) {
            flatColumns = this.uiBuildService.viewToAlainTableConfig(this.tabErupt.eruptBuildModel, false);
        } else {
            const viewValue: STColumn[] = [];
            viewValue.push({
                title: "",
                type: "checkbox",
                width: "50px",
                fixed: "left",
                className: "text-center",
                index: this.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol
            });

            viewValue.push(...this.uiBuildService.viewToAlainTableConfig(this.tabErupt.eruptBuildModel, false));
            let operators: STColumnButton[] = [];
            if (this.mode == "add") {
                operators.push({
                    icon: "edit",
                    click: (record: any, modal: any, comp: STComponent) => {
                        this.dataHandlerService.objectToEruptValue(record, this.tabErupt.eruptBuildModel);
                        let ref = this.modal.create({
                            nzWrapClassName: "modal-lg",
                            nzDraggable:true,
                            nzStyle: {top: "20px"},
                            nzMaskClosable: false,
                            nzKeyboard: false,
                            nzTitle: this.i18n.fanyi("global.editor"),
                            nzContent: EditTypeComponent,
                            nzOnOk: async () => {
                                if (!ref.getContentComponent().eruptEditValidate()) {
                                    return false;
                                }
                                let obj = this.dataHandlerService.eruptValueToObject(this.tabErupt.eruptBuildModel);
                                let result = await this.dataService.eruptTabUpdate(this.eruptBuildModel.eruptModel.eruptName, this.tabErupt.eruptFieldModel.fieldName, obj, this.eruptParentName)
                                    .toPromise().then(resp => resp);
                                if (result.status == Status.SUCCESS) {
                                    obj = result.data;
                                    this.objToLine(obj);
                                    let tabPrimaryKeyCol = this.tabErupt.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
                                    // pk is not an editable field, so the round-tripped object may lose it
                                    obj[tabPrimaryKeyCol] = record[tabPrimaryKeyCol];
                                    let $value = this.tabErupt.eruptFieldModel.eruptFieldJson.edit.$value;
                                    let index = $value.findIndex(val => record[tabPrimaryKeyCol] == val[tabPrimaryKeyCol]);
                                    if (index > -1) {
                                        $value[index] = obj;
                                    }
                                    this.st.reload();
                                    return true;
                                } else {
                                    return false;
                                }
                            }
                        });
                        ref.getContentComponent().col = colRules[3]
                        ref.getContentComponent().eruptBuildModel = this.tabErupt.eruptBuildModel
                        ref.getContentComponent().parentEruptName = this.eruptParentName || this.eruptBuildModel.eruptModel.eruptName;
                    }
                });
            }
            operators.push({
                icon: {
                    type: "delete",
                    theme: "twotone",
                    twoToneColor: "#f00"
                },
                type: "del",
                pop: this.i18n.fanyi("table.delete.hint"),
                click: (record, modal, comp: STComponent) => {
                    let $value = this.tabErupt.eruptFieldModel.eruptFieldJson.edit.$value;
                    for (let i in <any[]>$value) {
                        let tabPrimaryKeyCol = this.tabErupt.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
                        if (record[tabPrimaryKeyCol] == $value[i][tabPrimaryKeyCol]) {
                            $value.splice(i, 1);
                            break;
                        }
                    }
                    this.st.reload();
                }
            });
            viewValue.push({
                title: this.i18n.fanyi("table.operation"),
                fixed: "right",
                width: "80px",
                className: "text-center",
                buttons: operators
            });
            flatColumns = viewValue;
        }
        // width is summed over the leaf columns; the grouped list carries width-less parents
        this.tableWidth = UiBuildService.calcTableWidth(flatColumns);
        this.column = UiBuildService.groupColumns(flatColumns);
    }

    addData() {
        // this.dataHandlerService.emptyEruptValue(this.tabErupt.eruptBuildModel);
        this.dataService.getInitValue(this.tabErupt.eruptBuildModel.eruptModel.eruptName, this.eruptParentName || this.eruptBuildModel.eruptModel.eruptName).subscribe(data => {
            this.dataHandlerService.objectToEruptValue(data, this.tabErupt.eruptBuildModel);
            let ref = this.modal.create({
                nzWrapClassName: "modal-lg",
                nzDraggable:true,
                nzStyle: {top: "50px"},
                nzMaskClosable: false,
                nzKeyboard: false,
                nzTitle: this.i18n.fanyi("global.add"),
                nzContent: EditTypeComponent,
                nzOnOk: async () => {
                    if (!ref.getContentComponent().eruptEditValidate()) {
                        return false;
                    }
                    let obj: any = this.dataHandlerService.eruptValueToObject(this.tabErupt.eruptBuildModel);
                    let result = await this.dataService.eruptTabAdd(this.eruptBuildModel.eruptModel.eruptName, this.tabErupt.eruptFieldModel.fieldName, obj, this.eruptParentName).toPromise().then(resp => resp);
                    if (result.status == Status.SUCCESS) {
                        obj = result.data;
                        obj[this.tabErupt.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol] = --this.tempPkSeq;
                        let edit = this.tabErupt.eruptFieldModel.eruptFieldJson.edit;
                        this.objToLine(obj);
                        if (!edit.$value) {
                            edit.$value = [];
                        }
                        edit.$value.push(obj);
                        this.st.reload();
                        return true;
                    } else {
                        return false;
                    }
                }
            });
            ref.getContentComponent().mode = Scene.ADD;
            ref.getContentComponent().eruptBuildModel = this.tabErupt.eruptBuildModel;
            ref.getContentComponent().parentEruptName = this.eruptParentName || this.eruptBuildModel.eruptModel.eruptName;
        });
    }

    addDataByRefer() {
        let eruptModel = this.eruptBuildModel.eruptModel;
        let depend = this.tabErupt.eruptFieldModel.eruptFieldJson.edit.referenceTableType.dependField;
        let dependVal = null;
        if (depend) {
            const dependField: EruptFieldModel = eruptModel.eruptFieldModelMap.get(depend);
            if (dependField.eruptFieldJson.edit.$value) {
                dependVal = dependField.eruptFieldJson.edit.$value;
            } else {
                this.msg.warning(this.i18n.fanyi("global.pre_select") + dependField.eruptFieldJson.edit.title);
                return;
            }
        }

        let ref = this.modal.create({
            nzStyle: {top: "20px"},
            nzDraggable:true,
            nzWrapClassName: "modal-xxl",
            nzBodyStyle: {padding: "0"},
            nzMaskClosable: false,
            nzKeyboard: false,
            nzTitle: this.i18n.fanyi("global.new"),
            nzContent: ReferenceTableComponent,
            nzOkText: this.i18n.fanyi("global.add"),
            nzOnOk: () => {
                let tabEruptModel = this.tabErupt.eruptBuildModel.eruptModel;
                let edit = this.tabErupt.eruptFieldModel.eruptFieldJson.edit;
                if (!edit.$tempValue) {
                    this.msg.warning(this.i18n.fanyi("global.select.one"));
                    return false;
                }
                if (!edit.$value) {
                    edit.$value = [];
                }

                for (let v of edit.$tempValue) {
                    for (let key in v) {
                        let eruptFieldModel = tabEruptModel.eruptFieldModelMap.get(key);
                        if (eruptFieldModel) {
                            let ed = eruptFieldModel.eruptFieldJson.edit;
                            switch (ed.type) {
                                case EditType.BOOLEAN:
                                    // the query returns the raw boolean; older payloads carried the wording
                                    v[key] = typeof v[key] === "boolean" ? v[key] : v[key] === ed.boolType.trueText;
                                    break;
                                case EditType.CHOICE:
                                    // the query returns the stored value; older payloads carried the label
                                    for (let vl of eruptFieldModel.componentValue) {
                                        if (vl.value == v[key]) {
                                            break;
                                        }
                                        if (vl.label == v[key]) {
                                            v[key] = vl.value;
                                            break;
                                        }
                                    }
                                    break;
                            }
                        }
                        if (key.indexOf("_") != -1) {
                            let kk = key.split("_");
                            v[kk[0]] = v[kk[0]] || {};
                            v[kk[0]][kk[1]] = v[key];
                        }
                    }
                }
                edit.$value.push(...edit.$tempValue);
                edit.$value = [...new Set(edit.$value)]; //deduplicate
                return true;
            }
        });
        Object.assign(ref.getContentComponent(), {
            eruptBuild: this.eruptBuildModel,
            eruptField: this.tabErupt.eruptFieldModel,
            mode: SelectMode.checkbox,
            tabRef: true,
            dependVal: dependVal,
            parentEruptName: this.eruptParentName
        })
    }


    objToLine(obj: any) {
        for (let key in obj) {
            if (typeof obj[key] === 'object') {
                for (let ii in <any>obj[key]) {
                    obj[key + "_" + ii] = obj[key][ii];
                }
            }
        }
    }

    stChange(event: STChange) {
        if (event.type === "checkbox") {
            this.checkedRow = event.checkbox;
        }
    }

    deleteData() {
        if (this.checkedRow.length) {
            let value = this.tabErupt.eruptFieldModel.eruptFieldJson.edit.$value;
            for (let i in <any[]>value) {
                let tabPrimaryKeyCol = this.tabErupt.eruptBuildModel.eruptModel.eruptJson.primaryKeyCol;
                this.checkedRow.forEach((cr) => {
                    if (cr[tabPrimaryKeyCol] == value[i][tabPrimaryKeyCol]) {
                        value.splice(i, 1);
                    }
                });
            }
            this.st.reload();
            this.checkedRow = [];
        } else {
            this.msg.warning(this.i18n.fanyi("global.delete.hint.check"));
        }
    }

}
