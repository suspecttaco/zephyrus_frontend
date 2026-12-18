import { convertToParamMap } from "@angular/router";
import {
    AGGREGATE_BY_TYPE,
    clampPage,
    parseActivityParams,
    periodToFrom,
    serializeActivityParams,
} from "./activity-params";

const parse = (query: Record<string, string>) => parseActivityParams(convertToParamMap(query));

describe("parseActivityParams", () => {
    it.each([
        [{}, { type: "todos", period: "todo", page: 1 }],
        [{ tipo: "gastos" }, { type: "gastos", period: "todo", page: 1 }],
        [
            { tipo: "liquidaciones", periodo: "7d", pagina: "2" },
            { type: "liquidaciones", period: "7d", page: 2 },
        ],
        [
            { tipo: "deudas", periodo: "30d" },
            { type: "deudas", period: "30d", page: 1 },
        ],
        [{ tipo: "listas" }, { type: "listas", period: "todo", page: 1 }],
    ])("%j → %j", (query, expected) => {
        expect(parse(query)).toEqual(expected);
    });

    it.each([
        [{ tipo: "miembro" }, { type: "todos", period: "todo", page: 1 }],
        [{ tipo: "" }, { type: "todos", period: "todo", page: 1 }],
        [{ periodo: "90d" }, { type: "todos", period: "todo", page: 1 }],
        [{ periodo: "toString" }, { type: "todos", period: "todo", page: 1 }],
        [{ pagina: "0" }, { type: "todos", period: "todo", page: 1 }],
        [{ pagina: "x" }, { type: "todos", period: "todo", page: 1 }],
    ])("un valor inválido %j se normaliza", (query, expected) => {
        expect(parse(query)).toEqual(expected);
    });
});

describe("serializeActivityParams", () => {
    it("omite lo que vale lo de por omisión", () => {
        expect(serializeActivityParams({ type: "todos", period: "todo", page: 1 })).toEqual({
            tipo: null,
            periodo: null,
            pagina: null,
        });
        expect(serializeActivityParams({ type: "gastos", period: "30d", page: 4 })).toEqual({
            tipo: "gastos",
            periodo: "30d",
            pagina: "4",
        });
    });
});

describe("chips de préstamos e inversiones", () => {
    it.each([
        [{ tipo: "prestamos" }, { type: "prestamos", period: "todo", page: 1 }],
        [
            { tipo: "inversiones", periodo: "7d", pagina: "2" },
            { type: "inversiones", period: "7d", page: 2 },
        ],
        [{ tipo: "prestamo" }, { type: "todos", period: "todo", page: 1 }],
    ])("%j → %j", (query, expected) => {
        expect(parse(query)).toEqual(expected);
    });

    it("se serializan como cualquier otro tipo", () => {
        expect(serializeActivityParams({ type: "prestamos", period: "todo", page: 1 })).toEqual({
            tipo: "prestamos",
            periodo: null,
            pagina: null,
        });
        expect(serializeActivityParams({ type: "inversiones", period: "30d", page: 3 })).toEqual({
            tipo: "inversiones",
            periodo: "30d",
            pagina: "3",
        });
    });
});

describe("filtros de actividad", () => {
    it("cada chip se traduce al agregado que el servidor admite", () => {
        expect(AGGREGATE_BY_TYPE).toEqual({
            todos: null,
            gastos: "expense",
            liquidaciones: "settlement",
            deudas: "household_debt",
            listas: "shopping_list",
            prestamos: "loan",
            inversiones: "investment",
        });
    });

    it("periodToFrom resta los días al reloj y da ISO con zona", () => {
        const now = new Date("2026-12-15T18:00:00Z");
        expect(periodToFrom("todo", now)).toBeUndefined();
        expect(periodToFrom("7d", now)).toBe("2026-12-08T18:00:00.000Z");
        expect(periodToFrom("30d", now)).toBe("2026-11-15T18:00:00.000Z");
    });

    it("clampPage lleva una página fuera de rango a la última", () => {
        expect(clampPage(9, 3)).toBe(3);
        expect(clampPage(1, 0)).toBe(1);
    });
});
