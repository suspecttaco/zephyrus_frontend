import {
    clampPage,
    compradoOf,
    needsNormalizing,
    parseItemParams,
    parseListParams,
    serializeItemParams,
    serializeListParams,
} from "./shopping-params";

const source = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

describe("shopping-params (R1)", () => {
    it.each([
        [{}, { status: null, page: 1 }],
        [{ estado: "OPEN" }, { status: "OPEN", page: 1 }],
        [
            { estado: "PURCHASED", pagina: "3" },
            { status: "PURCHASED", page: 3 },
        ],
        [{ estado: "CANCELLED" }, { status: "CANCELLED", page: 1 }],
        [{ estado: "open" }, { status: null, page: 1 }],
        [
            { estado: "x", pagina: "0" },
            { status: null, page: 1 },
        ],
        [{ pagina: "-2" }, { status: null, page: 1 }],
        [{ pagina: "abc" }, { status: null, page: 1 }],
        [{ pagina: "99999" }, { status: null, page: 1 }],
    ] as const)("parseListParams %j", (values, expected) => {
        expect(parseListParams(source(values))).toEqual(expected);
    });

    it.each([
        [
            { status: null, page: 1 },
            { estado: null, pagina: null },
        ],
        [
            { status: "OPEN", page: 1 },
            { estado: "OPEN", pagina: null },
        ],
        [
            { status: null, page: 4 },
            { estado: null, pagina: "4" },
        ],
    ] as const)("serializeListParams %j omite el valor por omisión", (params, expected) => {
        expect(serializeListParams(params)).toEqual(expected);
    });

    it.each([
        [{}, { view: "todos", page: 1 }],
        [{ ver: "pendientes" }, { view: "pendientes", page: 1 }],
        [
            { ver: "comprados", pagina: "2" },
            { view: "comprados", page: 2 },
        ],
        [{ ver: "todos" }, { view: "todos", page: 1 }],
        [
            { ver: "otros", pagina: "0" },
            { view: "todos", page: 1 },
        ],
    ] as const)("parseItemParams %j", (values, expected) => {
        expect(parseItemParams(source(values))).toEqual(expected);
    });

    it("serializeItemParams no escribe «todos» ni la página 1", () => {
        expect(serializeItemParams({ view: "todos", page: 1 })).toEqual({ ver: null, pagina: null });
        expect(serializeItemParams({ view: "pendientes", page: 2 })).toEqual({ ver: "pendientes", pagina: "2" });
    });

    it("compradoOf traduce el filtro al parámetro del servidor", () => {
        expect(compradoOf("todos")).toBeUndefined();
        expect(compradoOf("pendientes")).toBe(false);
        expect(compradoOf("comprados")).toBe(true);
    });

    it("clampPage y needsNormalizing", () => {
        expect(clampPage(5, 2)).toBe(2);
        expect(clampPage(3, 0)).toBe(1);
        expect(clampPage(1, 4)).toBe(1);
        expect(needsNormalizing(source({ estado: "x" }), { estado: null, pagina: null })).toBe(true);
        expect(needsNormalizing(source({}), { estado: null, pagina: null })).toBe(false);
    });
});
