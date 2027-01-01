import {ScopeStore} from "@shared/service/scope.service";
import {Inject, Injectable} from "@angular/core";
import {_HttpClient} from "@delon/theme";
import {HttpContext, HttpResponse} from "@angular/common/http";
import {Observable, of} from "rxjs";
import {catchError, map} from "rxjs/operators";
import {Announcement, LoginModel, MfaStatus, NoticeChannel, NoticeMessageDetail, NoticeScene, SsoProvider, TenantInfo, Userinfo} from "../model/user.model";
import {DA_SERVICE_TOKEN, ITokenService} from "@delon/auth";
import {WindowModel} from "@shared/model/window.model";
import {MenuVo} from "@shared/model/erupt-menu";
import {I18NService, QUIET} from "@core";
import {downloadFile} from "@shared/util/erupt.util";
import {RestPath, Scene} from "../../build/erupt/model/erupt.enum";
import {VL} from "../../build/erupt/model/erupt-field.model";
import {Checkbox, DrillInput, Page, Row, Tree} from "../../build/erupt/model/erupt.model";
import {EruptApiModel} from "../../build/erupt/model/erupt-api.model";
import {EruptBuildModel} from "../../build/erupt/model/erupt-build.model";
import {EruptAppData, EruptAppModel} from "@shared/model/erupt-app.model";
import {R, SimplePage} from "@shared/model/api.model";
import {MentionUser, RecordComment} from "../../build/erupt/model/record-comment.model";
import {FeedbackEntry, FeedbackInput} from "@shared/component/feedback/feedback.util";
import {RecordRevision} from "../../build/erupt/model/record-revision.model";
import {TableView, TableViewInput} from "../../build/erupt/model/table-view.model";
import {Board, Layout, Widget} from "@shared/model/widget.model";
import {NoticeStatus} from "@shared/model/notice.model";

export interface TableFormat {
    format: string;
    name: string;
}

@Injectable()
export class DataService {

    public static PARAM_ERUPT: string = "_erupt";

    public static PARAM_TOKEN: string = "_token";

    public upload: string = RestPath.file + "/upload/";

    public excelImport: string = RestPath.excel + "/import/";

    private static tokenService: ITokenService

    constructor(private _http: _HttpClient,
                private i18n: I18NService,
                @Inject(DA_SERVICE_TOKEN) private tokenService: ITokenService) {
        DataService.tokenService = this.tokenService;
    }

    // Whether the site settings in force for the current session differ from the ones this page
    // booted with: a tenant's own settings only become known once its user signed in.
    siteSettingsChanged(): Observable<boolean> {
        return this._http.get<EruptAppModel>(RestPath.eruptApp).pipe(
            map(app => JSON.stringify(app?.site ?? null) !== WindowModel.siteDelivered),
            catchError(() => of(false))
        );
    }

    static postExcelFile(url: string, params?: any) { //params are the parameters required for the POST request, url is the request URL
        let form = document.createElement("form");
        form.style.display = "none";
        form.action = url;
        form.method = "post";
        document.body.appendChild(form);
        if (params) {
            for (let key in params) {
                let input = document.createElement("input");
                input.type = "hidden";
                input.name = key;
                input.value = params[key];
                form.appendChild(input);
            }
        }
        form.submit();
        form.remove();
    }

    //get verification code URL
    static getVerifyCodeUrl(mark: any): string {
        return RestPath.erupt + "/code-img?mark=" + mark;
    }

    public static drillToHeader(drillInput: DrillInput): object {
        return {
            drill: drillInput.code,
            drillSourceErupt: drillInput.eruptParent,
            drillValue: drillInput.val
        }
    }

    // An avatar is either an absolute URL (SSO provider) or an uploaded path; only the latter goes through the attachment endpoint,
    // so the session token never travels to a third-party host
    static resolveAvatar(path: string): string {
        if (!path) return null;
        return /^https?:\/\//.test(path) ? path : DataService.previewAttachment(path);
    }

    static previewAttachment(path: string, download: boolean = false): string {
        let token = "_token=" + (DataService.tokenService.get().token || '');
        if (path && (path.startsWith("http://") || path.startsWith("https://"))) {
            if (path.indexOf("?") == -1) {
                return path + "?" + token;
            } else {
                return path + "&" + token;
            }
        } else if (WindowModel.fileDomain) {
            if (WindowModel.fileDomain.indexOf("?") == -1) {
                return WindowModel.fileDomain + path + "?" + token;
            } else {
                return WindowModel.fileDomain + path + "&" + token;
            }
        } else {
            if (download) {
                return RestPath.file + "/download-attachment" + path + "?" + token;
            } else {
                return RestPath.eruptAttachment + path + "?" + token;
            }
        }
    }

