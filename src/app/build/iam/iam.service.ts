import {Injectable} from '@angular/core';
import {_HttpClient} from '@delon/theme';
import {Observable} from 'rxjs';
import {RestPath} from '../erupt/model/erupt.enum';

export interface UserBrief {
    id: number;
    account: string;
    name: string;
    /** The stored path or a full url of the picture; null without one */
    avatar: string | null;
    org: string | null;
    post: string | null;
    admin: boolean;
    active: boolean;
}

export interface RoleBrief {
    id: number;
    code: string;
    name: string;
    active: boolean;
    /** When a temporary grant takes the role back; null for a role held for good */
    until: string | null;
}

export interface MenuNode {
    id: number;
    pid: number | null;
    name: string;
    type: string | null;
    value: string | null;
    icon: string | null;
    /** The active roles granting the menu; empty for an administrator or a folder added above a granted page */
    roles: string[];
}

/** Access by scene; a scene left out is open */
export type Accesses = Record<string, string>;

export interface FieldAccess {
    field: string;
    title: string;
    merged: Accesses;
    roles: Record<string, Accesses>;
}

export interface RowRole {
    /** Null for a user without a role */
    role: string | null;
    /** The role's rule in words; null when the role leaves the model its own reach */
    rule: string | null;
    reach: string;
}

export interface RowAccess {
    all: boolean;
    error: string | null;
    roles: RowRole[];
}

export interface ModelAccess {
    erupt: string;
    title: string;
    opened: boolean;
    roles: string[];
    fields: FieldAccess[];
    row: RowAccess;
}

export interface VL {
    value: string;
    label: string;
}

export interface UserAccess {
    user: UserBrief;
    roles: RoleBrief[];
    menus: MenuNode[];
    models: ModelAccess[];
    scenes: VL[];
    accesses: VL[];
}

export interface Holder {
    user: UserBrief;
    roles: string[];
}

export interface MenuHolders {
    menu: MenuNode;
    holders: Holder[];
    truncated: boolean;
}

/** The access inspector API, checked against the page's menu on the server. */
@Injectable({providedIn: 'root'})
export class IamService {

    static readonly access = RestPath.erupt + '/iam/access';

    constructor(private http: _HttpClient) {
    }

    users(q: string): Observable<UserBrief[]> {
        return this.http.get<UserBrief[]>(IamService.access + '/users', {q});
    }

    user(id: number): Observable<UserAccess> {
        return this.http.get<UserAccess>(IamService.access + '/user/' + id);
    }

    menus(): Observable<MenuNode[]> {
        return this.http.get<MenuNode[]>(IamService.access + '/menus');
    }

    menu(id: number): Observable<MenuHolders> {
        return this.http.get<MenuHolders>(IamService.access + '/menu/' + id);
    }

}
