import {inject, Inject, Injectable} from "@angular/core";
import {Router} from "@angular/router";
import {NzMessageService} from "ng-zorro-antd/message";
import {NzModalRef, NzModalService} from "ng-zorro-antd/modal";
import {NzDrawerService} from "ng-zorro-antd/drawer";
import {I18NService} from "@core";
import {DataService} from "@shared/service/data.service";
import {ClipboardService} from "@shared/service/clipboard.service";
import {openResizableDrawer} from "@shared/component/resizable-drawer.component";
import {EruptBuildModel} from "../model/erupt-build.model";
import {EruptModel, RowOperation} from "../model/erupt.model";
import {OperationIfExprBehavior, OperationType, Scene} from "../model/erupt.enum";
import {Status} from "../model/erupt-api.model";
import {DataHandlerService} from "./data-handler.service";
import {UiBuildService} from "./ui-build.service";
import {EditTypeComponent} from "../components/edit-type/edit-type.component";
import {CodeEditorComponent} from "../components/code-editor/code-editor.component";

export interface OperationRun {
    // the record a template opens with
    row?: any;
    // the operation is about to reach the server: what it was started on no longer stands
    started?: () => void;
    // the operation ran and may have changed the data on screen
    done?: () => void;
}

/**
 * Runs a model's custom operations (`rowOperation`) for whichever view offers their buttons:
 * the table page with the rows chosen there, the form view with none.
 */
@Injectable()
export class OperationService {

    private clipboard = inject(ClipboardService);

    private router = inject(Router);

    constructor(private dataService: DataService,
                private dataHandler: DataHandlerService,
                private uiBuildService: UiBuildService,
                private i18n: I18NService,
                @Inject(NzDrawerService) private drawerService: NzDrawerService,
                @Inject(NzModalService) private modal: NzModalService,
                @Inject(NzMessageService) private msg: NzMessageService) {
    }

    // whether an operation's condition holds for a record; a condition that cannot be read does not
    allowed(ro: RowOperation, item: any): boolean {
        try {
            return !ro.ifExpr || !!new Function("item", "return " + ro.ifExpr)(item);
        } catch (e) {
            return false;
        }
    }

    // an operation whose condition fails is left out, unless it is to stay visible but disabled
    shown(ro: RowOperation, item: any): boolean {
        return ro.ifExprBehavior === OperationIfExprBehavior.DISABLE || this.allowed(ro, item);
    }

