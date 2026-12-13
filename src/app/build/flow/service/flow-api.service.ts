import {Injectable} from "@angular/core";
import {Observable} from "rxjs";
import {RestPath} from "../../erupt/model/erupt.enum";
import {_HttpClient} from "@delon/theme";
import {FlowConfig, FlowGroup, FlowModel} from "@flow/model/flow.model";
import {R} from "@shared/model/api.model";
import {EruptBuildModel} from "../../erupt/model/erupt-build.model";
import {FlexNodeModel} from "@flow/model/flex-node.model";
import {NodeRule} from "@flow/model/node.model";
import {EruptUser} from "../../cube/model/dashboard.model";
import {KV} from "../../erupt/model/util.model";
import {FlowSimulation} from "@flow/model/flow-instance.model";

@Injectable()
export class FlowApiService {

    constructor(private _http: _HttpClient) {

    }

    groupList(): Observable<R<FlowGroup[]>> {
        return this._http.get<R<FlowGroup[]>>(RestPath.erupt + "/flow/group/list", null, {
            observe: "body",
        });
    }

    groupAdd(name: string): Observable<R<void>> {
        return this._http.post<R<void>>(RestPath.erupt + "/flow/group/add", null, {
            name
        });
    }

    groupEdit(id: number, name: string): Observable<R<void>> {
        return this._http.post<R<void>>(RestPath.erupt + "/flow/group/edit", null, {
            id, name
        });
    }

    groupDelete(id: number): Observable<R<void>> {
        return this._http.post<R<void>>(RestPath.erupt + "/flow/group/delete", null, {
            id
        });
    }

    groupSort(ids: number[]): Observable<R<void>> {
        return this._http.post<R<void>>(RestPath.erupt + "/flow/group/sort", ids);
    }

    flowSort(ids: number[], group: number): Observable<R<void>> {
        return this._http.post<R<void>>(RestPath.erupt + "/flow/sort/" + group, ids);
    }

    eruptFlows(): Observable<R<FlowModel[]>> {
        return this._http.get<R<FlowModel[]>>(RestPath.erupt + "/flow/flex/erupts");
    }

    eruptFlowBuild(erupt: string): Observable<R<EruptBuildModel>> {
        return this._http.get<R<EruptBuildModel>>(RestPath.erupt + "/flow/flex/erupt-build/" + erupt);
    }

    flexEruptFlowBuild(erupt: string): Observable<R<EruptBuildModel>> {
        return this._http.get<R<EruptBuildModel>>(RestPath.erupt + "/flow/flex/flex-erupt-build/" + erupt);
    }

    flexNodes(): Observable<R<FlexNodeModel[]>> {
        return this._http.get<R<FlexNodeModel[]>>(RestPath.erupt + "/flow/flex/flex-nodes");
    }


    configList(): Observable<R<FlowConfig[]>> {
        return this._http.get<R<FlowConfig[]>>(RestPath.erupt + "/flow/list", null);
    }

    configCreate(config: FlowConfig): Observable<R<void>> {
        return this._http.post<R<void>>(RestPath.erupt + "/flow/create", config);
    }

    configUpdate(config: FlowConfig): Observable<R<void>> {
        return this._http.post<R<void>>(RestPath.erupt + "/flow/update", config);
    }

    configCopy(id: number): Observable<R<void>> {
        return this._http.post<R<void>>(RestPath.erupt + "/flow/copy", null, {
            id
        });
    }

    configDelete(id: number): Observable<R<void>> {
        return this._http.post<R<void>>(RestPath.erupt + "/flow/delete", null, {
            id
        });
    }

    configSwitchEnable(id: number): Observable<R<void>> {
        return this._http.post<R<void>>(RestPath.erupt + "/flow/switch-enable", null, {
            id
        });
    }

    configGet(id: number): Observable<R<FlowConfig>> {
        return this._http.get<R<FlowConfig>>(RestPath.erupt + "/flow/get/" + id);
    }

    ruleCheck(rule: NodeRule[]): Observable<R<NodeRule[]>> {
        return this._http.post<R<NodeRule[]>>(RestPath.erupt + "/flow/rule-check", rule);
    }

    // dry-run a rule, saved or not: nothing is written
    simulate(command: { erupt: string, rule: NodeRule[], data: any, initiator?: number }): Observable<R<FlowSimulation>> {
        return this._http.post<R<FlowSimulation>>(RestPath.erupt + "/flow/simulate", command);
    }

    selfSelectNodes(flowId: number) {
        return this._http.get<R<KV<string, string>[]>>(RestPath.erupt + "/flow/self-select-nodes", {
            flowId
        });
    }

    selfSelectNodeUsers(flowId: number, nodeId: string) {
        return this._http.get<R<EruptUser[]>>(RestPath.erupt + "/flow/self-select-node/users", {
            flowId,
            nodeId
        });
    }

}
