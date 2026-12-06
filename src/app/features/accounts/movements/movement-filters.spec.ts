import {
    clampPage,
    countHiddenFilters,
    EMPTY_FILTERS,
    hasActiveFilters,
    parseFilters,
    rangeError,
    serializeFilters,
    toApiQuery,
} from "./movement-filters";

const MEXICO = "America/Mexico_City";
const params = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

describe("parseFilters", () => {
    it("sin parámetros devuelve los filtros vacíos en la página 1", () => {
        expect(parseFilters(params({}))).toEqual(EMPTY_FILTERS);
    });

    it("lee tipo, categoría, fechas y página válidos", () => {
        expect(
            parseFilters(
                params({ tipo: "EGRESO", categoria: "RENT", desde: "2026-12-01", hasta: "2026-12-06", pagina: "3" }),
            ),
        ).toEqual({ type: "EXPENSE", category: "RENT", from: "2026-12-01", to: "2026-12-06", page: 3 });
    });

    it.each([
        [{ tipo: "OTRO" }, "type", ""],
        [{ tipo: "EXPENSE" }, "type", ""],
        [{ categoria: "FOO" }, "category", ""],
        [{ desde: "2026-02-30" }, "from", ""],
        [{ hasta: "ayer" }, "to", ""],
        [{ pagina: "0" }, "page", 1],
        [{ pagina: "abc" }, "page", 1],
        [{ pagina: "1.5" }, "page", 1],
        [{ pagina: "-2" }, "page", 1],
    ] as const)("ignora el valor inválido %j", (values, key, expected) => {
        expect(parseFilters(params(values))[key]).toBe(expected);
    });

    it("con tipo transferencia descarta la categoría", () => {
        expect(parseFilters(params({ tipo: "TRANSFERENCIA", categoria: "RENT" })).category).toBe("");
    });
});

describe("serializeFilters", () => {
    it("omite lo vacío (null quita el parámetro) y la página 1", () => {
        expect(serializeFilters(EMPTY_FILTERS)).toEqual({
            tipo: null,
            categoria: null,
            desde: null,
            hasta: null,
            pagina: null,
        });
    });

    it("escribe todo lo activo", () => {
        expect(
            serializeFilters({ type: "TRANSFER", category: "", from: "2026-12-01", to: "2026-12-06", page: 2 }),
        ).toEqual({ tipo: "TRANSFERENCIA", categoria: null, desde: "2026-12-01", hasta: "2026-12-06", pagina: "2" });
    });

    it("ida y vuelta con parseFilters", () => {
        const filters = { type: "EXPENSE", category: "RENT", from: "2026-12-01", to: "2026-12-06", page: 4 } as const;
        const serialized = serializeFilters(filters);
        expect(parseFilters({ get: (name) => serialized[name] ?? null })).toEqual(filters);
    });
});

describe("toApiQuery", () => {
    it("sin filtros pide solo página y límite", () => {
        expect(toApiQuery(EMPTY_FILTERS, MEXICO)).toEqual({ page: 1, limit: 20 });
    });

    it("un filtro", () => {
        expect(toApiQuery({ ...EMPTY_FILTERS, type: "INCOME", page: 2 }, MEXICO)).toEqual({
            page: 2,
            limit: 20,
            type: "INCOME",
        });
    });

    it("varios filtros: «hasta» es exclusivo, así que viaja el inicio del día siguiente", () => {
        expect(
            toApiQuery({ type: "EXPENSE", category: "RENT", from: "2026-12-01", to: "2026-12-06", page: 1 }, MEXICO),
        ).toEqual({
            page: 1,
            limit: 20,
            type: "EXPENSE",
            category: "RENT",
            from: "2026-12-01T00:00:00-06:00",
            to: "2026-12-07T00:00:00-06:00",
        });
    });

    it.each([
        ["2026-12-31", "2027-01-01T00:00:00-06:00"],
        ["2026-02-28", "2026-03-01T00:00:00-06:00"],
        ["2028-02-28", "2028-02-29T00:00:00-06:00"],
        ["2026-11-30", "2026-12-01T00:00:00-06:00"],
    ])("hasta %s suma el día correctamente → %s", (to, expected) => {
        expect(toApiQuery({ ...EMPTY_FILTERS, to }, MEXICO).to).toBe(expected);
    });

    it("no manda fechas vacías", () => {
        const query = toApiQuery({ ...EMPTY_FILTERS, from: "2026-12-01" }, MEXICO);
        expect("to" in query).toBe(false);
        expect("type" in query).toBe(false);
        expect("category" in query).toBe(false);
    });
});

describe("rangeError, hasActiveFilters y contadores", () => {
    it("un rango invertido da el mensaje y uno válido no", () => {
        expect(rangeError({ ...EMPTY_FILTERS, from: "2026-12-06", to: "2026-12-01" })).toBe(
            "La fecha inicial no puede ser posterior a la final.",
        );
        expect(rangeError({ ...EMPTY_FILTERS, from: "2026-12-06", to: "2026-12-06" })).toBeNull();
        expect(rangeError({ ...EMPTY_FILTERS, from: "2026-12-06" })).toBeNull();
    });

    it("la página sola no cuenta como filtro activo", () => {
        expect(hasActiveFilters({ ...EMPTY_FILTERS, page: 3 })).toBe(false);
        expect(hasActiveFilters({ ...EMPTY_FILTERS, type: "INCOME" })).toBe(true);
    });

    it("los filtros ocultos cuentan categoría y fechas, no el tipo", () => {
        expect(countHiddenFilters({ type: "INCOME", category: "RENT", from: "2026-12-01", to: "", page: 1 })).toBe(2);
        expect(countHiddenFilters({ ...EMPTY_FILTERS, type: "EXPENSE" })).toBe(0);
    });
});

describe("clampPage", () => {
    it("lleva una página fuera de rango a la última y respeta las válidas", () => {
        expect(clampPage({ ...EMPTY_FILTERS, page: 99 }, { totalPages: 3 })).toBe(3);
        expect(clampPage({ ...EMPTY_FILTERS, page: 2 }, { totalPages: 3 })).toBe(2);
        expect(clampPage({ ...EMPTY_FILTERS, page: 5 }, { totalPages: 0 })).toBe(1);
    });
});
