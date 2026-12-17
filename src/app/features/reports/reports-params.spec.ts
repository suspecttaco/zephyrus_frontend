import {
    clampPage,
    needsNormalizing,
    parseBudgetListParams,
    parseCategoriaParam,
    parseCategoryParams,
    parseReportParams,
    serializeBudgetListParams,
    serializeCategoryParams,
    serializeReportParams,
} from "./reports-params";

const NOW = new Date("2026-12-15T18:00:00Z");
const source = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

describe("parseBudgetListParams", () => {
    it.each([
        [{}, { view: "month", month: "2026-12", page: 1 }],
        [{ mes: "2026-09" }, { view: "month", month: "2026-09", page: 1 }],
        [
            { mes: "todos", pagina: "3" },
            { view: "all", month: "2026-12", page: 3 },
        ],
        [
            { mes: "2026-09", pagina: "3" },
            { view: "month", month: "2026-09", page: 1 },
        ],
        [{ mes: "2026-13" }, { view: "month", month: "2026-12", page: 1 }],
        [{ mes: "basura" }, { view: "month", month: "2026-12", page: 1 }],
        [{ mes: "1990-01" }, { view: "month", month: "2021-12", page: 1 }],
        [{ mes: "2035-01" }, { view: "month", month: "2027-01", page: 1 }],
        [
            { mes: "todos", pagina: "0" },
            { view: "all", month: "2026-12", page: 1 },
        ],
        [
            { mes: "todos", pagina: "x" },
            { view: "all", month: "2026-12", page: 1 },
        ],
    ])("%j → %j", (values, expected) => {
        expect(parseBudgetListParams(source(values), NOW)).toEqual(expected);
    });

    it("serializa sin escribir los valores por omisión", () => {
        expect(serializeBudgetListParams({ view: "month", month: "2026-12", page: 1 }, NOW)).toEqual({
            mes: null,
            pagina: null,
        });
        expect(serializeBudgetListParams({ view: "month", month: "2026-09", page: 1 }, NOW)).toEqual({
            mes: "2026-09",
            pagina: null,
        });
        expect(serializeBudgetListParams({ view: "all", month: "2026-12", page: 1 }, NOW)).toEqual({
            mes: "todos",
            pagina: null,
        });
        expect(serializeBudgetListParams({ view: "all", month: "2026-12", page: 2 }, NOW)).toEqual({
            mes: "todos",
            pagina: "2",
        });
    });
});

describe("parseReportParams", () => {
    it.each([
        [{}, { view: "mensual", period: "mes", month: "2026-12" }],
        [
            { vista: "balance", periodo: "6m" },
            { view: "balance", period: "6m", month: "2026-12" },
        ],
        [
            { vista: "distribucion", mes: "2026-08" },
            { view: "distribucion", period: "mes", month: "2026-08" },
        ],
        [
            { periodo: "3m", mes: "2026-08" },
            { view: "mensual", period: "3m", month: "2026-12" },
        ],
        [
            { vista: "otra", periodo: "9m", mes: "x" },
            { view: "mensual", period: "mes", month: "2026-12" },
        ],
        [{ mes: "1900-01" }, { view: "mensual", period: "mes", month: "2021-12" }],
        [{ periodo: "mes" }, { view: "mensual", period: "mes", month: "2026-12" }],
    ])("%j → %j", (values, expected) => {
        expect(parseReportParams(source(values), NOW)).toEqual(expected);
    });

    it("serializa omitiendo vista mensual, periodo mes y el mes en curso", () => {
        expect(serializeReportParams({ view: "mensual", period: "mes", month: "2026-12" }, NOW)).toEqual({
            vista: null,
            periodo: null,
            mes: null,
        });
        expect(serializeReportParams({ view: "analitica", period: "12m", month: "2026-12" }, NOW)).toEqual({
            vista: "analitica",
            periodo: "12m",
            mes: null,
        });
        expect(serializeReportParams({ view: "balance", period: "mes", month: "2026-03" }, NOW)).toEqual({
            vista: "balance",
            periodo: null,
            mes: "2026-03",
        });
    });
});

describe("parseCategoryParams y utilidades", () => {
    it("recorta la búsqueda y valida la página", () => {
        expect(parseCategoryParams(source({ q: "  ali ", pagina: "2" }))).toEqual({ q: "ali", page: 2 });
        expect(parseCategoryParams(source({ q: "   ", pagina: "-1" }))).toEqual({ q: "", page: 1 });
        expect(serializeCategoryParams({ q: "", page: 1 })).toEqual({ q: null, pagina: null });
        expect(serializeCategoryParams({ q: "ali", page: 2 })).toEqual({ q: "ali", pagina: "2" });
    });

    it("categoria solo acepta un UUID", () => {
        const id = "c0000000-0000-4000-8000-000000000001";
        expect(parseCategoriaParam(source({ categoria: id }))).toBe(id);
        expect(parseCategoriaParam(source({ categoria: "abc" }))).toBeNull();
        expect(parseCategoriaParam(source({}))).toBeNull();
    });

    it("clampPage y needsNormalizing", () => {
        expect(clampPage(5, 2)).toBe(2);
        expect(clampPage(5, 0)).toBe(1);
        expect(needsNormalizing(source({ pagina: "1" }), { pagina: null })).toBe(true);
        expect(needsNormalizing(source({}), { pagina: null })).toBe(false);
    });
});
