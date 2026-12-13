import {Component, EventEmitter, Input, OnInit, Output} from '@angular/core';
import {ANode} from "@flow/node/abstract-node";
import {NodeRule, NodeType} from "@flow/model/node.model";
import {FlexNodeModel} from "@flow/model/flex-node.model";
import {EruptBuildModel} from "../../../erupt/model/erupt-build.model";
import {geneNodeId, insertFlexNodeFun} from "@flow/util/flow.util";
import {FlowTurn} from "@flow/model/flow-instance.model";
import {FlowApiService} from "@flow/service/flow-api.service";
import {FlowConfig} from "@flow/model/flow.model";
import {ReviewMode, SamePersonApprovalStrategy, SubNode, SubTurnRule} from "@flow/model/flow-approval.model";
import {I18NService} from "@core";
import {reviewerLabels} from "@flow/util/node-summary";
import {UpmsDataService} from "@flow/service/upms-data.service";
import {UpmsData} from "../../../erupt/model/upms.model";

@Component({
    standalone: false,
    selector: 'app-sub-node',
    templateUrl: './sub-node.component.html',
    styleUrls: ['./sub-node.component.less']
})
export class SubNodeComponent extends ANode implements OnInit {

    @Input() flowRule: NodeRule[];

    @Input() readonly = false;
    @Input() eruptBuild: EruptBuildModel;
    @Input() modelValue: NodeRule;
    @Input() branch: any[] = [];
    @Input() index = 0;
    @Input() progress: Record<string, FlowTurn>;

    @Output() modelValueChange = new EventEmitter<any>();
    @Output() select = new EventEmitter<any>();
    @Output() delete = new EventEmitter<any>();
    @Output() insertNode = new EventEmitter<any>();

    subNode: SubNode;

    flowConfigs: FlowConfig[] = [];

    subEruptBuild: EruptBuildModel;

    constructor(private flowApi?: FlowApiService,
                private i18n?: I18NService,
                private upmsDataService?: UpmsDataService) {
        super();
    }

    // who launches the sub-flow
    get reviewers(): string[] {
        return reviewerLabels(this.subNode?.lunchMode ? [this.subNode.lunchMode] : [], this.upmsDataService?.upmsData ?? new UpmsData(),
            key => this.i18n.fanyi(key), this.flowRule);
    }

    getSubFlowName() {
        if (this.subNode?.subFlowId) {
            return this.flowConfigs.find(config => config.id === this.subNode.subFlowId)?.name;
        }
        return null;
    }

    ngOnInit(): void {
        this.flowApi.configList().subscribe(res => {
            this.flowConfigs = res.data;
            if (this.modelValue.prop) {
                this.subNode = this.modelValue.prop;
                if (this.subNode.subFlowId) {
                    this.changeSubFlow(this.subNode.subFlowId, false);
                }
                if (!this.subNode.lunchMode) {
                    this.subNode.lunchMode = {
                        mode: ReviewMode.SUBMITTER_HIMSELF,
                        modeValue: null
                    }
                }
            } else {
                this.subNode = new SubNode();
            }
        })
    }

    override icon(): string {
        return "partition";
    }

    color(): string {
        return "#5bc2f9";
    }

    create(): NodeRule {
        return {
            id: geneNodeId(),
            type: this.type(),
            name: this.name(),
        }
    }

    name(): string {
        return I18NService.instance?.fanyi('flow.node.sub_label');
    }

    onDelete(): void {
        this.delete.emit({
            branch: this.branch,
            index: this.index
        });
    }

    onInsertFlexNode(flex: FlexNodeModel): void {
        insertFlexNodeFun(this.branch, this.index, flex);
    }

    onInsertNode(type: NodeType): void {
        this.insertNode.emit({
            branch: this.branch,
            index: this.index,
            type: type,
            prop: new SubNode()
        });
    }

    onSaveProp(): void {
        this.modelValue.prop = this.subNode;
    }

    onSelect(): void {
        this.select.emit(this.modelValue);
    }

    type(): NodeType {
        return NodeType.SUB;
    }

    changeSubFlow(val: number, clearMapping: boolean = true) {
        let flowConfig = this.flowConfigs.find(config => config.id === val);
        if (clearMapping) {
            this.subNode.mappings = [{source: null, target: null}];
            this.subNode.mappingsReverse = [];
        }
        this.flowApi.eruptFlowBuild(flowConfig.erupt).subscribe(res => {
            this.subEruptBuild = res.data;
        })
    }

    addMapping() {
        this.subNode.mappings.push({source: null, target: null});
    }

    addMappingForParent() {
        this.subNode.mappingsReverse.push({source: null, target: null});
    }

    changeReview() {
        if (this.subNode.lunchMode.mode == ReviewMode.SELF_SELECT) {
            this.subNode.lunchMode.modeValue = [];
        } else {
            this.subNode.lunchMode.modeValue = null;
        }
    }

    protected readonly SamePersonApprovalStrategy = SamePersonApprovalStrategy;
    protected readonly SubTurnRule = SubTurnRule;
    protected readonly ApprovalMode = ReviewMode;
}
