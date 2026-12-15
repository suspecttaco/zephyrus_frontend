import { clampPage, parseGroupsParams, serializeGroupsParams } from "./groups-params";

const source = (value: string | null) => ({ get: () => value });

describe("parseGroupsParams", () => {
    it.each([
        ["3", 3],
        ["1", 1],
        ["9999", 9999],
        ["0", 1],
        ["-2", 1],
        ["abc", 1],
        ["2.5", 1],
        ["10000", 1],
        ["", 1],
        [null, 1],
    ] as const)("pagina=%s → %s", (value, expected) => {
        expect(parseGroupsParams(source(value)).page).toBe(expected);
    });
});

describe("serializeGroupsParams y clampPage", () => {
    it("la primera página no se escribe en la URL", () => {
        expect(serializeGroupsParams({ page: 1 })).toEqual({ pagina: null });
        expect(serializeGroupsParams({ page: 4 })).toEqual({ pagina: "4" });
    });

    it("clampPage lleva una página mayor a la última y respeta las listas vacías", () => {
        expect(clampPage(9, 3)).toBe(3);
        expect(clampPage(2, 3)).toBe(2);
        expect(clampPage(5, 0)).toBe(1);
    });
});
