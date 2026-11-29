import {NodeRule, NodeType} from "@flow/model/node.model";
import {ReviewMode} from "@flow/model/flow-approval.model";
import {FlexNodeModel} from "@flow/model/flex-node.model";
import {FlowInstance, FlowInstanceTask, InstanceStatus, TaskStatus} from "@flow/model/flow-instance.model";
import {FlowAction} from "@flow/model/flow.model";

export function geneNodeId(): string {
    return Math.random().toString(36).slice(2, 10).toUpperCase();
}


export function reloadNodeId(node: any): void {
    if (node && typeof node === 'object') {
        if (node.id) {
            node.id = geneNodeId();
        }
        // Recursively process child nodes
        if (node.branch && Array.isArray(node.branch)) {
            node.branch.forEach((child: any) => reloadNodeId(child));
        }
        if (node.props && node.props.branch && Array.isArray(node.props.branch)) {
            node.props.branch.forEach((child: any) => reloadNodeId(child));
        }
    }
}

export function insertFlexNodeFun(branch: any[], i: number, flex: FlexNodeModel) {
    branch.splice(i + 1, 0, {
        id: geneNodeId(),
        type: NodeType.FlEX,
        flex: flex.code,
        name: flex.name,
        color: flex.color
    });
}

export function getAvatarColor(avatar: string): string {
    const colors = [
        '#667eea', '#764ba2', '#f093fb', '#f5576c',
        '#4facfe', '#00f2fe', '#43e97b', '#38f9d7',
        '#fa709a', '#fee140', '#a8edea', '#fed6e3',
        '#ffecd2', '#fcb69f', '#ff9a9e', '#fecfef'
    ];
    const index = avatar.charCodeAt(0) % colors.length;
    return colors[index];
}

/**
 * nz-tag color for an approval status — shared by the instance list, the detail hero and
 * the task records table. InstanceStatus and TaskStatus overlap on PENDING / REJECTED, so
 * one switch covers both; anything left over keeps the default gray tag.
 */
export function getStatusColor(status: InstanceStatus | TaskStatus): string {
    switch (status) {
        case InstanceStatus.PENDING: // also TaskStatus.PENDING
            return 'processing';
        case InstanceStatus.FINISH:
        case TaskStatus.AGREED:
            return 'success';
        case InstanceStatus.REJECTED: // also TaskStatus.REJECTED
        case InstanceStatus.TERMINATED:
            return 'error';
        case InstanceStatus.WITHDRAWN:
            return 'warning';
        default:
            return null;
    }
}

/**
 * Whether an instance changes an existing record. Its title then leads with the operation ("Delete · flow name"),
 * translated where it is shown; an add is the ordinary request and keeps the flow's name alone.
 */
export function isChange(action: FlowAction | string): boolean {
    return action === FlowAction.EDIT || action === FlowAction.DELETE;
}

/**
 * A time written short for a row of a list: the hour today, the day this year, the whole date before that.
 * The full time is what the row's tooltip is for.
 */
export function briefTime(value: string | number | Date, now: Date = new Date()): string {
    if (!value) return '';
    const date = new Date(value);
    if (isNaN(date.getTime())) return String(value);
    const pad = (part: number) => String(part).padStart(2, '0');
    const day = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    if (date.getFullYear() !== now.getFullYear()) return `${date.getFullYear()}-${day}`;
    return date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
        ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : day;
}

/**
 * What an instance is about, for its card in a list: the fields the flow names as its subtitle, each with its
 * value. Empty values and nested objects are left out; a flow without subtitle fields has no facts.
 */
export function instanceFacts(instance: Pick<FlowInstance, 'data' | 'eruptFlowConfig'>): { field: string; value: any }[] {
    const fields = instance?.eruptFlowConfig?.setting?.subTitleFields;
    if (!fields?.length || !instance.data) return [];
    let data: Record<string, any>;
    try {
        data = typeof instance.data === 'string' ? JSON.parse(instance.data) : instance.data;
    } catch {
        return [];
    }
    return fields.map(field => ({field, value: data?.[field]}))
        .filter(fact => fact.value !== '' && ['string', 'number', 'boolean'].includes(typeof fact.value));
}