    /**
     * Runs an operation on the records of the given ids: a template opens, an operation with a
     * form asks for its values first, one with a hint asks to confirm, any other runs at once.
     */
    run(build: EruptBuildModel, ro: RowOperation, ids: any[], on: OperationRun = {}) {
        const eruptName = build.eruptModel.eruptName;
        if (ro.type === OperationType.TPL) {
            this.uiBuildService.openTpl(on.row, ro.title, this.dataService.getEruptOperationTpl(eruptName, ro.code, ids), ro.tpl);
            return;
        }
        if (ro.type !== OperationType.ERUPT) {
            return;
        }
        const operationErupt: EruptModel = build.operationErupts?.[ro.code];
        if (operationErupt) {
            this.dataHandler.initErupt({eruptModel: operationErupt});
            this.dataHandler.emptyEruptValue({eruptModel: operationErupt});
            const modal: NzModalRef = this.modal.create({
                nzDraggable: true,
                nzKeyboard: false,
                nzTitle: ro.title,
                nzMaskClosable: false,
                nzCancelText: this.i18n.fanyi("global.close"),
                nzWrapClassName: "modal-lg",
                nzOnOk: async () => {
                    if (!modal.getContentComponent().numbersValid()) {
                        return false;
                    }
                    modal.componentInstance.nzCancelDisabled = true;
                    const value = this.dataHandler.eruptValueToObject({eruptModel: operationErupt});
                    const res = await this.dataService.execOperatorFun(eruptName, ro.code, ids, value).toPromise();
                    modal.componentInstance.nzCancelDisabled = false;
                    on.started?.();
                    if (res.status !== Status.SUCCESS) {
                        return false;
                    }
                    on.done?.();
                    if (res.data) {
                        this.execExpr(res.data);
                    }
                    return true;
                },
                nzContent: EditTypeComponent
            });
            modal.getContentComponent().mode = Scene.ADD;
            modal.getContentComponent().eruptBuildModel = {eruptModel: operationErupt};
            modal.getContentComponent().parentEruptName = eruptName;
            this.dataService.operatorFormValue(eruptName, ro.code, ids).subscribe(data => {
                if (data) {
                    this.dataHandler.objectToEruptValue(data, {eruptModel: operationErupt});
                }
            });
            return;
        }
        // backward compatibility for older versions without callHint configuration
        if (null == ro.callHint) {
            ro.callHint = this.i18n.fanyi("table.hint.operation");
        }
        if (ro.callHint) {
            this.modal.confirm({
                nzTitle: ro.title,
                nzContent: ro.callHint,
                nzCancelText: this.i18n.fanyi("global.close"),
                nzOnOk: async () => {
                    on.started?.();
                    const res = await this.dataService.execOperatorFun(eruptName, ro.code, ids, null).toPromise();
                    on.done?.();
                    if (res.data) {
                        this.execExpr(res.data);
                    }
                }
            });
        } else {
            on.started?.();
            const loading = this.msg.loading(ro.title);
            this.dataService.execOperatorFun(eruptName, ro.code, ids, null).subscribe(res => {
                this.msg.remove(loading.messageId);
                if (res.data) {
                    this.execExpr(res.data);
                }
            });
        }
    }

    // runs the script an operation answered with, handing it the functions it may call
    execExpr(expr: string) {
        const ev = {
            // copies text with the http fallback and tells the user; success: the message, or none
            copy: (text: string, success?: string) => this.clipboard.copy(text, success),
            // opens a page of this app in place, e.g. navigate("/designer/extend/EruptUser")
            navigate: (url: string) => this.router.navigateByUrl(url),
            codeModal: (lang: string, code: any) => {
                const ref = this.modal.create({
                    nzDraggable: true,
                    nzKeyboard: true,
                    nzMaskClosable: true,
                    nzCancelText: this.i18n.fanyi("global.close"),
                    nzWrapClassName: "modal-lg",
                    nzContent: CodeEditorComponent,
                    nzFooter: null,
                    nzBodyStyle: {padding: '0'}
                });
                ref.getContentComponent().height = 500;
                ref.getContentComponent().readonly = true;
                ref.getContentComponent().language = lang;
                // @ts-ignore
                ref.getContentComponent().edit = {$value: code}
            },
            // the same editor in a drawer: a long file gets the full height and the page stays in place
            codeDrawer: (lang: string, code: any, title?: string) => {
                openResizableDrawer(this.drawerService, {
                    nzContent: CodeEditorComponent,
                    nzContentParams: {
                        readonly: true,
                        language: lang,
                        download: title,
                        // the editor sizes itself in pixels, the drawer body is the viewport minus its header
                        height: window.innerHeight - 55,
                        edit: {$value: code}
                    },
                    nzTitle: title || this.i18n.fanyi("global.code"),
                    nzWidth: window.innerWidth <= 768 ? "100%" : 820,
                    nzBodyStyle: {padding: "0", height: "100%"}
                }, "code-drawer");
            },
            // bytes the request was already authorised for, saved without asking for them again
            downloadFile: (name: string, base64: string, type?: string) => {
                const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
                const link = document.createElement('a');
                link.href = URL.createObjectURL(new Blob([bytes], {type: type || 'application/octet-stream'}));
                link.download = name;
                link.click();
                URL.revokeObjectURL(link.href);
            }
        }
        try {
            new Function(...Object.keys(ev), expr)(...Object.values(ev));
        } catch (e) {
            this.msg.error(e);
        }
    }

}
