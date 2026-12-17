import { GROUP_ID } from "@app/core/groups/group-fixtures";
import {
    clampPage,
    needsNormalizing,
    parseHogar,
    parseInvestmentDetailParams,
    parseInvestmentListParams,
    parseLoanListParams,
    serializeInvestmentDetailParams,
    serializeInvestmentListParams,
    serializeLoanListParams,
} from "./loans-investments-params";

const source = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

describe("parámetros de URL (R1)", () => {
    it.each([
        [{}, { state: "activos", participation: "todos", page: 1 }],
        [
            { estado: "pagados", participacion: "preste", pagina: "3" },
            { state: "pagados", participation: "preste", page: 3 },
        ],
        [
            { estado: "todos", participacion: "me-prestaron" },
            { state: "todos", participation: "me-prestaron", page: 1 },
        ],
        [
            { estado: "zzz", participacion: "x", pagina: "-3" },
            { state: "activos", participation: "todos", page: 1 },
        ],
        [
            { estado: "toString", pagina: "0" },
            { state: "activos", participation: "todos", page: 1 },
        ],
        [{ pagina: "abc" }, { state: "activos", participation: "todos", page: 1 }],
    ])("lista de préstamos %j", (values, expected) => {
        expect(parseLoanListParams(source(values))).toEqual(expected);
    });

    it("serializa solo lo que difiere del valor por omisión", () => {
        expect(serializeLoanListParams({ state: "activos", participation: "todos", page: 1 })).toEqual({
            estado: null,
            participacion: null,
            pagina: null,
        });
        expect(serializeLoanListParams({ state: "todos", participation: "preste", page: 2 })).toEqual({
            estado: "todos",
            participacion: "preste",
            pagina: "2",
        });
    });

    it("inversiones: página y vista", () => {
        expect(parseInvestmentListParams(source({ pagina: "2" }))).toEqual({ page: 2 });
        expect(parseInvestmentListParams(source({ pagina: "-1" }))).toEqual({ page: 1 });
        expect(serializeInvestmentListParams({ page: 1 })).toEqual({ pagina: null });
        expect(parseInvestmentDetailParams(source({ vista: "rendimientos", pagina: "2" }))).toEqual({
            view: "rendimientos",
            page: 2,
        });
        expect(parseInvestmentDetailParams(source({ vista: "otra" }))).toEqual({ view: "aportes", page: 1 });
        expect(serializeInvestmentDetailParams({ view: "aportes", page: 1 })).toEqual({ vista: null, pagina: null });
        expect(serializeInvestmentDetailParams({ view: "rendimientos", page: 3 })).toEqual({
            vista: "rendimientos",
            pagina: "3",
        });
    });

    it("hogar solo si es UUID", () => {
        expect(parseHogar(source({ hogar: GROUP_ID }))).toBe(GROUP_ID);
        expect(parseHogar(source({ hogar: "basura" }))).toBeNull();
        expect(parseHogar(source({}))).toBeNull();
    });

    it("detecta valores inválidos o redundantes que hay que limpiar", () => {
        const serialized = serializeLoanListParams(parseLoanListParams(source({ estado: "zzz", pagina: "-3" })));
        expect(needsNormalizing(source({ estado: "zzz", pagina: "-3" }), serialized)).toBe(true);
        expect(needsNormalizing(source({ pagina: "1" }), serialized)).toBe(true);
        expect(needsNormalizing(source({}), serialized)).toBe(false);
    });

    it("recorta la página al total", () => {
        expect(clampPage(5, 2)).toBe(2);
        expect(clampPage(1, 0)).toBe(1);
        expect(clampPage(2, 3)).toBe(2);
    });
});
