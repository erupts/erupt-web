import {approvalFacts, conditionGroups, propFacts, reviewerLabels} from "@flow/util/node-summary";
import {ApprovalStrategy, ApprovalTimeoutAction, ApproveNode, ReviewMode} from "@flow/model/flow-approval.model";
import {NodeType} from "@flow/model/node.model";
import {UpmsData, UpmsScope} from "../../erupt/model/upms.model";
import {OperatorType} from "../../erupt/model/erupt-search.model";

// every key translates to itself, so the assertions read as the keys the card would look up
const t = (key: string) => key;

const upms: UpmsData = {
    users: [{key: 1, value: "Ada"}],
    roles: [{key: 2, value: "Finance"}],
    posts: [{key: 3, value: "Analyst"}],
    orgs: [{key: 4, value: "Engineering"}]
};

describe("node-summary", () => {

    it("names a reviewer by the person, role or post behind its id", () => {
        expect(reviewerLabels([
            {mode: ReviewMode.SPECIFIED_USER, modeValue: 1},
            {mode: ReviewMode.ROLE, modeValue: 2},
            {mode: ReviewMode.POST, modeValue: 3},
            {mode: ReviewMode.SUBMITTER_HIMSELF, modeValue: null}
        ], upms, t)).toEqual(["Ada", "ROLE: Finance", "POST: Analyst", "SUBMITTER_HIMSELF"]);
    });

    it("says how far up the organization a head is, and whom a self-select may pick from", () => {
        expect(reviewerLabels([
            {mode: ReviewMode.ORG_HEAD, modeValue: 0},
            {mode: ReviewMode.ORG_HEAD, modeValue: 2},
            {mode: ReviewMode.SELF_SELECT, modeValue: [{scope: UpmsScope.ORG, scopeValue: 4}]}
        ], upms, t)).toEqual([
            "flow.review_user.org_head_label",
            "flow.review_user.org_head_labelflow.review_user.level_prefix2flow.review_user.level_suffix",
            "SELF_SELECT: Engineering"
        ]);
    });

    it("names the node that assigns the reviewer, wherever it sits in the rule", () => {
        const rule = [{
            id: "gw", name: "Gateway", type: NodeType.GATEWAY_EXCLUSION,
            branches: [{id: "b", name: "Branch", type: NodeType.GATEWAY_BRANCH, branches: [{id: "a1", name: "Manager", type: NodeType.APPROVAL}]}]
        }];
        expect(reviewerLabels([{mode: ReviewMode.NODE_ASSIGNED, modeValue: "a1"}], upms, t, rule)).toEqual(["NODE_ASSIGNED: Manager"]);
    });

    it("gives an approval its strategy without the explanation in brackets, and its timeout", () => {
        const node = new ApproveNode();
        node.approvalStrategy = ApprovalStrategy.ALL_APPROVE;
        node.approvalTimeoutEnabled = true;
        node.approvalTimeoutHours = 48;
        node.approvalTimeoutAction = ApprovalTimeoutAction.AUTO_REJECT;
        const labels = (key: string) => key === "flow.approval.all_sign" ? "All Approve (all must agree)" : key;
        expect(approvalFacts(node, labels)).toEqual(["All Approve", "48h → flow.approval.auto_reject"]);
    });

    it("writes a branch's conditions with signs, option labels and the field's title", () => {
        const model: any = {
            eruptFieldModelMap: new Map<string, any>([
                ["amount", {eruptFieldJson: {edit: {title: "Amount"}}}],
                ["type", {eruptFieldJson: {edit: {title: "Type"}}, componentValue: [{value: "travel", label: "Travel"}]}],
                ["budgeted", {eruptFieldJson: {edit: {title: "In Budget", boolType: {trueText: "Yes", falseText: "No"}}}}]
            ])
        };
        expect(conditionGroups([
            [
                {field: "amount", operatorType: OperatorType.NUMBER, operator: <any>"EGT", value: 5000, upmsScope: null},
                {field: "type", operatorType: OperatorType.CHOICE, operator: <any>"EQ", value: ["travel", "other"], upmsScope: null}
            ],
            [{field: "budgeted", operatorType: OperatorType.BOOLEAN, operator: <any>"EQ", value: false, upmsScope: null}]
        ], model, upms, t)).toEqual(["Amount ≥ 5000 smart_search.and Type = Travel / other", "In Budget = No"]);
    });

    it("reads a condition on who submits, and one that takes its number inside the label", () => {
        const model: any = {eruptFieldModelMap: new Map<string, any>([["neededBy", {eruptFieldJson: {edit: {title: "Needed By"}}}]])};
        expect(conditionGroups([[
            {field: "SUBMITTER", operatorType: OperatorType.UPMS, operator: <any>"EQ", value: [4], upmsScope: UpmsScope.ORG},
            {field: "neededBy", operatorType: OperatorType.DATE, operator: <any>"FUTURE_DAYS", value: 14, upmsScope: null}
        ]], model, upms, key => key === "FUTURE_DAYS" ? "Next N days" : key))
            .toEqual(["smart_search.submitter = ORG: Engineering smart_search.and Needed By Next 14 days"]);
    });

    it("has nothing to say about a branch without conditions", () => {
        expect(conditionGroups([], null, upms, t)).toEqual([]);
        expect(conditionGroups(null, null, upms, t)).toEqual([]);
    });

    it("lists a custom node's plain settings, a few of them and not the nested ones", () => {
        expect(propFacts({waitType: "AFTER_DAYS", interval: 7, nested: {a: 1}, empty: "", a: 1, b: 2})).toEqual(["AFTER_DAYS", "7", "1"]);
        expect(propFacts(null)).toEqual([]);
    });

});
