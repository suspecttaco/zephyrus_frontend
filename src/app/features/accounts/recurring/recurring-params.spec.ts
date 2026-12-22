import {
    clampPage,
    confirmReturn,
    isPaymentId,
    parseConfirmParams,
    parseRecurringParams,
    serializeRecurringParams,
} from "./recurring-params";

const TODAY = "2026-12-14";
const ACCOUNT = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c21";
const source = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });
const parse = (values: Record<string, string>) => parseRecurringParams(source(values), TODAY);

describe("parseRecurringParams", () => {
    it("sin parámetros rigen los valores por omisión", () => {
        expect(parse({})).toEqual({
            view: "pagos",
            month: "",
            status: "todos",
            page: 1,
            frequency: "",
            accountId: "",
            category: "",
            sort: "nombre",
        });
    });

    it("acepta cada parámetro válido", () => {
        expect(
            parse({
                vista: "calendario",
                mes: "2027-02",
                estado: "pendientes",
                pagina: "3",
                frecuencia: "YEARLY",
                cuenta: ACCOUNT,
                categoria: "RENT",
                orden: "monto",
            }),
        ).toEqual({
            view: "calendario",
            month: "2027-02",
            status: "pendientes",
            page: 3,
            frequency: "YEARLY",
            accountId: ACCOUNT,
            category: "RENT",
            sort: "monto",
        });
    });

    it.each([
        ["vista", "otra"],
        ["mes", "2026-13"],
        ["mes", "2028-06"],
        ["mes", "2024-01"],
        ["mes", "dic"],
        ["estado", "nada"],
        ["pagina", "0"],
        ["pagina", "-2"],
        ["pagina", "x"],
        ["frecuencia", "DAILY"],
        ["cuenta", "no-uuid"],
        ["categoria", "NADA"],
        ["orden", "azar"],
        ["mes", ""],
    ])("un %s inválido (%s) se ignora sin error", (name, value) => {
        expect(parse({ [name]: value })).toEqual(parse({}));
    });

    it("el mes actual se normaliza a vacío para que «Este mes» limpie el parámetro", () => {
        expect(parse({ mes: "2026-12" }).month).toBe("");
        expect(parse({ mes: "2027-12" }).month).toBe("2027-12");
        expect(parse({ mes: "2025-12" }).month).toBe("2025-12");
    });
});

describe("serializeRecurringParams", () => {
    it("omite los valores por omisión", () => {
        expect(serializeRecurringParams(parse({}))).toEqual({
            vista: null,
            mes: null,
            estado: null,
            pagina: null,
            frecuencia: null,
            cuenta: null,
            categoria: null,
            orden: null,
        });
    });

    it("escribe lo que se aparta de la omisión y ida y vuelta lo conserva", () => {
        const params = parse({ vista: "calendario", mes: "2027-02", estado: "confirmados", pagina: "2" });
        const serialized = serializeRecurringParams(params);
        expect(serialized).toMatchObject({ vista: "calendario", mes: "2027-02", estado: "confirmados", pagina: "2" });
        const clean = Object.fromEntries(Object.entries(serialized).filter(([, value]) => value !== null)) as Record<
            string,
            string
        >;
        expect(parse(clean)).toEqual(params);
    });
});

describe("clampPage", () => {
    it("lleva a la última página y nunca baja de 1", () => {
        expect(clampPage(5, 3)).toBe(3);
        expect(clampPage(2, 3)).toBe(2);
        expect(clampPage(4, 0)).toBe(1);
    });
});

describe("parseConfirmParams", () => {
    it("lee ocurrencia y origen válidos", () => {
        expect(parseConfirmParams(source({ ocurrencia: "2026-12-12", origen: "inicio" }))).toEqual({
            occurrence: "2026-12-12",
            origin: "inicio",
        });
    });

    it.each([[{ ocurrencia: "2026-02-31" }], [{ ocurrencia: "ayer" }], [{ origen: "casa" }], [{}]])(
        "%j se ignora y deja la omisión",
        (values) => {
            expect(parseConfirmParams(source(values))).toEqual({ occurrence: "", origin: null });
        },
    );
});

describe("confirmReturn", () => {
    const ID = "7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c01";

    it.each([
        ["inicio", ["/"], {}],
        ["pagos", ["/pagos-recurrentes"], {}],
        ["calendario", ["/pagos-recurrentes"], { vista: "calendario", mes: "2026-12" }],
        ["detalle", ["/pagos-recurrentes", ID], {}],
        [null, ["/pagos-recurrentes", ID], {}],
    ] as const)("con origen %s vuelve a %j", (origin, path, queryParams) => {
        expect(confirmReturn(origin, ID, "2026-12-12")).toEqual({ path, queryParams });
    });

    it("el calendario sin fecha de ocurrencia cae en el detalle", () => {
        expect(confirmReturn("calendario", ID, "").path).toEqual(["/pagos-recurrentes", ID]);
    });
});

describe("isPaymentId", () => {
    it("solo acepta UUID", () => {
        expect(isPaymentId("7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c01")).toBe(true);
        expect(isPaymentId("abc")).toBe(false);
        expect(isPaymentId(null)).toBe(false);
    });
});

describe("serializeRecurringParams: selector de vista", () => {
    it("cambiar de vista deja los demás parámetros y reinicia la página", () => {
        const parsed = parseRecurringParams(
            new URLSearchParams("mes=2027-02&estado=pendientes&pagina=3&frecuencia=WEEKLY"),
            "2026-12-14",
        );
        expect(serializeRecurringParams({ ...parsed, view: "calendario", page: 1 })).toEqual({
            vista: "calendario",
            mes: "2027-02",
            estado: "pendientes",
            pagina: null,
            frecuencia: "WEEKLY",
            cuenta: null,
            categoria: null,
            orden: null,
        });
        expect(serializeRecurringParams({ ...parsed, view: "pagos", page: 1 })["vista"]).toBeNull();
    });
});
