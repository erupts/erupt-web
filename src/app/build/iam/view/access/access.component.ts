import {Component, OnInit} from '@angular/core';
import {Subject, debounceTime, switchMap} from 'rxjs';
import {I18NService} from '@core';
import {DataService} from '@shared/service/data.service';
import {IamService, MenuHolders, MenuNode, ModelAccess, UserAccess, UserBrief} from '../../iam.service';

/** A menu with its children, its buttons apart: they read as a row of tags after their page */
interface MenuTree extends MenuNode {
    children: MenuTree[];
    buttons: MenuNode[];
}

// tag colors by access, from the most closed to the most open
const ACCESS_COLOR: Record<string, string> = {HIDDEN: 'red', MASKED: 'orange', READONLY: 'blue', REQUIRED: 'green'};

const BUTTON_TYPES = ['button', 'api'];

/**
 * The access inspector: what a user actually reaches (menus, field access, rows) and through which
 * role, or who reaches a menu. The server works every verdict out with the code that enforces it.
 */
@Component({
    selector: 'erupt-iam-access',
    templateUrl: './access.component.html',
    styleUrls: ['./access.component.less'],
    standalone: false
})
export class AccessComponent implements OnInit {

    mode: 'user' | 'menu' = 'user';

    users: UserBrief[] = [];

    keyword = '';

    userId: number | null = null;

    access: UserAccess | null = null;

    tree: MenuTree[] = [];

    // folders the reader closed
    closed = new Set<number>();

    allMenus: MenuTree[] = [];

    menuKeyword = '';

    menuId: number | null = null;

    holders: MenuHolders | null = null;

    // in the tree to pick from, the nodes turned from their rest: a folder shut, a page's buttons shown
    private turned = new Set<number>();

    // the model rows opened to their detail
    expanded = new Set<string>();

    onlyNotable = true;

    tab = 0;

    loading = false;

    private search$ = new Subject<string>();

    constructor(private api: IamService, public i18n: I18NService) {
    }

    ngOnInit(): void {
        this.search$.pipe(debounceTime(200), switchMap(q => this.api.users(q))).subscribe(res => this.users = res || []);
        this.search$.next('');
        this.api.menus().subscribe(res => this.allMenus = this.build(res || [], false));
    }

    t(key: string): string {
        return this.i18n.fanyi('iam.access.' + key);
    }

    search(q: string): void {
        this.search$.next(q);
    }

    pickUser(user: UserBrief): void {
        this.userId = user.id;
        this.access = null;
        this.expanded.clear();
        this.loading = true;
        this.api.user(user.id).subscribe({
            next: res => {
                this.access = res;
                this.tree = this.build(res.menus, true);
                this.closed.clear();
                this.loading = false;
            },
            error: () => this.loading = false
        });
    }

    pickMenu(menu: MenuNode): void {
        this.menuId = menu.id;
        this.holders = null;
        this.loading = true;
        this.api.menu(menu.id).subscribe({
            next: res => {
                this.holders = res;
                this.loading = false;
            },
            error: () => this.loading = false
        });
    }

    /** Look a user up from a holder of the menu */
    inspect(user: UserBrief): void {
        if (!this.users.some(u => u.id === user.id)) this.users = [user, ...this.users];
        this.mode = 'user';
        this.pickUser(user);
    }

    subtitle(user: UserBrief): string {
        return [user.org, user.post].filter(it => !!it).join(' · ');
    }

    /** Whether the user has more than one active role, so a menu says which one grants it */
    manyRoles(): boolean {
        return (this.access?.roles || []).filter(r => r.active).length > 1;
    }

    roleName(code: string): string {
        return this.access?.roles.find(r => r.code === code)?.name || code;
    }

    accessLabel(access: string | undefined): string {
        if (!access) return '';
        return this.access?.accesses.find(a => a.value === access)?.label || access;
    }

    accessColor(access: string | undefined): string {
        return access ? ACCESS_COLOR[access] || 'default' : 'default';
    }

    /** Whether the roles with a say disagree on the field in the scene, so the cell shows they were merged */
    overruled(model: ModelAccess, field: string, scene: string): boolean {
        const f = model.fields.find(it => it.field === field);
        return !!f && Object.values(f.roles).some(r => r[scene] !== f.merged[scene]);
    }

