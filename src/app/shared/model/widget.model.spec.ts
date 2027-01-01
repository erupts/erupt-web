import {makeWay} from "./widget.model";

describe("makeWay", () => {
    const box = (id: string, x: number, y: number, cols: number, rows: number) => ({id, x, y, cols, rows});

    it("moves what is in the way of a grown tile down, and what is in the way of that", () => {
        const placed = makeWay(box("a", 0, 0, 8, 5), [box("under", 0, 7, 24, 2), box("table", 0, 2, 12, 5), box("beside", 6, 0, 6, 2), box("free", 12, 0, 6, 2)]);
        expect(Object.fromEntries(placed.map(it => [it.id, it.y]))).toEqual({a: 0, beside: 5, free: 0, table: 7, under: 12});
    });

    it("leaves tiles that only touch where they are", () => {
        const others = [box("right", 8, 0, 8, 5), box("below", 0, 5, 24, 2)];
        expect(makeWay(box("a", 0, 0, 8, 5), others)).toEqual([box("a", 0, 0, 8, 5), ...others]);
    });
});
