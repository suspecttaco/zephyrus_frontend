import { ANA_ID, GROUP_ID } from "@app/core/groups/group-fixtures";
import {
    clampPage,
    parseFormParams,
    parseHogar,
    parseListParams,
    PARTICIPATION_ROLE,
    serializeListParams,
    STATE_STATUS,
} from "./debts-params";

const source = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

describe("parseListParams", () => {
    it.each([
        [{}, { state: "todas", participation: "todas", page: 1 }],
        [{ estado: "activas" }, { state: "activas", participation: "todas", page: 1 }],
        [
            { estado: "disputa", participacion: "debo", pagina: "3" },
            { state: "disputa", participation: "debo", page: 3 },
        ],
        [
            { estado: "cobradas", participacion: "cobro" },
            { state: "cobradas", participation: "cobro", page: 1 },
        ],
        [{ estado: "anuladas" }, { state: "anuladas", participation: "todas", page: 1 }],
        [
            { estado: "ACTIVE", participacion: "otra", pagina: "0" },
            { state: "todas", participation: "todas", page: 1 },
        ],
        [
            { estado: "", participacion: "", pagina: "" },
            { state: "todas", participation: "todas", page: 1 },
        ],
        [{ pagina: "-2" }, { state: "todas", participation: "todas", page: 1 }],
        [{ pagina: "1.5" }, { state: "todas", participation: "todas", page: 1 }],
        [{ pagina: "10000" }, { state: "todas", participation: "todas", page: 1 }],
        [{ estado: "constructor" }, { state: "todas", participation: "todas", page: 1 }],
    ])("%j", (values, expected) => {
        expect(parseListParams(source(values))).toEqual(expected);
    });

    it("serializa solo lo que no es el valor por omisión", () => {
        expect(serializeListParams({ state: "todas", participation: "todas", page: 1 })).toEqual({
            estado: null,
            participacion: null,
            pagina: null,
        });
        expect(serializeListParams({ state: "disputa", participation: "cobro", page: 2 })).toEqual({
            estado: "disputa",
            participacion: "cobro",
            pagina: "2",
        });
    });

    it("los filtros se traducen al estado y al rol del servidor", () => {
        expect(STATE_STATUS).toEqual({
            todas: null,
            activas: "ACTIVE",
            disputa: "DISPUTED",
            cobradas: "SETTLED",
            anuladas: "CANCELLED",
        });
        expect(PARTICIPATION_ROLE).toEqual({ todas: null, debo: "deudor", cobro: "acreedor" });
    });
});

describe("parseFormParams y parseHogar", () => {
    it("acepta gasto y deudor UUID y descarta lo demás", () => {
        expect(parseFormParams(source({ gasto: GROUP_ID, deudor: ANA_ID }))).toEqual({
            expenseId: GROUP_ID,
            debtorId: ANA_ID,
        });
        expect(parseFormParams(source({ gasto: "abc", deudor: "" }))).toEqual({ expenseId: null, debtorId: null });
        expect(parseFormParams(source({}))).toEqual({ expenseId: null, debtorId: null });
    });

    it("hogar solo si es UUID", () => {
        expect(parseHogar(source({ hogar: GROUP_ID }))).toBe(GROUP_ID);
        expect(parseHogar(source({ hogar: "nope" }))).toBeNull();
        expect(parseHogar(source({}))).toBeNull();
    });
});

describe("clampPage", () => {
    it.each([
        [5, 3, 3],
        [2, 3, 2],
        [4, 0, 1],
        [1, 1, 1],
    ])("página %i de %i → %i", (page, total, expected) => {
        expect(clampPage(page, total)).toBe(expected);
    });
});
