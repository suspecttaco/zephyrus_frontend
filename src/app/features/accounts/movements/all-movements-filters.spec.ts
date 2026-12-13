import {
    cleanSearch,
    countHiddenGlobalFilters,
    EMPTY_GLOBAL_FILTERS,
    globalKey,
    hasActiveGlobalFilters,
    lastReachablePage,
    MAX_PAGE,
    normalizeSelection,
    parseGlobalFilters,
    serializeGlobalFilters,
    toGlobalQuery,
    type GlobalFilters,
} from "./all-movements-filters";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const TZ = "America/Mexico_City";

const params = (query: string) => new URLSearchParams(query);
const filters = (patch: Partial<GlobalFilters> = {}): GlobalFilters => ({ ...EMPTY_GLOBAL_FILTERS, ...patch });
const ids = (count: number) =>
    Array.from({ length: count }, (_, i) => `${String(i).padStart(8, "0")}-0000-4000-8000-000000000000`);

describe("parseGlobalFilters", () => {
    it("sin parámetros devuelve los filtros vacíos", () => {
        expect(parseGlobalFilters(params(""), null)).toEqual(EMPTY_GLOBAL_FILTERS);
    });

    it("lee tipo, categoría, fechas, cuentas, búsqueda y página", () => {
        const parsed = parseGlobalFilters(
            params(`tipo=EGRESO&categoria=RENT&desde=2026-12-01&hasta=2026-12-31&cuentas=${A},${B}&q=renta&pagina=3`),
            null,
        );
        expect(parsed).toEqual({
            type: "EXPENSE",
            category: "RENT",
            from: "2026-12-01",
            to: "2026-12-31",
            accounts: [A, B],
            q: "renta",
            page: 3,
        });
    });

    it.each(["0", "abc", "1.5", "-2", ""])("ignora `pagina=%s`", (value) => {
        expect(parseGlobalFilters(params(`pagina=${value}`), null).page).toBe(1);
    });

    it("ignora tipo, categoría y fechas inválidos y la categoría con transferencias", () => {
        const parsed = parseGlobalFilters(params("tipo=XX&categoria=NADA&desde=2026-13-40&hasta=hoy"), null);
        expect(parsed).toEqual(EMPTY_GLOBAL_FILTERS);
        expect(parseGlobalFilters(params("tipo=TRANSFERENCIA&categoria=RENT"), null).category).toBe("");
    });

    it("descarta ids mal formados y repetidos", () => {
        expect(parseGlobalFilters(params(`cuentas=${A},no-es-id,${A},${B}`), null).accounts).toEqual([A, B]);
    });

    it("con las cuentas del usuario descarta las ajenas", () => {
        const parsed = parseGlobalFilters(params(`cuentas=${A},${C}`), new Set([A, B]));
        expect(parsed.accounts).toEqual([A]);
    });

    it("con todas las cuentas marcadas equivale a ninguna", () => {
        expect(parseGlobalFilters(params(`cuentas=${A},${B}`), new Set([A, B])).accounts).toEqual([]);
    });

    it("recorta la búsqueda y descarta la que trae caracteres de control", () => {
        expect(parseGlobalFilters(params("q=%20%20súper%20%20"), null).q).toBe("súper");
        expect(parseGlobalFilters(params("q=a%00b"), null).q).toBe("");
        expect(parseGlobalFilters(params(`q=${"x".repeat(150)}`), null).q).toHaveLength(100);
    });
});

describe("serializeGlobalFilters", () => {
    it("omite los vacíos y `pagina=1`", () => {
        expect(serializeGlobalFilters(EMPTY_GLOBAL_FILTERS)).toEqual({
            tipo: null,
            categoria: null,
            desde: null,
            hasta: null,
            pagina: null,
            cuentas: null,
            q: null,
        });
    });

    it("escribe cada filtro con su nombre en español", () => {
        expect(
            serializeGlobalFilters(
                filters({
                    type: "INCOME",
                    category: "RENT",
                    from: "2026-12-01",
                    to: "2026-12-31",
                    accounts: [A, B],
                    q: "x",
                    page: 2,
                }),
            ),
        ).toEqual({
            tipo: "INGRESO",
            categoria: "RENT",
            desde: "2026-12-01",
            hasta: "2026-12-31",
            pagina: "2",
            cuentas: `${A},${B}`,
            q: "x",
        });
    });

    it("parse y serialize son inversos", () => {
        const original = filters({ type: "EXPENSE", accounts: [A], q: "luz", page: 4, from: "2026-12-01" });
        const query = new URLSearchParams(
            Object.entries(serializeGlobalFilters(original)).flatMap(([key, value]) =>
                value === null ? [] : [[key, value]],
            ),
        );
        expect(parseGlobalFilters(query, null)).toEqual(original);
    });
});