/** One step of an approval timeline: the consecutive tasks of one node */
export interface TaskGroup {
    nodeName: string;
    status: TaskStatus;
    tasks: FlowInstanceTask[];
}

/**
 * Groups tasks into the steps of a timeline, in the order they came. Tasks of the same node next to each other
 * are one step; a task without a node is a step of its own. A step is pending while any of its tasks is, rejected
 * once one was, and agreed once one was (an or-sign leaves the others skipped).
 */
export function groupTasks(tasks: FlowInstanceTask[]): TaskGroup[] {
    const groups: (TaskGroup & { nodeId: string })[] = [];
    for (const task of tasks || []) {
        const last = groups[groups.length - 1];
        if (last && task.nodeId && last.nodeId === task.nodeId) {
            last.tasks.push(task);
        } else {
            groups.push({nodeId: task.nodeId, nodeName: task.nodeName || task.nodeId, status: null, tasks: [task]});
        }
    }
    const order = [TaskStatus.PENDING, TaskStatus.REJECTED, TaskStatus.AGREED, TaskStatus.SKIPPED];
    for (const group of groups) {
        group.status = order.find(status => group.tasks.some(task => task.taskStatus === status)) ?? null;
    }
    return groups;
}

/** How long something has waited, in the largest unit that is at least one, and how pressing that is */
export interface Waited {
    value: number;
    unit: 'day' | 'hour' | 'minute';
    /** nz-tag's name of the tone: none within a day, a warning from a day on, an error from three */
    tone: 'warning' | 'error' | null;
}

export function waited(since: string | number | Date, now: Date = new Date()): Waited | null {
    const from = new Date(since).getTime();
    if (!since || isNaN(from)) return null;
    const minutes = Math.max(0, Math.floor((now.getTime() - from) / 60000));
    const days = Math.floor(minutes / 1440);
    if (days >= 1) return {value: days, unit: 'day', tone: days >= 3 ? 'error' : 'warning'};
    return minutes >= 60 ? {value: Math.floor(minutes / 60), unit: 'hour', tone: null} : {value: minutes, unit: 'minute', tone: null};
}

/**
 * The nodes whose people are chosen by whoever handles the given node (ReviewMode.NODE_ASSIGNED, or a sub-flow
 * launched that way), anywhere in the flow: approving the node means naming them.
 */
export function assignedNodes(rules: NodeRule[], nodeId: string): NodeRule[] {
    const found: NodeRule[] = [];
    for (const rule of rules || []) {
        const modes: { mode: ReviewMode; modeValue: string }[] = rule.type === NodeType.SUB
            ? [rule.prop?.lunchMode]
            : [NodeType.APPROVAL, NodeType.ASSIGNEE, NodeType.CC].includes(rule.type) ? rule.prop?.reviewUserModes || [] : [];
        if (modes.some(it => it?.mode === ReviewMode.NODE_ASSIGNED && it.modeValue === nodeId)) {
            found.push(rule);
        }
        found.push(...assignedNodes(rule.branches, nodeId));
    }
    return found;
}

/**
 * Whether a to-do can be decided together with others, without opening it: an approval that asks for no
 * signature and names nobody for a later node. Anything else needs its own dialog.
 */
export function batchable(instance: Pick<FlowInstance, 'taskId' | 'taskNodeInfo' | 'rule'>): boolean {
    const node = instance?.taskNodeInfo;
    return !!instance?.taskId && node?.type === NodeType.APPROVAL && !node.prop?.requireSignature
        && assignedNodes(instance.rule, node.id).length === 0;
}

/**
 * The opinions a person wrote lately, offered again under the next one. Newest first, no repeats, a handful
 * at most; kept in the storage it is given.
 */
export class ReasonMemory {

    constructor(private storage: Pick<Storage, 'getItem' | 'setItem'>, private key = 'flow-approval-reasons', private size = 6) {
    }

    list(): string[] {
        try {
            const kept = JSON.parse(this.storage.getItem(this.key) || '[]');
            return Array.isArray(kept) ? kept.filter(it => typeof it === 'string') : [];
        } catch {
            return [];
        }
    }

    remember(reason: string): void {
        const text = reason?.trim();
        if (!text || text.length > 60) return;
        this.storage.setItem(this.key, JSON.stringify([text, ...this.list().filter(it => it !== text)].slice(0, this.size)));
    }
}
