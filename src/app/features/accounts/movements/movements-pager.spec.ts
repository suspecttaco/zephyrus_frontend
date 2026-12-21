import { pagerItems } from "./movements-pager";

describe("pagerItems", () => {
    it.each([
        [1, 1, [1]],
        [1, 3, [1, 2, 3]],
        [4, 7, [1, 2, 3, 4, 5, 6, 7]],
        [1, 20, [1, 2, 3, 4, 5, "gap-end", 20]],
        [4, 20, [1, 2, 3, 4, 5, "gap-end", 20]],
        [10, 20, [1, "gap-start", 9, 10, 11, "gap-end", 20]],
        [17, 20, [1, "gap-start", 16, 17, 18, 19, 20]],
        [20, 20, [1, "gap-start", 16, 17, 18, 19, 20]],
        [99, 20, [1, "gap-start", 16, 17, 18, 19, 20]],
    ])("página %i de %i", (current, total, expected) => {
        expect(pagerItems(current, total)).toEqual(expected);
    });

    it("sin páginas no devuelve nada", () => {
        expect(pagerItems(1, 0)).toEqual([]);
    });
});
