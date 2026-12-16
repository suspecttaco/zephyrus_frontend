import { ANA_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import {
    clampPage,
    parseFormParams,
    parseListParams,
    serializeFormParams,
    serializeListParams,
    type ParamSource,
} from "./settlements-params";

const from = (record: Record<string, string>): ParamSource => ({ get: (name) => record[name] ?? null });

describe("parseListParams", () => {
    const cases: [string, Record<string, string>, ReturnType<typeof parseListParams>][] = [
        ["vacío", {}, { view: "pendientes", participation: "todas", page: 1 }],
        ["cerradas", { vista: "cerradas" }, { view: "cerradas", participation: "todas", page: 1 }],
        ["pago", { participacion: "pago" }, { view: "pendientes", participation: "pago", page: 1 }],
        [
            "cobro y página",
            { participacion: "cobro", pagina: "3" },
            { view: "pendientes", participation: "cobro", page: 3 },
        ],
        ["vista inválida", { vista: "todas" }, { view: "pendientes", participation: "todas", page: 1 }],
        ["participación inválida", { participacion: "otros" }, { view: "pendientes", participation: "todas", page: 1 }],
        ["página cero", { pagina: "0" }, { view: "pendientes", participation: "todas", page: 1 }],
        ["página negativa", { pagina: "-2" }, { view: "pendientes", participation: "todas", page: 1 }],
        ["página decimal", { pagina: "1.5" }, { view: "pendientes", participation: "todas", page: 1 }],
        ["página enorme", { pagina: "99999" }, { view: "pendientes", participation: "todas", page: 1 }],
        ["página texto", { pagina: "abc" }, { view: "pendientes", participation: "todas", page: 1 }],
    ];

    it.each(cases)("%s", (_name, record, expected) => {
        expect(parseListParams(from(record))).toEqual(expected);
    });
});

describe("serializeListParams", () => {
    it("deja fuera lo que es valor por omisión", () => {
        expect(serializeListParams({ view: "pendientes", participation: "todas", page: 1 })).toEqual({
            vista: null,
            participacion: null,
            pagina: null,
        });
    });

    it("conserva lo que no lo es", () => {
        expect(serializeListParams({ view: "cerradas", participation: "cobro", page: 4 })).toEqual({
            vista: "cerradas",
            participacion: "cobro",
            pagina: "4",
        });
    });
});

describe("parseFormParams", () => {
    const valid = { de: LUIS_ID, a: ANA_ID };

    it("con de y a válidos usa saldar por omisión y sin monto", () => {
        expect(parseFormParams(from(valid))).toEqual({
            from: LUIS_ID,
            to: ANA_ID,
            amountInCents: null,
            mode: "saldar",
        });
    });

    it("lee monto y modo", () => {
        expect(parseFormParams(from({ ...valid, monto: "2500", modo: "liquidacion" }))).toEqual({
            from: LUIS_ID,
            to: ANA_ID,
            amountInCents: 2500,
            mode: "liquidacion",
        });
    });

    it.each([
        ["sin de", { a: ANA_ID }],
        ["sin a", { de: LUIS_ID }],
        ["de no UUID", { de: "abc", a: ANA_ID }],
        ["a no UUID", { de: LUIS_ID, a: "123" }],
        ["vacío", {}],
    ])("%s no es un formulario válido", (_name, record) => {
        expect(parseFormParams(from(record))).toBeNull();
    });

    it.each([["0"], ["-5"], ["12.5"], ["abc"], [""], ["1234567890123456"]])("monto %j se ignora", (monto) => {
        expect(parseFormParams(from({ ...valid, monto }))?.amountInCents).toBeNull();
    });

    it("un modo desconocido vuelve a saldar", () => {
        expect(parseFormParams(from({ ...valid, modo: "otro" }))?.mode).toBe("saldar");
    });
});

describe("serializeFormParams y clampPage", () => {
    it("omite el modo por omisión y el monto ausente", () => {
        expect(serializeFormParams({ from: LUIS_ID, to: ANA_ID, amountInCents: null, mode: "saldar" })).toEqual({
            de: LUIS_ID,
            a: ANA_ID,
            monto: null,
            modo: null,
        });
        expect(serializeFormParams({ from: LUIS_ID, to: ANA_ID, amountInCents: 100, mode: "liquidacion" })).toEqual({
            de: LUIS_ID,
            a: ANA_ID,
            monto: "100",
            modo: "liquidacion",
        });
    });

    it("clampPage no pasa de la última página ni baja de la primera", () => {
        expect(clampPage(5, 3)).toBe(3);
        expect(clampPage(2, 3)).toBe(2);
        expect(clampPage(4, 0)).toBe(1);
    });
});
