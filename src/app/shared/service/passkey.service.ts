import {Injectable} from "@angular/core";
import {_HttpClient} from "@delon/theme";
import {from, Observable, switchMap} from "rxjs";
import {RestPath} from "../../build/erupt/model/erupt.enum";
import {EruptAppData} from "@shared/model/erupt-app.model";
import {LoginModel} from "@shared/model/user.model";

// what the profile lists of a passkey
export interface PasskeyBrief {
    id: number;
    name: string;
    createTime: string;
    lastUsedTime: string;
}

const B64 = {
    decode(text: string): ArrayBuffer {
        const base64 = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
        return Uint8Array.from(atob(base64), c => c.charCodeAt(0)).buffer;
    },
    encode(buffer: ArrayBuffer): string {
        return btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }
};

/**
 * Passkeys (WebAuthn, erupt-iam): the server hands out the options, the browser asks the device,
 * the answer goes back to be checked. The binary fields travel base64url in both directions.
 */
@Injectable({providedIn: "root"})
export class PasskeyService {

    private static readonly PATH = RestPath.erupt + "/iam/passkey";

    constructor(private http: _HttpClient) {
    }

    // the module is there and the browser can talk to an authenticator
    static available(): boolean {
        return !!(EruptAppData.get().properties as any)?.["erupt-iam-passkey"] && !!window.PublicKeyCredential;
    }

    // whether the security policy wants this user on a passkey, and how many they have
    status(): Observable<{ required: boolean, count: number }> {
        return this.http.get(PasskeyService.PATH + "/status");
    }

    mine(): Observable<PasskeyBrief[]> {
        return this.http.get<PasskeyBrief[]>(PasskeyService.PATH + "/mine");
    }

    remove(id: number): Observable<any> {
        return this.http.post(PasskeyService.PATH + "/remove/" + id, null);
    }

    register(name: string): Observable<any> {
        return this.http.post(PasskeyService.PATH + "/register-options", null).pipe(
            switchMap((options: any) => from(navigator.credentials.create({
                publicKey: {
                    ...options,
                    challenge: B64.decode(options.challenge),
                    user: {...options.user, id: B64.decode(options.user.id)},
                    excludeCredentials: options.excludeCredentials.map(it => ({...it, id: B64.decode(it.id)}))
                }
            }))),
            switchMap((credential: PublicKeyCredential) => {
                const response = credential.response as AuthenticatorAttestationResponse;
                return this.http.post(PasskeyService.PATH + "/register", {
                    name,
                    clientDataJSON: B64.encode(response.clientDataJSON),
                    attestationObject: B64.encode(response.attestationObject),
                    transports: response.getTransports?.() || []
                });
            })
        );
    }

    signIn(): Observable<LoginModel> {
        return this.http.post(PasskeyService.PATH + "/sign-in-options", null).pipe(
            switchMap((options: any) => from(navigator.credentials.get({
                publicKey: {...options.publicKey, challenge: B64.decode(options.publicKey.challenge)}
            })).pipe(switchMap((credential: PublicKeyCredential) => {
                const response = credential.response as AuthenticatorAssertionResponse;
                return this.http.post<LoginModel>(PasskeyService.PATH + "/sign-in", {
                    ticket: options.ticket,
                    id: B64.encode(credential.rawId),
                    clientDataJSON: B64.encode(response.clientDataJSON),
                    authenticatorData: B64.encode(response.authenticatorData),
                    signature: B64.encode(response.signature),
                    userHandle: response.userHandle ? B64.encode(response.userHandle) : null
                });
            })))
        );
    }

}
