import {Component, Input, OnInit, ViewChild} from '@angular/core';
import {EditTypeComponent} from "../../../erupt/components/edit-type/edit-type.component";
import {EruptBuildModel} from "../../../erupt/model/erupt-build.model";
import {DataService} from "@shared/service/data.service";
import {DataHandlerService} from "../../../erupt/service/data-handler.service";
import {FlowApiService} from "@flow/service/flow-api.service";
import {FormSize, Scene} from "../../../erupt/model/erupt.enum";
import {FormAccessEnum} from "@flow/model/flow.model";

@Component({
    standalone: false,
    selector: 'erupt-flow-form',
    templateUrl: './erupt-flow-form.component.html',
    styleUrls: ['./erupt-flow-form.component.less']
})
export class EruptFlowFormComponent implements OnInit {

    loading: boolean = false;

    @Input() loadingEruptData: boolean = false;

    @Input() readonly: boolean = false;

    @Input() eruptBuild: EruptBuildModel;

    @Input() erupt: string;

    @Input() initValue: boolean = true;

    @Input() formAccesses: Record<string, FormAccessEnum>;

    @Input() defaultFormAccess: FormAccessEnum = FormAccessEnum.DEFAULT

    @Input() size: "large" | "small" | "default" = "default";

    // Launching a flow instance is semantically an ADD; approval views pass Scene.EDIT
    // so @Readonly(add/edit) resolves against the correct scene.
    @Input() mode: Scene = Scene.ADD;

    @ViewChild(EditTypeComponent) private form: EditTypeComponent;

    constructor(private dataService: DataService,
                private flowApiService: FlowApiService,
                private dataHandlerService: DataHandlerService) {

    }

    ngOnInit(): void {
        this.loading = true;
        if (this.erupt) {
            this.flowApiService.eruptFlowBuild(this.erupt).subscribe({
                next: res => {
                    res.data.eruptModel.eruptJson.layout.formSize = FormSize.FULL_LINE;
                    this.dataHandlerService.initErupt(res.data)
                    this.eruptBuild = res.data;
                    this.initEruptValue();
                },
                complete: () => {
                    this.loading = false;
                }
            })
        } else {
            if (this.initValue) {
                this.initEruptValue(() => {
                    this.loading = false;
                });
            } else {
                this.loading = false;
            }
        }
        if (this.formAccesses) {
            if (this.eruptBuild) {
                for (let eruptFieldModel of this.eruptBuild.eruptModel.eruptFieldModels) {
                    let access: FormAccessEnum = this.formAccesses[eruptFieldModel.fieldName];
                    if (access) {
                        switch (access) {
                            case FormAccessEnum.READONLY:
                                eruptFieldModel.eruptFieldJson.edit.readOnly = {
                                    add: true,
                                    edit: true,
                                };
                                break;
                            case FormAccessEnum.READ_WRITE:
                                eruptFieldModel.eruptFieldJson.edit.readOnly = {
                                    add: false,
                                    edit: false,
                                };
                                break;
                            case FormAccessEnum.HIDE:
                                eruptFieldModel.eruptFieldJson.edit.show = false;
                                break;
                            case FormAccessEnum.NOT_NULL:
                                eruptFieldModel.eruptFieldJson.edit.notNull = true;
                                break;
                        }
                    } else {
                        switch (this.defaultFormAccess) {
                            case FormAccessEnum.READ_WRITE:
                                eruptFieldModel.eruptFieldJson.edit.readOnly = {
                                    add: false,
                                    edit: false,
                                };
                                break
                            case FormAccessEnum.NOT_NULL:
                                eruptFieldModel.eruptFieldJson.edit.notNull = true;
                                break
                            case FormAccessEnum.HIDE:
                                eruptFieldModel.eruptFieldJson.edit.show = false;
                                break
                            case FormAccessEnum.READONLY:
                                eruptFieldModel.eruptFieldJson.edit.readOnly = {
                                    add: true,
                                    edit: true,
                                };
                                break
                        }
                    }
                }
            }
        }
    }

    // see EditTypeComponent.numbersValid; a form not drawn has nothing typed in it
    numbersValid(): boolean {
        return this.form?.numbersValid() ?? true;
    }

    initEruptValue(complete?: Function) {
        this.dataService.getInitValue(this.eruptBuild.eruptModel.eruptName).subscribe(data => {
            this.dataHandlerService.objectToEruptValue(data, this.eruptBuild);
            complete?.();
        })
    }

}
