import {
    assignedNodes,
    batchable,
    briefTime,
    getStatusColor,
    groupTasks,
    insertFlexNodeFun,
    instanceFacts,
    isChange,
    ReasonMemory,
    reloadNodeId,
    waited
} from "@flow/util/flow.util";
import {FlowAction} from "@flow/model/flow.model";
import {NodeType} from "@flow/model/node.model";
import {ReviewMode} from "@flow/model/flow-approval.model";
import {InstanceStatus, TaskStatus} from "@flow/model/flow-instance.model";

describe("flow.util", () => {

    describe("reloadNodeId", () => {
        it("regenerates ids through branches and gateway props", () => {
            const tree = {
                id: "ROOT",
                branch: [
                    {id: "A"},
                    {id: "B", props: {branch: [{id: "C"}, {id: "D", branch: [{id: "E"}]}]}}
                ]
            };
            reloadNodeId(tree);
            const ids = [tree.id, tree.branch[0].id, tree.branch[1].id,
                tree.branch[1].props.branch[0].id, tree.branch[1].props.branch[1].id,
                tree.branch[1].props.branch[1].branch[0].id];
            expect(ids).not.toContain("ROOT");
            expect(ids.some(id => ["A", "B", "C", "D", "E"].includes(id))).toBe(false);
            // a copied flow must not share ids, so every one is distinct
            expect(new Set(ids).size).toBe(ids.length);
        });

        it("leaves nodes without an id alone and tolerates non-objects", () => {
            const node: any = {name: "no id"};
            reloadNodeId(node);
            expect(node.id).toBeUndefined();
            expect(() => reloadNodeId(null)).not.toThrow();
            expect(() => reloadNodeId("x")).not.toThrow();
        });
    });

    it("insertFlexNodeFun inserts a flex node right after the given index", () => {
        const branch: any[] = [{id: "1"}, {id: "2"}];
        insertFlexNodeFun(branch, 0, {code: "notify", name: "Notify", color: "#123456"} as any);
        expect(branch).toHaveLength(3);
        expect(branch[1]).toMatchObject({type: NodeType.FlEX, flex: "notify", name: "Notify", color: "#123456"});
        expect(branch[1].id).toBeTruthy();
        expect(branch[2].id).toBe("2");
    });

    describe("getStatusColor", () => {
        it.each([
            [InstanceStatus.PENDING, "processing"],
            [TaskStatus.PENDING, "processing"],
            [InstanceStatus.FINISH, "success"],
            [TaskStatus.AGREED, "success"],
            [InstanceStatus.REJECTED, "error"],
            [TaskStatus.REJECTED, "error"],
            [InstanceStatus.TERMINATED, "error"],
            [InstanceStatus.WITHDRAWN, "warning"]
        ])("%s → %s", (status, color) => {
            expect(getStatusColor(status as any)).toBe(color);
        });

        it("falls back to the default tag for unknown statuses", () => {
            expect(getStatusColor("SOMETHING_ELSE" as any)).toBeNull();
        });
    });

    describe("isChange", () => {
        it("is an edit or a delete of an existing record, not an add or a dashboard request", () => {
            expect(isChange(FlowAction.EDIT)).toBe(true);
            expect(isChange("DELETE")).toBe(true);
            expect(isChange(FlowAction.ADD)).toBe(false);
            expect(isChange(null)).toBe(false);
            expect(isChange(undefined)).toBe(false);
        });
    });

    describe("briefTime", () => {
        const now = new Date(2026, 10, 27, 15, 0);

        it("writes the hour today, the day this year and the date before that", () => {
            expect(briefTime("2026-11-27T09:05:28.074", now)).toBe("09:05");
            expect(briefTime("2026-03-02T23:59:00", now)).toBe("03-02");
            expect(briefTime("2025-11-27T09:05:00", now)).toBe("2025-11-27");
        });

        it("is empty for nothing and leaves what is not a date as it is", () => {
            expect(briefTime(null, now)).toBe("");
            expect(briefTime("soon", now)).toBe("soon");
        });
    });

    describe("instanceFacts", () => {
        const config: any = {setting: {subTitleFields: ["payee", "amount", "dept", "note"]}};

        it("pairs the subtitle fields with their values, from text or an object, without the empty and the nested ones", () => {
            const data = {payee: "Acme", amount: 6400, dept: {id: 1}, note: ""};
            const facts = [{field: "payee", value: "Acme"}, {field: "amount", value: 6400}];
            expect(instanceFacts({data: JSON.stringify(data), eruptFlowConfig: config})).toEqual(facts);
            expect(instanceFacts({data, eruptFlowConfig: config})).toEqual(facts);
        });

        it("is empty without subtitle fields, without data and for data that is not JSON", () => {
            expect(instanceFacts({data: "{}", eruptFlowConfig: <any>{setting: {subTitleFields: []}}})).toEqual([]);
            expect(instanceFacts({data: null, eruptFlowConfig: config})).toEqual([]);
            expect(instanceFacts({data: "{broken", eruptFlowConfig: config})).toEqual([]);
        });
    });

    describe("groupTasks", () => {
        const task = (id: number, nodeId: string, taskStatus: TaskStatus): any => ({id, nodeId, nodeName: nodeId && "N-" + nodeId, taskStatus});

        it("makes one step of neighbouring tasks of a node and keeps the order", () => {
            const groups = groupTasks([
                task(1, "b", TaskStatus.PENDING), task(2, "b", TaskStatus.AGREED),
                task(3, "a", TaskStatus.AGREED), task(4, "b", TaskStatus.AGREED),
            ]);
            expect(groups.map(group => group.tasks.map(it => it.id))).toEqual([[1, 2], [3], [4]]);
            expect(groups.map(group => group.nodeName)).toEqual(["N-b", "N-a", "N-b"]);
        });

        it("leaves a task without a node on its own", () => {
            const groups = groupTasks([task(1, null, TaskStatus.AGREED), task(2, null, TaskStatus.AGREED)]);
            expect(groups.length).toBe(2);
        });

        it("takes a step's status from its tasks: pending first, then rejected, then agreed", () => {
            const status = (...statuses: TaskStatus[]) => groupTasks(statuses.map((it, i) => task(i, "n", it)))[0].status;
            expect(status(TaskStatus.AGREED, TaskStatus.PENDING)).toBe(TaskStatus.PENDING);
            expect(status(TaskStatus.AGREED, TaskStatus.REJECTED)).toBe(TaskStatus.REJECTED);
            expect(status(TaskStatus.SKIPPED, TaskStatus.AGREED)).toBe(TaskStatus.AGREED);
            expect(status(TaskStatus.SKIPPED)).toBe(TaskStatus.SKIPPED);
            expect(groupTasks(null)).toEqual([]);
        });
    });

    describe("waited", () => {
        const now = new Date(2026, 10, 27, 15, 0);
        const ago = (minutes: number) => new Date(now.getTime() - minutes * 60000);

        it("counts in the largest unit and turns pressing from a day on", () => {
            expect(waited(ago(5), now)).toEqual({value: 5, unit: "minute", tone: null});
            expect(waited(ago(135), now)).toEqual({value: 2, unit: "hour", tone: null});
            expect(waited(ago(1440 * 2 + 30), now)).toEqual({value: 2, unit: "day", tone: "warning"});
            expect(waited(ago(1440 * 3), now)).toEqual({value: 3, unit: "day", tone: "error"});
        });

        it("is nothing without a time and never negative", () => {
            expect(waited(null, now)).toBeNull();
            expect(waited("soon", now)).toBeNull();
            expect(waited(ago(-10), now).value).toBe(0);
        });
    });

    describe("assignedNodes and batchable", () => {
        const assigned = (id: string, by: string): any => ({
            id, type: NodeType.APPROVAL, prop: {reviewUserModes: [{mode: ReviewMode.NODE_ASSIGNED, modeValue: by}]}
        });
        const rules: any[] = [
            {id: "a", type: NodeType.APPROVAL, prop: {}},
            {id: "g", type: NodeType.GATEWAY_EXCLUSION, branches: [
                    {id: "b1", type: NodeType.GATEWAY_BRANCH, branches: [assigned("x", "a")]},
                    {id: "b2", type: NodeType.GATEWAY_BRANCH, branches: [assigned("y", "other")]},
                ]},
            {id: "s", type: NodeType.SUB, prop: {lunchMode: {mode: ReviewMode.NODE_ASSIGNED, modeValue: "a"}}},
        ];

        it("finds the nodes a node names people for, through branches and sub-flows", () => {
            expect(assignedNodes(rules, "a").map(it => it.id)).toEqual(["x", "s"]);
            expect(assignedNodes(rules, "nobody")).toEqual([]);
            expect(assignedNodes(null, "a")).toEqual([]);
        });

        it("lets only a plain approval be decided in a batch", () => {
            const todo = (node: any, flow: any[] = []): any => ({taskId: 1, taskNodeInfo: node, rule: flow});
            expect(batchable(todo({id: "n", type: NodeType.APPROVAL, prop: {}}))).toBe(true);
            expect(batchable(todo({id: "n", type: NodeType.APPROVAL, prop: {requireSignature: true}}))).toBe(false);
            expect(batchable(todo({id: "n", type: NodeType.ASSIGNEE, prop: {}}))).toBe(false);
            expect(batchable(todo({id: "a", type: NodeType.APPROVAL, prop: {}}, rules))).toBe(false);
            expect(batchable({taskId: null, taskNodeInfo: <any>{id: "n", type: NodeType.APPROVAL}, rule: []})).toBe(false);
        });
    });

    describe("ReasonMemory", () => {
        const storage = () => {
            const kept: Record<string, string> = {};
            return {getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => { kept[key] = value; }};
        };

        it("keeps the latest opinions first, once each, up to its size", () => {
            const memory = new ReasonMemory(storage(), "k", 3);
            ["a", "b", " a ", "c", "d"].forEach(it => memory.remember(it));
            expect(memory.list()).toEqual(["d", "c", "a"]);
        });

        it("leaves out the blank and the long, and survives a broken store", () => {
            const store = storage();
            const memory = new ReasonMemory(store, "k");
            memory.remember("  ");
            memory.remember("x".repeat(61));
            expect(memory.list()).toEqual([]);
            store.setItem("k", "{broken");
            expect(memory.list()).toEqual([]);
        });
    });
});
