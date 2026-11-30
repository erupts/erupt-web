import {FlowAction, FlowConfig} from "@flow/model/flow.model";
import {NodeRule} from "@flow/model/node.model";

export enum ApprovalView {
    TODO = 'TODO',
    DONE = 'DONE',
    CC = 'CC',
    CREATED = 'CREATED',
    ADMIN = 'ADMIN'
}

export enum FlowTurn {
    NEXT = "NEXT",
    WAIT = "WAIT",
    WAIT_API_TRIGGER = "WAIT_API_TRIGGER",
    ERROR = "ERROR",
    REENTRY = "REENTRY",
    END = "END"
}

// What a dry run of a rule reports (POST /flow/simulate): the nodes it would reach, in order
export interface FlowSimulation {
    // FINISH: reaches the end; TERMINATED: a node fails; PENDING: stops at a gateway no branch of which matches
    status: "FINISH" | "TERMINATED" | "PENDING";
    steps: FlowSimulationStep[];
}

export interface FlowSimulationStep {
    id: string;
    name: string;
    type: string;
    turn: FlowTurn;
    // who the node goes to
    users: { id: number, name: string }[];
    message?: string;
}

export interface FlowInstance {
    id: number;
    no: string;
    data: any;
    eruptFlowConfig: FlowConfig;
    erupt: string;
    eruptModelId: string;
    status: InstanceStatus;
    /** the table operation the instance carries, applied once approved */
    action?: FlowAction;
    /** why the table refused the approved change; the instance is then TERMINATED */
    commitError?: string;
    rule: NodeRule[];
    initiatorUser: User;
    finishTime: string;
    createTime: string;
    parent: FlowInstance;
    // only /flow/instance/list
    taskId?: number
    taskNodeInfo?: NodeRule
    taskType?: TaskType
    /** when the task reached me; older servers do not send it */
    taskCreateTime?: string
    source?: InstanceSource
}

export enum InstanceSource {
    MANUAL = "MANUAL",
    SUB_NODE = "SUB_NODE",
    API = "API"
}

/** Task status, mirrors xyz.erupt.flow.constant.TaskStatus. */
export enum TaskStatus {
    PENDING = "PENDING",
    AGREED = "AGREED",
    REJECTED = "REJECTED",
    SKIPPED = "SKIPPED"
}

/** Instance status, mirrors xyz.erupt.flow.constant.InstanceStatus. */
export enum InstanceStatus {
    PENDING = "PENDING",
    FINISH = "FINISH",
    REJECTED = "REJECTED",
    WITHDRAWN = "WITHDRAWN",
    DELETED = "DELETED",
    TERMINATED = "TERMINATED"
}

export interface FlowInstanceComment {
    createUser: User;
    createTime: string;
    comment: string;
}

export interface FlowInstanceDataHistory {
    id: number;
    createUser: User;
    createTime: string;
    beforeData: string;
    afterData: string;
}

export interface FlowInstanceTask {
    nodeRowspan?: number;
    id: number;
    nodeId: string;
    nodeName: string;
    assigneeUser: User;
    createTime: string;
    completedAt: string;
    taskType: TaskType;
    taskStatus: TaskStatus;
    comment: string;
    flowInstance: FlowInstance;
    signature: string;
    parentTask: FlowInstanceTask
}

export enum TaskType {
    /** Start */
    START = 'START',

    /** CC (carbon copy) */
    CC = 'CC',

    /** Assignee handling */
    ASSIGNEE = 'ASSIGNEE',

    /** Or-sign approval */
    USER_APPROVAL = 'USER_APPROVAL',

    /** Joint approval (parallel) */
    USER_APPROVAL_PARALLEL = 'USER_APPROVAL_PARALLEL',

    /** Transfer */
    TRANSFER = 'TRANSFER',

    /** Withdraw */
    WITHDRAWN = 'WITHDRAWN',

    /** Add-sign: pre-sign */
    PRE_SIGN = 'PRE_SIGN',

    /** Add-sign: post-sign */
    POST_SIGN = 'POST_SIGN',

    /** Rollback */
    ROLLBACK = 'ROLLBACK',

    /** Timeout auto-pass */
    TIMEOUT_AUTO_PASS = 'TIMEOUT_AUTO_PASS',

    /** Timeout auto-reject */
    TIMEOUT_AUTO_REJECT = 'TIMEOUT_AUTO_REJECT',
}

export interface User {
    id: number;
    avatar: string;
    name: string;
}


