import {Directive, ElementRef, HostListener, Input} from '@angular/core';

// Material-style press ripple. On the host itself, or, with `rippleTarget`, on
// whichever descendant matching that selector was pressed: one delegated
// listener covers rows rendered (or re-rendered) at any time, e.g. the menu.
// The wave starts at the pointer, grows to cover the farthest corner and fades
// out; it lives in a clipping layer of its own (span.ripple-host), so the
// target keeps its overflow and no layout is touched.
@Directive({
    standalone: false,
    selector: '[ripper]'
})
export class RipperDirective {

    // the wave color; empty = the theme color (skins recolor span.ripple)
    @Input() color: string;

    // CSS selector of the descendants that ripple; empty = the host
    @Input() rippleTarget: string;

    constructor(private el: ElementRef<HTMLElement>) {
    }

    @HostListener('pointerdown', ['$event'])
    onPress(e: PointerEvent) {
        // primary button / touch / pen only
        if (e.button !== 0) return;
        const target = this.rippleTarget
            ? (e.target as HTMLElement).closest<HTMLElement>(this.rippleTarget)
            : this.el.nativeElement;
        if (!target || !this.el.nativeElement.contains(target)) return;
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

        const rect = target.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        // radius reaching the farthest corner, so the wave always fills the row
        const r = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));

        let host = target.querySelector<HTMLElement>(":scope > .ripple-host");
        if (!host) {
            host = document.createElement("span");
            host.className = "ripple-host";
            if (getComputedStyle(target).position === "static") {
                target.style.position = "relative";
            }
            target.appendChild(host);
        }
        const wave = document.createElement("span");
        wave.className = "ripple";
        Object.assign(wave.style, {
            left: x - r + "px",
            top: y - r + "px",
            width: r * 2 + "px",
            height: r * 2 + "px"
        });
        if (this.color) {
            wave.style.background = this.color;
        }
        host.appendChild(wave);

        // grow while pressed, fade once released (or right away on a quick tap)
        const grow = wave.animate([{transform: "scale(0)"}, {transform: "scale(1)"}],
            {duration: 420, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards"});
        const ends = ["pointerup", "pointerleave", "pointercancel"];
        const release = () => {
            ends.forEach(t => target.removeEventListener(t, release));
            grow.finished
                .then(() => wave.animate([{opacity: getComputedStyle(wave).opacity}, {opacity: 0}],
                    {duration: 300, easing: "ease-out", fill: "forwards"}).finished)
                .catch(() => null)
                .then(() => wave.remove());
        };
        ends.forEach(t => target.addEventListener(t, release));
    }

}