describe("hasActiveGlobalFilters y countHiddenGlobalFilters", () => {
    it("sin filtros no hay activos ni ocultos", () => {
        expect(hasActiveGlobalFilters(EMPTY_GLOBAL_FILTERS)).toBe(false);
        expect(countHiddenGlobalFilters(EMPTY_GLOBAL_FILTERS)).toBe(0);
    });

    it("la búsqueda y las cuentas cuentan como filtros; solo las cuentas van en «Más filtros»", () => {
        expect(hasActiveGlobalFilters(filters({ q: "x" }))).toBe(true);
        expect(hasActiveGlobalFilters(filters({ accounts: [A] }))).toBe(true);
        expect(countHiddenGlobalFilters(filters({ q: "x" }))).toBe(0);
        expect(countHiddenGlobalFilters(filters({ accounts: [A, B], category: "RENT", from: "2026-12-01" }))).toBe(3);
    });
});

describe("toGlobalQuery", () => {
    it("siempre manda page, limit=20 e includeTotals=true", () => {
        expect(toGlobalQuery(EMPTY_GLOBAL_FILTERS, TZ)).toEqual({ page: 1, limit: 20, includeTotals: "true" });
    });

    it("manda tipo, categoría y la página pedida", () => {
        expect(toGlobalQuery(filters({ type: "EXPENSE", category: "RENT", page: 3 }), TZ)).toEqual({
            page: 3,
            limit: 20,
            includeTotals: "true",
            type: "EXPENSE",
            category: "RENT",
        });
    });

    it("convierte `desde` y `hasta` a instantes con zona; `hasta` es exclusivo (día siguiente)", () => {
        const query = toGlobalQuery(filters({ from: "2026-12-01", to: "2026-12-31" }), TZ);
        expect(query.from).toBe("2026-12-01T00:00:00-06:00");
        expect(query.to).toBe("2027-01-01T00:00:00-06:00");
    });

    it("fin de mes y de año cruzan correctamente", () => {
        expect(toGlobalQuery(filters({ to: "2026-02-28" }), TZ).to).toBe("2026-03-01T00:00:00-06:00");
        expect(toGlobalQuery(filters({ to: "2026-12-31" }), TZ).to).toBe("2027-01-01T00:00:00-06:00");
    });

    it("`accountIds` va separado por comas solo con selección parcial", () => {
        expect(toGlobalQuery(filters({ accounts: [A] }), TZ, 3).accountIds).toBe(A);
        expect(toGlobalQuery(filters({ accounts: [A, B] }), TZ, 3).accountIds).toBe(`${A},${B}`);
    });

    it("con todas las cuentas o ninguna no manda `accountIds`", () => {
        expect(toGlobalQuery(filters({ accounts: [A, B] }), TZ, 2)).not.toHaveProperty("accountIds");
        expect(toGlobalQuery(filters({ accounts: [] }), TZ, 2)).not.toHaveProperty("accountIds");
    });

    it("manda 20 ids como máximo", () => {
        const twenty = ids(20);
        expect(toGlobalQuery(filters({ accounts: twenty }), TZ, 25).accountIds?.split(",")).toHaveLength(20);
        expect(toGlobalQuery(filters({ accounts: ids(25) }), TZ, 40).accountIds?.split(",")).toHaveLength(20);
    });

    it("la búsqueda va recortada; vacía o solo espacios no se manda y se corta a 100", () => {
        expect(toGlobalQuery(filters({ q: "  súper  " }), TZ).q).toBe("súper");
        expect(toGlobalQuery(filters({ q: "" }), TZ)).not.toHaveProperty("q");
        expect(toGlobalQuery(filters({ q: "   " }), TZ)).not.toHaveProperty("q");
        expect(toGlobalQuery(filters({ q: "x".repeat(101) }), TZ).q).toHaveLength(100);
        expect(toGlobalQuery(filters({ q: "a\tb" }), TZ)).not.toHaveProperty("q");
    });
});

describe("cleanSearch, normalizeSelection, globalKey, lastReachablePage", () => {
    it("cleanSearch recorta y limita", () => {
        expect(cleanSearch("  hola  ")).toBe("hola");
        expect(cleanSearch(null)).toBe("");
        expect(cleanSearch(`${"a".repeat(99)} ${"b".repeat(10)}`)).toHaveLength(99);
    });

    it("normalizeSelection quita repetidos, limita a 20 y vacía si están todas", () => {
        expect(normalizeSelection([A, A, B], null)).toEqual([A, B]);
        expect(normalizeSelection([A, B], 2)).toEqual([]);
        expect(normalizeSelection([A], 2)).toEqual([A]);
        expect(normalizeSelection(ids(30), 50)).toHaveLength(20);
    });

    it("globalKey no depende de la página y sí de los filtros", () => {
        expect(globalKey(filters({ page: 1, type: "INCOME" }))).toBe(globalKey(filters({ page: 5, type: "INCOME" })));
        expect(globalKey(filters({ type: "INCOME" }))).not.toBe(globalKey(filters({ type: "EXPENSE" })));
        expect(globalKey(filters({ q: "a" }))).not.toBe(globalKey(filters()));
    });

    it("la última página alcanzable es 1001 y nunca menos de 1", () => {
        expect(MAX_PAGE).toBe(1001);
        expect(lastReachablePage(3)).toBe(3);
        expect(lastReachablePage(1500)).toBe(1001);
        expect(lastReachablePage(0)).toBe(1);
    });
});