    //get schema
    getEruptBuild(eruptName: string, eruptParentName?: string): Observable<EruptBuildModel> {
        return this._http.get<EruptBuildModel>(RestPath.build + "/" + eruptName, null, {
            observe: "body",
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    //custom rows
    // totals of the @View(statistic) columns over everything the query matches
    aggregate(eruptName: string, query: Page, header?: object): Observable<Record<string, any>> {
        return this._http.post(RestPath.data + "/aggregate/" + eruptName, query, null, {
            observe: 'body',
            headers: {
                erupt: eruptName,
                ...header
            }
        });
    }

    extraRow(eruptName: string, condition?: object): Observable<Row[]> {
        return this._http.post(RestPath.data + "/extra-row/" + eruptName, condition, null, {
            observe: 'body',
            headers: {
                erupt: eruptName
            }
        });
    }

    getEruptBuildByField(eruptName: string, field: string, eruptParentName?: string): Observable<EruptBuildModel> {
        return this._http.get<EruptBuildModel>(RestPath.build + "/" + eruptName + "/" + field, null, {
            observe: "body",
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    getEruptTpl(name: string) {
        let params = "_token=" + this.tokenService.get().token + "&_lang=" + this.i18n.currentLang;
        if (name.indexOf("?") == -1) {
            return RestPath.tpl + "/" + name + "?" + params;
        } else {
            return RestPath.tpl + "/" + name + "&" + params;
        }
    }

    getEruptOperationTpl(eruptName: string, operationCode: string, ids: any[]) {
        return RestPath.tpl + "/operation-tpl/" + eruptName + "/" + operationCode +
            "?_token=" + this.tokenService.get().token + "&_lang=" + this.i18n.currentLang + "&_erupt=" + eruptName + "&ids=" + ids
            + DataService.scopeParam();
    }

    getEruptVisTpl(eruptName: string, visCode: string) {
        return RestPath.tpl + "/vis-tpl/" + eruptName + "/" + visCode +
            "?_token=" + this.tokenService.get().token + "&_lang=" + this.i18n.currentLang + "&_erupt=" + eruptName
            + DataService.scopeParam();
    }

    // A tpl page or an EventSource is a plain URL, so it cannot send the erupt-scope header: the same value
    // rides as _scope, encoded once more since the servlet decodes a parameter before the server reads it
    static scopeParam(): string {
        const scope = ScopeStore.header();
        return scope ? "&_scope=" + encodeURIComponent(scope) : "";
    }

    getEruptViewTpl(eruptName: string, field: string, id: any) {
        return RestPath.tpl + "/view-tpl/" + eruptName + "/" + field + "/" + id +
            "?_token=" + this.tokenService.get().token + "&_lang=" + this.i18n.currentLang + "&_erupt=" + eruptName
            + DataService.scopeParam();
    }

    //paginated data object
    queryEruptTableData(eruptName: string, url: string, page: Page, header?: object): Observable<Page> {
        return this._http.post(url, page, null, {
            observe: "body",
            headers: {
                erupt: eruptName,
                ...header
            }
        });
    }


    //tree data structure
    queryEruptTreeData(eruptName: string): Observable<Tree[]> {
        return this._http.get<Tree[]>(RestPath.data + "/tree/" + eruptName, null, {
            observe: "body",
            headers: {
                erupt: eruptName
            }
        });
    }

    //get data by id
    // several records in one call, in the order asked for; one the server no longer has may be left out
    queryEruptDataByIds(eruptName: string, ids: any[]): Observable<any[]> {
        return this._http.post(RestPath.data + "/batch/" + eruptName, ids, null, {
            observe: "body",
            headers: {
                erupt: eruptName
            }
        });
    }

    // edit: the record is opened by an edit form, which shows no more of a field than the user's
    // field permissions let an edit see (a value masked on edit comes back masked)
    queryEruptDataById(eruptName: string, id: any, edit: boolean = false): Observable<any> {
        return this._http.get<any>(RestPath.data + "/" + eruptName + "/" + id, edit ? {scene: Scene.EDIT} : null, {
            observe: "body",
            headers: {
                erupt: eruptName
            }
        });
    }

    //get initialization data
    getInitValue(eruptName: string, eruptParentName?: string, header?: object): Observable<any> {
        return this._http.get<any>(RestPath.data + "/init-value/" + eruptName, null, {
            observe: "body",
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || '',
                ...header
            }
        });
    }

    // swimlane is only sent when the card moved to another lane; its value may be null (lane "unset")
    updateBoardGroup(eruptName: string, visCode: string, pk: any, groupValue: any, swimlane?: { value: any }): Observable<any> {
        return this._http.post(RestPath.dataModify + "/board/" + eruptName + "/update_group", {
            visCode, pk, groupValue,
            swimlaneChanged: !!swimlane,
            swimlaneValue: swimlane?.value ?? null
        }, {}, {
            observe: "body",
            headers: {erupt: eruptName}
        });
    }

    updateGanttDate(eruptName: string, visCode: string, pk: any, startDate: string, endDate: string): Observable<any> {
        return this._http.post(RestPath.dataModify + "/gantt/" + eruptName + "/update_date", {
            visCode: visCode, pk,
            startDate, endDate
        }, {}, {
            observe: "body",
            headers: {
                erupt: eruptName
            }
        });
    }

    // predecessor ids of the given gantt rows, keyed by row id
    ganttLinks(eruptName: string, visCode: string, pks: any[]): Observable<R<Record<string, string[]>>> {
        return this._http.post<R<Record<string, string[]>>>(RestPath.dataModify + "/gantt/" + eruptName + "/links", {
            visCode, pks
        }, {}, {observe: "body", headers: {erupt: eruptName}});
    }

    // add (remove = false) or remove one predecessor of a gantt row
    updateGanttLink(eruptName: string, visCode: string, pk: any, predecessorPk: any, remove: boolean): Observable<any> {
        return this._http.post(RestPath.dataModify + "/gantt/" + eruptName + "/link", {
            visCode, pk, predecessorPk, remove
        }, {}, {observe: "body", headers: {erupt: eruptName}});
    }

    updateCalendarDate(eruptName: string, visCode: string, pk: any, date: string, endDate?: string): Observable<any> {
        return this._http.post(RestPath.dataModify + "/calendar/" + eruptName + "/update_date", {
            visCode, pk, date, endDate
        }, {}, {
            observe: "body",
            headers: {erupt: eruptName}
        });
    }

    findAutoCompleteValue(eruptName: string, field: string, data: any, val: string, eruptParentName?: string): Observable<string[]> {
        return this._http.post(RestPath.comp + "/auto-complete/" + eruptName + "/" + field, data, {
            val: val.trim(),
        }, {
            observe: "body",
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    getCodeEditHints(eruptName: string, fieldName: string, eruptParentName?: string): Observable<string[]> {
        return this._http.get<string[]>(RestPath.comp + "/code-edit-hints/" + eruptName + "/" + fieldName, null, {
            observe: "body",
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    findChoiceItem(eruptName: string, field: string, eruptParentName?: string): Observable<VL[]> {
        return this._http.get<VL[]>(RestPath.component + "/choice-item/" + eruptName + "/" + field, null, {
            observe: "body",
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    findChoiceItemFilter(eruptName: string, field: string, data: object, eruptParentName?: string): Observable<VL[]> {
        return this._http.post(RestPath.component + "/choice-item-filter/" + eruptName + "/" + field, data, {}, {
            observe: "body",
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    findTagsItem(eruptName: string, field: string, formData: { [key: string]: any }, eruptParentName?: string): Observable<string[]> {
        return this._http.post<string[]>(RestPath.component + "/tags-item/" + eruptName + "/" + field, formData, null, {
            observe: "body",
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    findTextareaMention(eruptName: string, field: string, formData: { [key: string]: any }, eruptParentName?: string): Observable<string[]> {
        return this._http.post<string[]>(RestPath.component + "/textarea-mention/" + eruptName + "/" + field, formData, null, {
            observe: "body",
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }


    findTabTree(eruptName: string, tabFieldName: string, eruptParentName?: string): Observable<Tree[]> {
        return this._http.get<Tree[]>(RestPath.data + "/tab/tree/" + eruptName + "/" + tabFieldName, null, {
            observe: "body",
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    findCheckBox(eruptName: string, fieldName: string, eruptParentName?: string): Observable<Checkbox[]> {
        return this._http.get<Checkbox[]>(RestPath.data + "/" + eruptName + "/checkbox/" + fieldName, null, {
            observe: "body",
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    //BUTTON component click, passes all current form values to the backend handler
    execEruptButton(eruptName: string, field: string, formData: object, eruptParentName?: string): Observable<EruptApiModel> {
        return this._http.post(RestPath.comp + "/button/" + eruptName + "/" + field, formData, null, {
            observe: "body",
            headers: {
                erupt: eruptName,
                // a button inside a nested form (a row operation dialog) is authorized by its host menu
                eruptParent: eruptParentName || ''
            }
        });
    }

    //custom button form initial values
    operatorFormValue(eruptName: string, operatorCode: string, ids: any): Observable<any> {
        return this._http.post(RestPath.data + "/" + eruptName + "/operator/" + operatorCode + "/form-value", null, {
            ids: ids
        }, {
            observe: "body",
            headers: {
                erupt: eruptName
            }
        });
    }


    //execute custom operator method
    execOperatorFun(eruptName: string, operatorCode: string, ids: any, param: object): Observable<EruptApiModel> {
        return this._http.post(RestPath.data + "/" + eruptName + "/operator/" + operatorCode, {
            ids: ids,
            param: param
        }, null, {
            observe: "body",
            headers: {
                erupt: eruptName
            }
        });
    }

    queryDependTreeData(eruptName: string) {
        return this._http.get<Tree[]>(RestPath.data + "/depend-tree/" + eruptName, null, {
            observe: "body",
            headers: {
                erupt: eruptName
            }
        });
    }

    //get reference-tree data
    queryReferenceTreeData(eruptName: string, refName: string, dependVal?: any, eruptParent?: string): Observable<Tree[]> {
        let param = {};
        if (dependVal) {
            param["dependValue"] = dependVal;
        }
        let header = {
            erupt: eruptName
        };
        if (eruptParent) {
            header["eruptParent"] = eruptParent;
        }
        return this._http.get<Tree[]>(RestPath.data + "/" + eruptName + "/reference-tree/" + refName, param, {
            observe: "body",
            headers: header
        });
    }

    // eruptParent: the model the form sits in, for the rows of a sub-table (the user reaches them through it)
    onChange(erupt: string, field: string, data: any, eruptParent?: string) {
        return this._http.post<R<{
            formData: Record<string, any>,
            editExpr: Record<string, string>
        }>>(RestPath.erupt + "/data/onchange/" + erupt + "/" + field, data, null, {
            observe: "body",
            headers: eruptParent ? {erupt: erupt, eruptParent: eruptParent} : {erupt: erupt}
        });
    }

    //add data
    addEruptData(eruptName: string, data: any, headers?: object): Observable<any> {
        return this._http.post<any>(RestPath.dataModify + "/" + eruptName, data, null, {
            observe: null,
            headers: {
                erupt: eruptName,
                ...headers
            }
        });
    }

    //update data
    updateEruptData(eruptName: string, data: object, headers?: object): Observable<any> {
        return this._http.post<EruptApiModel>(RestPath.dataModify + "/" + eruptName + "/update", data, null, {
            observe: null,
            headers: {
                erupt: eruptName,
                ...headers
            }
        });
    }

    //in-table cell edit: update a single field of one row
    updateEruptCells(eruptName: string, ids: any[], field: string, value: any): Observable<EruptApiModel> {
        return this._http.post(RestPath.dataModify + "/" + eruptName + "/update-cells", {
            ids: ids,
            field: field,
            value: value
        }, null, {
            headers: {
                erupt: eruptName
            }
        });
    }

    updateEruptCell(eruptName: string, id: any, field: string, value: any): Observable<EruptApiModel> {
        return this._http.post(RestPath.dataModify + "/" + eruptName + "/update-cell", {
            id: id,
            field: field,
            value: value
        }, null, {
            headers: {
                erupt: eruptName
            }
        });
    }

    //drag sort, sortData: id -> sort value
    dragSortEruptData(eruptName: string, sortData: { [id: string]: number }): Observable<EruptApiModel> {
        return this._http.post(RestPath.dataModify + "/" + eruptName + "/drag-sort", sortData, null, {
            headers: {
                erupt: eruptName
            }
        });
    }

    // the current user's changes to a flow-bound model still waiting for approval (an insert has no row yet)
    flowPendingChanges(eruptName: string): Observable<EruptApiModel> {
        return this._http.get(RestPath.erupt + "/flow/instance/pending-changes", {erupt: eruptName});
    }

    // whether the model runs through flows for the current tenant, and the table operations its flows serve
    flowModel(eruptName: string): Observable<EruptApiModel> {
        return this._http.get(RestPath.erupt + "/flow/instance/model-flow", {erupt: eruptName});
    }

    // the approvals concerning one row, latest first
    flowRecordFlows(eruptName: string, id: any): Observable<EruptApiModel> {
        return this._http.get(RestPath.erupt + "/flow/instance/record-flows", {erupt: eruptName, id});
    }

    // what the flow buttons of the listed records show, keyed by record id; records no approval concerns are absent
    flowMarks(eruptName: string, ids: string[]): Observable<EruptApiModel> {
        return this._http.post(RestPath.erupt + "/flow/instance/marks", ids, {erupt: eruptName});
    }

    // the flows the current user may send an add / edit / delete of the model through (none: no approval)
    flowCandidates(eruptName: string, action: "ADD" | "EDIT" | "DELETE"): Observable<EruptApiModel> {
        return this._http.get(RestPath.erupt + "/flow/instance/candidate-flows", {erupt: eruptName, action});
    }

    // a flow's nodes whose people the initiator picks, and whom each may be given
    flowSelfSelectNodes(flowId: number): Observable<EruptApiModel> {
        return this._http.get(RestPath.erupt + "/flow/self-select-nodes", {flowId});
    }

    flowSelfSelectNodeUsers(flowId: number, nodeId: string): Observable<EruptApiModel> {
        return this._http.get(RestPath.erupt + "/flow/self-select-node/users", {flowId, nodeId});
    }

    //delete data
    deleteEruptData(eruptName: string, id, headers?: object): Observable<EruptApiModel> {
        return this.deleteEruptDataList(eruptName, [id], headers);
    }

    //batch delete data
    deleteEruptDataList(eruptName: string, ids: any[], headers?: object): Observable<EruptApiModel> {
        return this._http.post(RestPath.dataModify + "/" + eruptName + "/delete", ids, null, {
            headers: {
                ...headers,
                erupt: eruptName
            }
        });
    }

    eruptTabAdd(eruptName: string, tabName: string, data: any, eruptParentName?: string): Observable<EruptApiModel> {
        return this._http.post(RestPath.dataModify + "/tab-add/" + eruptName + "/" + tabName, data, null, {
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    eruptTabUpdate(eruptName: string, tabName: string, data: any, eruptParentName?: string): Observable<EruptApiModel> {
        return this._http.post(RestPath.dataModify + "/tab-update/" + eruptName + "/" + tabName, data, null, {
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    eruptTabDelete(eruptName: string, tabName: string, data: any, eruptParentName?: string): Observable<EruptApiModel> {
        return this._http.post(RestPath.dataModify + "/tab-delete/" + eruptName + "/" + tabName, data, null, {
            headers: {
                erupt: eruptName,
                eruptParent: eruptParentName || ''
            }
        });
    }

    //login
    login(account: string, pwd: string, verifyCode?: any, verifyCodeMark?: any): Observable<LoginModel> {
        return this._http.post(RestPath.erupt + "/login", {
                account, pwd, verifyCode,
                verifyCodeMark: verifyCodeMark || null
            }
        );
    }

    //second step of a two factor login, exchanges the ticket for a session token
    loginMfa(mfaTicket: string, code: string): Observable<LoginModel> {
        return this._http.post(RestPath.erupt + "/login-mfa", {mfaTicket, code});
    }

    //single sign-on providers offered on the login page
    //the platform's providers, or with a tenant code the tenant's own
    ssoProviders(tenantCode?: string): Observable<SsoProvider[]> {
        return this._http.get<SsoProvider[]>(RestPath.erupt + "/sso/providers", tenantCode ? {tenant: tenantCode} : null);
    }

    //the callback redirect carries a one-time ticket, never the session token itself
    ssoExchange(ssoTicket: string): Observable<LoginModel> {
        return this._http.post(RestPath.erupt + "/sso/exchange", {ssoTicket});
    }

    //a full page navigation, the provider has to see the browser
    static ssoAuthorizeUrl(code: string, tenantCode?: string): string {
        const url = RestPath.erupt + "/sso/authorize/" + encodeURIComponent(code);
        return tenantCode ? url + "?tenant=" + encodeURIComponent(tenantCode) : url;
    }

    mfaStatus(): Observable<MfaStatus> {
        return this._http.get<MfaStatus>(RestPath.erupt + "/mfa/status");
    }

    mfaEnroll(): Observable<EruptApiModel> {
        return this._http.post(RestPath.erupt + "/mfa/enroll", {});
    }

    mfaEnrollConfirm(code: string): Observable<EruptApiModel> {
        return this._http.post(RestPath.erupt + "/mfa/enroll-confirm", {code});
    }

    mfaRecoveryCodes(code: string): Observable<EruptApiModel> {
        return this._http.post(RestPath.erupt + "/mfa/recovery-codes", {code});
    }

    mfaUnbind(pwd: string, code: string): Observable<EruptApiModel> {
        return this._http.post(RestPath.erupt + "/mfa/unbind", {
            pwd: EruptAppData.get().pwdTransferEncrypt ? this.pwdEncode(pwd, 3) : pwd,
            code
        });
    }

    tenantLogin(tenantCode: string, account: string, pwd: string, verifyCode?: any, verifyCodeMark?: any): Observable<LoginModel> {
        return this._http.post(RestPath.erupt + "/tenant/login", {
                tenantCode, account, pwd, verifyCode,
                verifyCodeMark: verifyCodeMark || null
            }
        );
    }

    //the tenant of a tenant session; the user itself is the platform's /userinfo
    tenantInfo(): Observable<TenantInfo> {
        return this._http.get<TenantInfo>(RestPath.erupt + "/tenant/info");
    }

    logout(): Observable<any> {
        return this._http.get(RestPath.erupt + "/logout");
    }

    pwdEncode(str: string, count: number): string {
        str = encodeURIComponent(str);
        for (; count > 0; count--) {
            str = btoa(str)
        }
        return str;
    }


    //re-check the current user's password without issuing a new session (screen unlock)
    verifyPwd(pwd: string): Observable<EruptApiModel> {
        return this._http.post(RestPath.erupt + "/verify-pwd", {
            pwd: EruptAppData.get().pwdTransferEncrypt ? this.pwdEncode(pwd, 3) : pwd
        });
    }

    changePwd(pwd: string, newPwd: string, newPwd2: string): Observable<EruptApiModel> {
        const encode = (p: string) => EruptAppData.get().pwdTransferEncrypt ? this.pwdEncode(p, 3) : p;
        return this._http.post(RestPath.erupt + "/change-pwd", {
                pwd: encode(pwd),
                newPwd: encode(newPwd),
                newPwd2: encode(newPwd2)
            }
        );
    }

    //get menu, pass flush=true to rebuild the menu cache from the database;
    //a tenant session gets the menus of its packages from the same endpoint
    getMenu(flush?: boolean): Observable<MenuVo[]> {
        return this._http.get<MenuVo[]>(RestPath.erupt + "/menu", flush ? {flush: true} : null, {
            observe: "body"
        });
    }

    updateProfile(name: string, avatar: string): Observable<EruptApiModel> {
        return this._http.post(RestPath.erupt + "/profile", {name, avatar});
    }

    userinfo(): Observable<Userinfo> {
        return this._http.get<Userinfo>(RestPath.erupt + "/userinfo");
    }

    // the import/export formats the server offers; one call per session
    private static formatsCache: TableFormat[] = null;

    tableFormats(callback: (formats: TableFormat[]) => void) {
        if (DataService.formatsCache) {
            callback(DataService.formatsCache);
            return;
        }
        this._http.get(RestPath.excel + "/formats").subscribe((formats: TableFormat[]) => {
            DataService.formatsCache = formats;
            callback(formats);
        });
    }

    downloadExcelTemplate(eruptName: string, callback?) {
        this._http.get(RestPath.excel + "/template/" + eruptName, null, {
            responseType: "arraybuffer",
            observe: 'events',
            headers: {erupt: eruptName}
        }).subscribe({
            next: (res) => {
                if (res.type !== 4) return;
                const response = res as HttpResponse<ArrayBuffer>;
                if (downloadFile(res)) {
                    callback?.();
                } else {
                    callback?.(DataService.parseArrayBufferError(response.body));
                }
            },
            error: () => callback?.()
        });
    }

    downloadExcel(eruptName: string, body: any, header: any, callback: Function, ids?: any[], format?: string) {
        let params: string[] = [];
        if (ids && ids.length > 0) params.push(...ids.map(id => "ids=" + id));
        if (format) params.push("format=" + format);
        let url = RestPath.excel + "/export/" + eruptName + (params.length ? "?" + params.join("&") : "");
        this._http.post(url, body, null, {
            responseType: "arraybuffer",
            observe: 'events',
            headers: {erupt: eruptName, ...header}
        }).subscribe({
            next: (res) => {
                if (res.type !== 4) return;
                const response = res as HttpResponse<ArrayBuffer>;
                if (downloadFile(res)) {
                    callback();
                } else {
                    callback(DataService.parseArrayBufferError(response.body));
                }
            },
            error: () => callback()
        });
    }

    private static parseArrayBufferError(body: ArrayBuffer | null | any): EruptApiModel | null {
        if (!body) return null;
        try {
            // _HttpClient may have already deserialized the JSON body
            if (body instanceof ArrayBuffer) {
                return JSON.parse(new TextDecoder().decode(body));
            }
            return body as EruptApiModel;
        } catch (e) {
            return null;
        }
    }

    createAuthParam(eruptName: string): string {
        return DataService.PARAM_ERUPT + "=" + eruptName + "&" + DataService.PARAM_TOKEN + "=" + this.tokenService.get().token;
    }

    getFieldTplPath(eruptName: string, fieldName: string): string {
        return RestPath.tpl + "/" + "html-field/" + eruptName + "/" + fieldName + "?_token=" + this.tokenService.get().token + "&_erupt=" + eruptName;
    }

    noticeChannels() {
        return this._http.get<R<NoticeChannel[]>>(RestPath.erupt + "/notice/channels");
    }

    noticeScenes() {
        return this._http.get<R<NoticeScene[]>>(RestPath.erupt + "/notice/scenes");
    }


    noticeMessages(page: number, size: number, search: string, status: NoticeStatus, scene: number) {
        return this._http.get<R<SimplePage<NoticeMessageDetail>>>(RestPath.erupt + "/notice/messages", {
            page,
            size,
            [search ? 'search' : '']: search,
            [status ? 'status' : '']: status,
            [scene ? 'scene' : '']: scene,
        });
    }

    noticeMessageDetail(id: number) {
        return this._http.get<R<NoticeMessageDetail>>(RestPath.erupt + "/notice/message-detail", {
            id
        });
    }

    noticeUnreadCount() {
        return this._http.get<R<number>>(RestPath.erupt + "/notice/unread-count");
    }

    noticeReadAllCount() {
        return this._http.get<R<void>>(RestPath.erupt + "/notice/read-all");
    }

    announcement(page: number, size: number, search: string) {
        return this._http.get<R<SimplePage<Announcement>>>(RestPath.erupt + "/announcement/list", {
            page,
            size,
            [search ? 'search' : '']: search
        });
    }

    announcementPopups() {
        return this._http.get<R<Announcement[]>>(RestPath.erupt + "/announcement/popups");
    }

    announcementMarkRead(id: number) {
        return this._http.get<R<void>>(RestPath.erupt + "/announcement/mark-read/" + id);
    }

    printTemplates() {
        return this._http.get<R<{ name: string, content: string }[]>>(RestPath.erupt + "/print/templates");
    }

    printVars() {
        return this._http.get<R<VL[]>>(RestPath.erupt + "/print/vars");
    }

    // ---------- feedback on the page (erupt-feedback module) ----------

    feedbackAdd(entry: FeedbackInput) {
        return this._http.post<R<FeedbackEntry>>(RestPath.feedback, entry, null, {observe: "body"});
    }

    feedbackMine() {
        return this._http.get<R<FeedbackEntry[]>>(RestPath.feedback + "/mine", null, {observe: "body"});
    }

    feedbackGet(id: number | string) {
        return this._http.get<R<FeedbackEntry>>(RestPath.feedback + "/" + encodeURIComponent(id), null, {observe: "body"});
    }

    feedbackDelete(id: number) {
        return this._http.delete<R<void>>(RestPath.feedback + "/" + id, null, {observe: "body"});
    }

    // ---------- record comments (erupt-comment module) ----------

    commentList(eruptName: string, id: any) {
        return this._http.get<R<RecordComment[]>>(RestPath.comment + "/" + eruptName + "/" + encodeURIComponent(id), null, {
            observe: "body", headers: {erupt: eruptName}
        });
    }

    commentAdd(eruptName: string, id: any, content: string, parentId?: number, mentions?: number[]) {
        return this._http.post<R<RecordComment>>(RestPath.comment + "/" + eruptName + "/" + encodeURIComponent(id),
            {content, parentId, mentions}, null, {observe: "body", headers: {erupt: eruptName}});
    }

    // comment count per record id for the rows of one table page
    commentCounts(eruptName: string, ids: any[]) {
        return this._http.post<R<Record<string, number>>>(RestPath.comment + "/" + eruptName + "/counts",
            ids.map(id => String(id)), null, {observe: "body", headers: {erupt: eruptName}});
    }

    commentMentionUsers(eruptName: string, keyword: string) {
        return this._http.get<R<MentionUser[]>>(RestPath.comment + "/" + eruptName + "/mention-users", {keyword}, {
            observe: "body", headers: {erupt: eruptName}
        });
    }

    commentFlag(eruptName: string, id: any, commentId: number, flag: "resolved" | "pinned", value: boolean) {
        return this._http.put(RestPath.comment + "/" + eruptName + "/" + encodeURIComponent(id)
            + "/" + commentId + "/" + flag, null, {value}, {headers: {erupt: eruptName}}) as Observable<R<RecordComment>>;
    }

    commentDelete(eruptName: string, id: any, commentId: number) {
        return this._http.delete<R<void>>(RestPath.comment + "/" + eruptName + "/" + encodeURIComponent(id) + "/" + commentId, null, {
            observe: "body", headers: {erupt: eruptName}
        });
    }

    // ---------- saved table views (erupt-upms) ----------

    tableViews(eruptName: string) {
        return this._http.get<R<TableView[]>>(RestPath.tableView + "/" + eruptName, null, {
            observe: "body", headers: {erupt: eruptName}
        });
    }

    tableViewAdd(eruptName: string, input: TableViewInput) {
        return this._http.post<R<TableView>>(RestPath.tableView + "/" + eruptName, input, null, {
            observe: "body", headers: {erupt: eruptName}
        });
    }

    tableViewUpdate(eruptName: string, id: number | string, input: TableViewInput) {
        return this._http.put(RestPath.tableView + "/" + eruptName + "/" + id, input, null,
            {headers: {erupt: eruptName}}) as Observable<R<TableView>>;
    }

    tableViewDelete(eruptName: string, id: number | string) {
        return this._http.delete<R<void>>(RestPath.tableView + "/" + eruptName + "/" + id, null, {
            observe: "body", headers: {erupt: eruptName}
        });
    }

    // ---------- home page widgets (erupt-upms) ----------

    widgets() {
        return this._http.get<R<Widget[]>>(RestPath.widget, null, {observe: "body"});
    }

    // the erupts a business data tile can be made of
    widgetTables() {
        return this._http.get<R<string[]>>(RestPath.widget + "/tables", null, {observe: "body"});
    }

    // config: what the tile is set up with, saved or not
    // a tile that fails says so in its own place: one broken widget must not put a dialog over the home page
    // given: the id of the tile on the home page, answered as it was saved there
    widgetData(code: string, config: any = null, given: string = null) {
        return this._http.post<R<any>>(RestPath.widget + "/data/" + encodeURIComponent(code), config, given && {tile: given},
            {observe: "body", context: new HttpContext().set(QUIET, true)});
    }

    // the home page and every workbench the user may open
    boards() {
        return this._http.get<R<Board[]>>(RestPath.widget + "/boards", null, {observe: "body"});
    }

    // null: no such board, switched off, or not the user's to open
    board(code: string) {
        return this._http.get<R<Board | null>>(RestPath.widget + "/board/" + encodeURIComponent(code), null,
            {observe: "body", context: new HttpContext().set(QUIET, true)});
    }

    // for everyone; null drops the layout
    boardSave(code: string, layout: Layout | null) {
        return this._http.put(RestPath.widget + "/board/" + encodeURIComponent(code), layout) as Observable<R<void>>;
    }

    // ---------- record revisions (erupt-revision module) ----------

    revisionList(eruptName: string, id: any) {
        return this._http.get<R<RecordRevision[]>>(RestPath.revision + "/" + eruptName + "/" + encodeURIComponent(id), null, {
            observe: "body", headers: {erupt: eruptName}
        });
    }

    // put the values a revision replaced back onto the record; runs the regular update pipeline
    revisionRollback(eruptName: string, id: any, revisionId: number) {
        return this._http.post<R<void>>(RestPath.revision + "/" + eruptName + "/" + encodeURIComponent(id) + "/" + revisionId + "/rollback",
            null, null, {observe: "body", headers: {erupt: eruptName}});
    }

    printConfigList(eruptName: string) {
        return this._http.get<R<{ id: number, erupt: string, title: string, content: string, pageConfig: any }[]>>(
            RestPath.erupt + "/print/config/" + eruptName + "/list", null, {
                observe: "body", headers: {erupt: eruptName}
            });
    }

    printConfigAdd(eruptName: string, config: any) {
        return this._http.post<R<void>>(
            RestPath.erupt + "/print/config/" + eruptName + "/add", config);
    }

    printConfigUpdate(eruptName: string, config: any) {
        return this._http.post<R<void>>(
            RestPath.erupt + "/print/config/" + eruptName + "/update", config);
    }

    printConfigDelete(eruptName: string, id: number) {
        return this._http.post<R<void>>(
            RestPath.erupt + "/print/config/" + eruptName + "/delete?id=" + id, null);
    }

    // the template is named by id and read server side; its content never travels with the request
    renderPrint(eruptName: string, id: any, configId: number) {
        return this._http.post<R<string>>(
            RestPath.erupt + "/print/" + eruptName + "/" + id, null, {config: configId}, {
                observe: "body", headers: {erupt: eruptName}
            });
    }

    getFormViewData(eruptName: string): Observable<any> {
        return this._http.get<any>(RestPath.formView + "/" + eruptName, null, {
            observe: "body",
            headers: {erupt: eruptName}
        });
    }

    saveFormViewData(eruptName: string, data: any): Observable<EruptApiModel> {
        return this._http.post<EruptApiModel>(RestPath.formView + "/" + eruptName, data, null, {
            observe: "body",
            headers: {erupt: eruptName}
        });
    }

}
