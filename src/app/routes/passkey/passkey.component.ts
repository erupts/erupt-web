import {Component, Input, OnInit, inject} from "@angular/core";
import {NzModalRef} from "ng-zorro-antd/modal";
import {NzMessageService} from "ng-zorro-antd/message";
import {I18NService} from "@core";
import {PasskeyBrief, PasskeyService} from "@shared/service/passkey.service";

/**
 * The signed-in user's own passkeys (erupt-iam): add one from this device, remove one no longer in use.
 */
@Component({
    standalone: false,
    selector: "erupt-passkey",
    templateUrl: "./passkey.component.html",
    styleUrls: ["./passkey.component.less"]
})
export class PasskeyComponent implements OnInit {

    // opened by the security policy: the user stays here until a passkey is added
    @Input() forced = false;

    private modalRef = inject(NzModalRef, {optional: true});

    passkeys: PasskeyBrief[] = null;

    name = "";

    adding = false;

    constructor(private api: PasskeyService, private msg: NzMessageService, private i18n: I18NService) {
    }

    ngOnInit(): void {
        this.load();
    }

    add(): void {
        this.adding = true;
        this.api.register(this.name.trim()).subscribe({
            next: () => {
                this.adding = false;
                this.name = "";
                this.msg.success(this.i18n.fanyi("passkey.added"));
                if (this.forced) this.modalRef?.close();
                else this.load();
            },
            //the user closing the browser's prompt is no failure worth a message
            error: e => {
                this.adding = false;
                if (e?.name === "InvalidStateError") this.msg.warning(this.i18n.fanyi("passkey.exists"));
                else if (e?.name && e.name !== "NotAllowedError" && e.name !== "AbortError") this.msg.error(e.message);
            }
        });
    }

    remove(passkey: PasskeyBrief): void {
        this.api.remove(passkey.id).subscribe(() => this.load());
    }

    private load(): void {
        this.api.mine().subscribe(res => this.passkeys = res || []);
    }

}
