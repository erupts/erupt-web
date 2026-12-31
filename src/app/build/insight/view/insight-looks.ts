import {Injectable} from "@angular/core";
import {Subject} from "rxjs";

const COLORS = [1, 2, 3, 4, 5, 6].map(it => `--insight-${it}`);

/**
 * Which of the lines are drawn and in which color, by what each stands for: one keeps its color when the dates change
 * and others come or go. It lives as long as the page, longer than an answer.
 */
@Injectable()
export class InsightLooks {

    readonly most = COLORS.length;

    readonly changes = new Subject<void>();

    // the one the others step back for
    focus: string = null;

    // what they are told apart by
    private by: string;

    private looks = new Map<string, { color: string, on: boolean }>();

    // those of the answer on screen
    private here: string[] = [];

    // ids: the largest first, which are drawn while there are colors
    meet(by: string, ids: string[]) {
        if (by !== this.by) {
            this.by = by;
            this.looks.clear();
            this.focus = null;
        }
        // one that was away may find its color taken
        const taken = new Set<string>();
        this.here = ids.filter(id => {
            const look = this.looks.get(id);
            if (look?.on) taken.has(look.color) ? look.on = false : taken.add(look.color);
            return look;
        });
        ids.filter(id => !this.looks.has(id)).forEach(id => {
            const color = this.free;
            this.looks.set(id, {color, on: !!color});
            this.here.push(id);
        });
        if (ids.length && !ids.some(id => this.on(id))) this.toggle(ids[0]);
        if (!ids.includes(this.focus)) this.focus = null;
    }

    private get free(): string {
        const taken = this.here.map(id => this.looks.get(id)).filter(it => it.on).map(it => it.color);
        return COLORS.find(it => !taken.includes(it)) ?? null;
    }

    get full(): boolean {
        return !this.free;
    }

    on(id: string): boolean {
        return !!this.looks.get(id)?.on;
    }

    // the only one drawn stays
    last(id: string): boolean {
        return this.on(id) && this.here.filter(it => this.on(it)).length === 1;
    }

    color(id: string): string {
        return this.looks.get(id)?.color ?? null;
    }

    // for a style; one not drawn has none, another line may have it by now
    paint(id: string): string {
        return this.on(id) ? `var(${this.color(id)})` : "color-mix(in srgb, var(--erupt-text-secondary, #595959) 50%, transparent)";
    }

    // its old color again if nobody has it by now
    toggle(id: string) {
        const look = this.looks.get(id);
        if (look.on) look.on = false;
        else {
            const kept = look.color && !this.here.some(it => this.on(it) && this.color(it) === look.color);
            look.color = kept ? look.color : this.free;
            look.on = true;
        }
        if (this.focus === id) this.focus = null;
        this.changes.next();
    }

    look(id: string) {
        this.focus = this.focus === id ? null : id;
        if (this.focus && !this.on(id) && !this.full) return this.toggleOn(id);
        this.changes.next();
    }

    private toggleOn(id: string) {
        this.toggle(id);
        this.focus = id;
        this.changes.next();
    }

}
