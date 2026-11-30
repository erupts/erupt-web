import {NodeRule, NodeType} from "@flow/model/node.model";
import {FlexNodeModel} from "@flow/model/flex-node.model";

export abstract class ANode {

    abstract type(): NodeType;

    abstract name(): string;

    abstract color(): string;

    // ant icon that stands for the kind of node in the card's header; none by default
    icon(): string {
        return "";
    }

    abstract onSelect(): void;

    abstract create(): NodeRule;

    abstract onInsertFlexNode(flex: FlexNodeModel): void;

    abstract onInsertNode(type: NodeType): void;

    abstract onSaveProp(): void;

    abstract onDelete(): void;

    createBranch(i?: number): NodeRule {
        throw new Error('Method not implemented.');
    }


}
