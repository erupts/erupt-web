/**
 * A tab on the right edge of the window (class erupt-edge-tab, styles/custom.less), dragged up and
 * down. Its middle is kept as a share of the window's height, so it stays put as the window resizes.
 * Dropped onto another edge tab, it moves just past it: tabs never cover each other.
 */
export class EdgeTab {

    private static readonly GAP = 8;

    top: number;

    // the pointer moved the tab, so the click that ends the drag opens nothing
    private dragged = false;

    constructor(private key: string, private fallback: number) {
        this.top = Number(localStorage.getItem(key)) || fallback;
    }

    // the click is an open, not the end of a drag
    get clicked(): boolean {
        return !this.dragged;
    }

    get moved(): boolean {
        return this.top !== this.fallback;
    }

    down(e: PointerEvent) {
        if (e.button !== 0) return;
        const tab = e.currentTarget as HTMLElement, y0 = e.clientY, top0 = this.top;
        this.dragged = false;
        tab.setPointerCapture(e.pointerId);
        const move = (m: PointerEvent) => {
            if (!this.dragged && Math.abs(m.clientY - y0) < 4) return;
            this.dragged = true;
            this.top = this.clamp(top0 + (m.clientY - y0) / innerHeight * 100);
        };
        const up = () => {
            tab.removeEventListener("pointermove", move);
            if (!this.dragged) return;
            this.top = this.clear(tab);
            localStorage.setItem(this.key, this.top.toFixed(1));
        };
        tab.addEventListener("pointermove", move);
        tab.addEventListener("pointerup", up, {once: true});
    }

    reset() {
        this.top = this.fallback;
        localStorage.removeItem(this.key);
    }

    private clamp(top: number) {
        return Math.min(95, Math.max(5, top));
    }

    // where the tab may rest: past every other edge tab it lands on
    private clear(tab: HTMLElement): number {
        const half = tab.offsetHeight / 2;
        let mid = this.top / 100 * innerHeight;
        document.querySelectorAll<HTMLElement>(".erupt-edge-tab").forEach(other => {
            if (other === tab) return;
            const r = other.getBoundingClientRect(), o = r.top + r.height / 2, room = half + r.height / 2 + EdgeTab.GAP;
            if (Math.abs(mid - o) < room) mid = mid < o ? o - room : o + room;
        });
        return this.clamp(mid / innerHeight * 100);
    }

}
