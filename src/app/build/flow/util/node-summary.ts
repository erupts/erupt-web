import {NodeRule} from "@flow/model/node.model";
import {ApprovalStrategy, ApprovalTimeoutAction, ApproveNode, ReviewMode, ReviewModeValue} from "@flow/model/flow-approval.model";
import {UpmsData, UpmsScope} from "../../erupt/model/upms.model";
import {EruptModel} from "../../erupt/model/erupt.model";
import {EruptSearchModel, OperatorType} from "../../erupt/model/erupt-search.model";
import {KV} from "../../erupt/model/util.model";

/**
 * What a node card says about its node, in words: who it goes to, how it is decided, what a branch
 * requires. Kept free of Angular so the canvas only prints what these return.
 */
export type Translate = (key: string) => string;

// the field name the condition editor gives a condition on who submits
const SUBMITTER = "SUBMITTER";

// comparisons read faster as signs than as words
const SIGNS: Record<string, string> = {EQ: "=", NEQ: "≠", GT: ">", LT: "<", EGT: "≥", ELT: "≤"};

function nameOf(list: KV<number, string>[], key: any): string {
    return list?.find(it => it.key == key)?.value;
}

function levelLabel(t: Translate, base: string, level: any): string {
    return !level ? t(base) : t(base) + t("flow.review_user.level_prefix") + level + t("flow.review_user.level_suffix");
}

function scopeNames(upms: UpmsData, scope: UpmsScope, values: any[]): string {
    const list = scope === UpmsScope.ORG ? upms.orgs : scope === UpmsScope.ROLE ? upms.roles
        : scope === UpmsScope.POST ? upms.posts : upms.users;
    return (values || []).map(value => nameOf(list, value) ?? value).join(" / ");
}

function nodeName(rule: NodeRule[], id: string): string {
    for (const node of rule || []) {
        if (node.id === id) return node.name;
        const found = nodeName(node.branches, id);
        if (found) return found;
    }
    return null;
}

/** One label per reviewer mode of a node: the person, role or post by name wherever it has one. */
export function reviewerLabels(modes: ReviewModeValue[], upms: UpmsData, t: Translate, rule?: NodeRule[]): string[] {
    return (modes || []).filter(mode => mode?.mode).map(mode => {
        const value = mode.modeValue;
        switch (mode.mode) {
            case ReviewMode.SPECIFIED_USER:
                return nameOf(upms.users, value) || t(mode.mode);
            case ReviewMode.ROLE:
                return t(mode.mode) + ": " + (nameOf(upms.roles, value) ?? "");
            case ReviewMode.POST:
                return t(mode.mode) + ": " + (nameOf(upms.posts, value) ?? "");
            case ReviewMode.ORG_HEAD:
                return levelLabel(t, "flow.review_user.org_head_label", value);
            case ReviewMode.DIVISION_LEADER:
                return levelLabel(t, "flow.review_user.division_leader_label", value);
            case ReviewMode.SELF_SELECT: {
                const scopes = (Array.isArray(value) ? value : [])
                    .map(scope => scopeNames(upms, scope.scope, [scope.scopeValue])).filter(Boolean).join(" / ");
                return scopes ? t(mode.mode) + ": " + scopes : t(mode.mode);
            }
            case ReviewMode.NODE_ASSIGNED: {
                const node = nodeName(rule, value);
                return node ? t(mode.mode) + ": " + node : t(mode.mode);
            }
            default:
                return t(mode.mode);
        }
    });
}

/** How an approval is decided, as short facts: joint or any, and what a timeout does. */
export function approvalFacts(node: ApproveNode, t: Translate): string[] {
    const facts: string[] = [];
    if (!node) return facts;
    // the labels carry an explanation in brackets the card has no room for
    const brief = (key: string) => t(key).split(/[（(]/)[0].trim();
    facts.push(brief(node.approvalStrategy === ApprovalStrategy.ALL_APPROVE ? "flow.approval.all_sign" : "flow.approval.or_sign"));
    if (node.approvalTimeoutEnabled && node.approvalTimeoutHours) {
        facts.push(node.approvalTimeoutHours + "h → " + t(node.approvalTimeoutAction === ApprovalTimeoutAction.AUTO_REJECT
            ? "flow.approval.auto_reject" : "flow.approval.auto_approve"));
    }
    return facts;
}

/**
 * A branch's conditions as text: one entry per group, the conditions of a group already joined by "and".
 * The groups are alternatives of each other.
 */
export function conditionGroups(conditions: EruptSearchModel[][], eruptModel: EruptModel, upms: UpmsData, t: Translate): string[] {
    return (conditions || []).filter(group => group?.length)
        .map(group => group.map(condition => conditionText(condition, eruptModel, upms, t)).join(" " + t("smart_search.and") + " "));
}

function conditionText(condition: EruptSearchModel, eruptModel: EruptModel, upms: UpmsData, t: Translate): string {
    const operator = <string>condition.operator;
    if (condition.operatorType === OperatorType.UPMS) {
        return [t("smart_search.submitter"), SIGNS[operator] ?? t(operator),
            t(condition.upmsScope) + ": " + scopeNames(upms, condition.upmsScope, condition.value)].join(" ");
    }
    const field = eruptModel?.eruptFieldModelMap?.get(condition.field);
    const edit = field?.eruptFieldJson?.edit;
    const title = condition.field === SUBMITTER ? t("smart_search.submitter") : edit?.title || condition.field;
    const value = condition.value;
    if (operator === "NULL" || operator === "NOT_NULL" || operator === "TODAY") {
        return title + " " + t(operator);
    }
    if (operator === "FEW_DAYS" || operator === "FUTURE_DAYS") {
        // the label reads "Next N days": the number takes the place of the N standing alone
        return title + " " + t(operator).replace(/\bN\b/, String(value ?? ""));
    }
    let text: string;
    if (operator === "RANGE" && Array.isArray(value)) {
        text = value.join(" ~ ");
    } else if (condition.operatorType === OperatorType.BOOLEAN) {
        text = (value ? edit?.boolType?.trueText : edit?.boolType?.falseText) ?? String(value);
    } else if (condition.operatorType === OperatorType.CHOICE) {
        const options: any[] = Array.isArray(field?.componentValue) ? field.componentValue : [];
        text = (Array.isArray(value) ? value : [value])
            .map(v => options.find(option => option?.value == v)?.label ?? v).join(" / ");
    } else if (condition.operatorType === OperatorType.REFERENCE) {
        text = value?.name ?? value?.label ?? value?.id ?? "";
    } else {
        text = Array.isArray(value) ? value.join(" / ") : String(value ?? "");
    }
    return [title, SIGNS[operator] ?? t(operator), text].join(" ");
}

/** A custom node's settings as a line: the values it was configured with, the first few of them. */
export function propFacts(prop: any, limit = 3): string[] {
    if (!prop || typeof prop !== "object") return [];
    return Object.values(prop).filter(value => ["string", "number", "boolean"].includes(typeof value) && value !== "")
        .slice(0, limit).map(value => String(value).length > 24 ? String(value).slice(0, 24) + "…" : String(value));
}
