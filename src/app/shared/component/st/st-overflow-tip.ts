import {NgZone} from "@angular/core";

/**
 * A cell holds the lines its row has (one, in a compact table); what does not fit ends in an ellipsis. Resting the pointer on such a
 * cell shows all of it in a floating card. One card and one listener serve the whole table: a
 * tooltip per cell would be thousands of them. A cell that shows all of its text shows no card.
 * Held by the table itself (a host directive would stand between the cells and the `st` they inject).
 */
export class STOverflowTip {
    private static readonly DELAY = 200;
    // truncating boxes inside a cell: st's own wrapper (a fixed cell does not clip itself) and the tags
    private static readonly INNER = "st-td, .erupt-cell-text, .erupt-choice-tag, .e-tag, .text-truncate";

    private tip?: HTMLElement;
    private cell?: HTMLElement;
    // two timers: moving on inside a cell (onto its text, its tag) must not put off the card that is about to show
    private showing?: ReturnType<typeof setTimeout>;
    private hiding?: ReturnType<typeof setTimeout>;

    private readonly over = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (this.tip?.contains(target)) return clearTimeout(this.hiding);
        const cell = target.closest?.("td, th") as HTMLElement;
        if (cell && cell === this.cell) return clearTimeout(this.hiding);
        this.hide();
        if (!cell || !this.host.contains(cell) || !STOverflowTip.cut(cell)) return;
        this.cell = cell;
        this.showing = setTimeout(() => this.show(cell), STOverflowTip.DELAY);
    };
    // leaving for the card keeps it: its text can be scrolled and selected
    private readonly out = () => {
        clearTimeout(this.hiding);
        this.hiding = setTimeout(this.hide, 120);
    };
    private readonly hide = () => {
        clearTimeout(this.showing);
        clearTimeout(this.hiding);
        this.cell = undefined;
        this.tip?.remove();
        this.tip = undefined;
    };
    private readonly scrolled = (e: Event) => {
        if (!this.tip?.contains(e.target as Node)) this.hide();
    };

    constructor(private host: HTMLElement, private doc: Document, zone: NgZone) {
        zone.runOutsideAngular(() => {
            this.host.addEventListener("mouseover", this.over);
            this.host.addEventListener("mouseleave", this.out);
            this.host.addEventListener("mousedown", this.hide);
            this.doc.addEventListener("scroll", this.scrolled, true);
        });
    }

    private static cut(cell: HTMLElement): boolean {
        if (!cell.innerText.trim()) return false;
        // a cell that does not clip (a fixed one: its shadow lies outside of it) is not asked, its boxes are
        const boxes = Array.from(cell.querySelectorAll<HTMLElement>(STOverflowTip.INNER));
        if (getComputedStyle(cell).overflowX !== "visible") boxes.push(cell);
        // (a taller row cuts after its last line, not at its right edge)
        return boxes.some(it => it.scrollHeight > it.clientHeight + 1 || STOverflowTip.wider(it));
    }

    // scrollWidth is a whole number: text half a pixel too wide already ends in an ellipsis while the two numbers
    // are equal. So the text itself is measured, against the room the box has for it.
    private static wider(box: HTMLElement): boolean {
        if (box.scrollWidth > box.clientWidth) return true;
        const style = getComputedStyle(box);
        // only a box that lays its text out itself: around a block the range is as wide as that block, not as its text
        if (style.overflowX === "visible" || Array.from(box.children).some(it => !getComputedStyle(it).display.startsWith("inline"))) return false;
        const range = box.ownerDocument.createRange();
        range.selectNodeContents(box);
        const room = box.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
            - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
        return range.getBoundingClientRect().width > room + 0.05;
    }

    private show(cell: HTMLElement): void {
        if (!cell.isConnected) return this.hide();
        const tip = this.tip = this.doc.createElement("div");
        tip.className = "st-overflow-tip";
        tip.textContent = cell.innerText.trim();
        tip.addEventListener("mouseenter", () => clearTimeout(this.hiding));
        tip.addEventListener("mouseleave", this.out);
        this.doc.body.appendChild(tip);
        // under the cell, above it when there is no room below; kept inside the window
        const at = cell.getBoundingClientRect(), box = tip.getBoundingClientRect();
        const view = this.doc.documentElement;
        const below = at.bottom + 4 + box.height <= view.clientHeight || at.top < box.height + 4;
        tip.style.top = Math.max(4, below ? at.bottom + 4 : at.top - box.height - 4) + "px";
        tip.style.left = Math.max(4, Math.min(at.left, view.clientWidth - box.width - 4)) + "px";
    }

    destroy(): void {
        this.hide();
        this.host.removeEventListener("mouseover", this.over);
        this.host.removeEventListener("mouseleave", this.out);
        this.host.removeEventListener("mousedown", this.hide);
        this.doc.removeEventListener("scroll", this.scrolled, true);
    }
}
