import {ChangeDetectorRef, Component, Input, OnInit, ViewChild} from '@angular/core';
import {finalize} from "rxjs/operators";
import {FlowApiService} from "@flow/service/flow-api.service";
import {FlowUpmsApiService} from "@flow/service/flow-upms-api.service";
import {EruptFlowFormComponent} from "@flow/components/erupt-flow-form/erupt-flow-form.component";
import {NodeRule} from "@flow/model/node.model";
import {FlowSimulation, FlowTurn} from "@flow/model/flow-instance.model";
import {EruptBuildModel} from "../../../../erupt/model/erupt-build.model";
import {DataHandlerService} from "../../../../erupt/service/data-handler.service";
import {KV} from "../../../../erupt/model/util.model";
import {EditType} from "../../../../erupt/model/erupt.enum";
import {NzMessageService} from "ng-zorro-antd/message";
import {I18NService} from "@core";

/**
 * Dry-runs the rule on the canvas, saved or not, for one form and one initiator: the path lights up on a
 * read-only copy of the canvas and the steps name who each node goes to. The backend writes nothing.
 */
@Component({
    standalone: false,
    selector: 'app-flow-simulate',
    templateUrl: './flow-simulate.component.html',
    styleUrls: ['./flow-simulate.component.less']
})
export class FlowSimulateComponent implements OnInit {

    @Input() erupt: string;

    @Input() rule: NodeRule[];

    // the designer's own build: the canvas reads field titles from it, the form below loads another to hold values
    @Input() eruptBuild: EruptBuildModel;

    @ViewChild(EruptFlowFormComponent) form: EruptFlowFormComponent;

    users: KV<number, string>[] = [];

    // empty: the flow is launched as the current user
    initiator: number;

    running = false;

    simulation: FlowSimulation;

    progress: Record<string, FlowTurn>;

    // what the start node asks of the form (required, read-only, hidden fields), as the launch dialog applies it
    get formAccesses() {
        return this.rule?.[0]?.prop?.formAccesses;
    }

    constructor(private flowApiService: FlowApiService,
                private flowUpmsApiService: FlowUpmsApiService,
                private dataHandlerService: DataHandlerService,
                private msg: NzMessageService,
                private i18n: I18NService,
                private cdr: ChangeDetectorRef) {
    }

    ngOnInit(): void {
        this.flowUpmsApiService.users().subscribe(res => {
            this.users = res.data;
            this.cdr.markForCheck();
        });
    }

    run(): void {
        if (this.running || !this.form?.eruptBuild) {
            return;
        }
        // as a launch would be refused: the run stands for one
        const missing = missingRequired(this.form.eruptBuild);
        if (missing) {
            this.msg.warning(missing + " " + this.i18n.fanyi("edit_type.step_required"));
            return;
        }
        this.running = true;
        this.flowApiService.simulate({
            erupt: this.erupt,
            rule: this.rule,
            initiator: this.initiator,
            data: this.dataHandlerService.eruptValueToObject(this.form.eruptBuild)
        }).pipe(finalize(() => {
            this.running = false;
            this.cdr.markForCheck();
        })).subscribe(res => {
            if (res.success) {
                this.simulation = res.data;
                this.progress = stepTurns(res.data);
            }
        });
    }

}

// The turn of every node the run reached, as the canvas takes an instance's progress
export function stepTurns(simulation: FlowSimulation): Record<string, FlowTurn> {
    const turns: Record<string, FlowTurn> = {};
    for (const step of simulation.steps) {
        turns[step.id] = step.turn;
    }
    return turns;
}

// The title of the first required field of a form left empty, if any
export function missingRequired(eruptBuild: EruptBuildModel): string | null {
    for (const field of eruptBuild.eruptModel.eruptFieldModels) {
        const edit = field.eruptFieldJson.edit;
        if (!edit || !edit.show || !edit.title || !edit.notNull || edit.readOnly?.add || edit.type === EditType.DIVIDE) {
            continue;
        }
        const value = edit.type === EditType.ATTACHMENT ? edit.$viewValue
            : edit.type === EditType.MULTI_FORM ? edit.$tempValue : edit.$value;
        if (value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) {
            return edit.title;
        }
    }
    return null;
}