    /** Whether another restricted field shares the title, so the field's name tells them apart */
    twin(model: ModelAccess, title: string): boolean {
        return model.fields.filter(f => f.title === title).length > 1;
    }

    /** Whether a role narrows the model: a field rule, a row rule, or rows short of all */
    notable(model: ModelAccess): boolean {
        return model.fields.length > 0 || !model.row.all || !!model.row.error || model.row.roles.some(r => r.rule);
    }

    models(): ModelAccess[] {
        const all = this.access?.models || [];
        return this.onlyNotable && !this.access?.user.admin ? all.filter(m => this.notable(m)) : all;
    }

    restricted(model: ModelAccess): number {
        return model.fields.filter(f => Object.keys(f.merged).length).length;
    }

    /** The reach of a narrowed model in words: what each role with a say grants, once each */
    reach(model: ModelAccess): string {
        return [...new Set(model.row.roles.map(r => r.reach))].join(' / ');
    }

    toggleModel(erupt: string): void {
        this.expanded.has(erupt) ? this.expanded.delete(erupt) : this.expanded.add(erupt);
    }

    toggleFolder(id: number): void {
        this.closed.has(id) ? this.closed.delete(id) : this.closed.add(id);
    }

    /** The headline figures of a user's access */
    stats(): { pages: number, buttons: number, models: number, fields: number, rows: number } {
        const a = this.access;
        if (!a) return {pages: 0, buttons: 0, models: 0, fields: 0, rows: 0};
        return {
            pages: a.menus.filter(m => m.value && !this.isButton(m)).length,
            buttons: a.menus.filter(m => this.isButton(m)).length,
            models: a.models.length,
            fields: a.models.reduce((n, m) => n + this.restricted(m), 0),
            rows: a.models.filter(m => !m.row.all).length
        };
    }

    /** The menu tree to pick from, narrowed by the keyword to the matches and the folders above them */
    menuPicks(): MenuTree[] {
        const q = this.menuKeyword.trim().toLowerCase();
        if (!q) return this.allMenus;
        const keep = (nodes: MenuTree[]): MenuTree[] => nodes.map(n => {
            const children = keep(n.children);
            const hit = n.name.toLowerCase().includes(q) || (n.value || '').toLowerCase().includes(q);
            return hit || children.length ? {...n, children: hit ? n.children : children} : null;
        }).filter((n): n is MenuTree => !!n);
        return keep(this.allMenus);
    }

    menuIcon(menu: MenuNode): string {
        return this.isButton(menu) ? 'thunderbolt' : menu.value ? 'file-text' : 'folder';
    }

    avatar(user: UserBrief): string | null {
        return DataService.resolveAvatar(user.avatar);
    }

    initial(user: UserBrief): string {
        return (user.name || user.account || '?').trim().charAt(0).toUpperCase();
    }

    /** Whether a node of the tree to pick from hides its children: a page does until asked, a folder once shut, none while searching */
    folded(menu: MenuTree): boolean {
        if (this.menuKeyword.trim()) return false;
        return !!menu.value !== this.turned.has(menu.id);
    }

    fold(menu: MenuTree, event: Event): void {
        if (!menu.children.length) return;
        event.stopPropagation();
        this.turned.has(menu.id) ? this.turned.delete(menu.id) : this.turned.add(menu.id);
    }

    isButton(menu: MenuNode): boolean {
        return BUTTON_TYPES.includes(menu.type || '');
    }

    /**
     * @param fold whether buttons hang off their page as tags rather than as nodes of their own
     */
    private build(menus: MenuNode[], fold: boolean): MenuTree[] {
        const nodes = new Map<number, MenuTree>();
        menus.forEach(m => nodes.set(m.id, {...m, children: [], buttons: []}));
        const roots: MenuTree[] = [];
        nodes.forEach(node => {
            const parent = node.pid == null ? null : nodes.get(node.pid);
            if (fold && parent && this.isButton(node)) parent.buttons.push(node);
            else (parent ? parent.children : roots).push(node);
        });
        return roots;
    }

}
