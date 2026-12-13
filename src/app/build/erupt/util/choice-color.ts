// A colour from an @VL, safe to put in a style attribute written as markup: a hex value, a name,
// or an rgb()/hsl() call. Anything else (a stray quote or semicolon) is dropped.
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]+|(rgb|rgba|hsl|hsla)\([\d\s.,%/]+\))$/i;

export function safeColor(color: string): string {
    return color && SAFE_COLOR.test(color.trim()) ? color.trim() : null;
}

function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]));
}

// a choice's label as the list shows it: a tinted pill when it has a colour, plain text when not
export function choiceTagHtml(label: string, color: string): string {
    const c = safeColor(color);
    const text = escapeHtml(label ?? "");
    if (c) return `<span class="erupt-choice-tag" style="--c:${c}">${text}</span>`;
    return text;
}
