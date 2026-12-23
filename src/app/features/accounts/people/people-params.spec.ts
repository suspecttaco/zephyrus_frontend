import {
    clampPage,
    DEBT_STATE_STATUS,
    parseContactDebtParams,
    parseDebtListParams,
    parseFormParams,
    parseListParams,
    serializeContactDebtParams,
    serializeDebtListParams,
    serializeListParams,
} from "./people-params";
import { ANA_ID, DEBIT_ID, MOVEMENT_ID, PURCHASE_ID, SOFIA_ID } from "./people-fixtures";

function source(values: Record<string, string>) {
    return { get: (name: string) => values[name] ?? null };
}

describe("parseListParams", () => {
    it.each([
        [{}, { state: "activas", search: "", page: 1 }],
        [{ estado: "archivadas" }, { state: "archivadas", search: "", page: 1 }],
        [{ estado: "ARCHIVED" }, { state: "activas", search: "", page: 1 }],
        [{ estado: "" }, { state: "activas", search: "", page: 1 }],
        [{ buscar: "  eva  " }, { state: "activas", search: "eva", page: 1 }],
        [{ buscar: "   " }, { state: "activas", search: "", page: 1 }],
        [{ buscar: "x".repeat(101) }, { state: "activas", search: "", page: 1 }],
        [{ buscar: "x".repeat(100) }, { state: "activas", search: "x".repeat(100), page: 1 }],
        [{ pagina: "3" }, { state: "activas", search: "", page: 3 }],
        [{ pagina: "0" }, { state: "activas", search: "", page: 1 }],
        [{ pagina: "-2" }, { state: "activas", search: "", page: 1 }],
        [{ pagina: "abc" }, { state: "activas", search: "", page: 1 }],
        [{ pagina: "12345" }, { state: "activas", search: "", page: 1 }],
    ])("%j", (values, expected) => {
        expect(parseListParams(source(values))).toEqual(expected);
    });

    it("el serializador quita los valores por omisión", () => {
        expect(serializeListParams({ state: "activas", search: "", page: 1 })).toEqual({
            estado: null,
            buscar: null,
            pagina: null,
        });
        expect(serializeListParams({ state: "archivadas", search: "eva", page: 2 })).toEqual({
            estado: "archivadas",
            buscar: "eva",
            pagina: "2",
        });
    });
});

describe("parseDebtListParams", () => {
    it.each([
        [{}, { state: "activas", personId: null, accountId: null, page: 1 }],
        [{ estado: "cobradas" }, { state: "cobradas", personId: null, accountId: null, page: 1 }],
        [{ estado: "anuladas" }, { state: "anuladas", personId: null, accountId: null, page: 1 }],
        [{ estado: "todas" }, { state: "todas", personId: null, accountId: null, page: 1 }],
        [{ estado: "ACTIVE" }, { state: "activas", personId: null, accountId: null, page: 1 }],
        [{ estado: "toString" }, { state: "activas", personId: null, accountId: null, page: 1 }],
        [{ persona: SOFIA_ID }, { state: "activas", personId: SOFIA_ID, accountId: null, page: 1 }],
        [{ persona: "no-es-uuid" }, { state: "activas", personId: null, accountId: null, page: 1 }],
        [{ pagina: "2" }, { state: "activas", personId: null, accountId: null, page: 2 }],
        [{ pagina: "x" }, { state: "activas", personId: null, accountId: null, page: 1 }],
    ])("%j", (values, expected) => {
        expect(parseDebtListParams(source(values))).toEqual(expected);
    });

    it.each([
        [{ cuenta: DEBIT_ID }, DEBIT_ID],
        [{ cuenta: "no-es-uuid" }, null],
        [{ cuenta: "" }, null],
    ])("la cuenta %j se lee solo si es UUID", (values, expected) => {
        expect(parseDebtListParams(source(values)).accountId).toBe(expected);
    });

    it("cuenta, persona y estado conviven y se conservan al serializar", () => {
        const parsed = parseDebtListParams(source({ cuenta: DEBIT_ID, persona: SOFIA_ID, estado: "todas" }));
        expect(serializeDebtListParams({ ...parsed, accountId: null })).toEqual({
            estado: "todas",
            persona: SOFIA_ID,
            cuenta: null,
            pagina: null,
        });
    });

    it("los estados se traducen al del servidor y «todas» no envía estado", () => {
        expect(DEBT_STATE_STATUS).toEqual({
            activas: "ACTIVE",
            cobradas: "SETTLED",
            anuladas: "CANCELLED",
            todas: null,
        });
    });

    it("el serializador omite «activas», la persona ausente y la primera página", () => {
        expect(serializeDebtListParams({ state: "activas", personId: null, accountId: null, page: 1 })).toEqual({
            estado: null,
            persona: null,
            cuenta: null,
            pagina: null,
        });
        expect(serializeDebtListParams({ state: "todas", personId: SOFIA_ID, accountId: DEBIT_ID, page: 3 })).toEqual({
            estado: "todas",
            persona: SOFIA_ID,
            cuenta: DEBIT_ID,
            pagina: "3",
        });
    });
});

describe("parseFormParams", () => {
    it("sin parámetros es un gasto nuevo sin persona", () => {
        expect(parseFormParams(source({}))).toEqual({
            personId: null,
            origin: "gasto",
            movementId: null,
            accountId: null,
            purchaseId: null,
        });
    });

    it("persona válida e inválida", () => {
        expect(parseFormParams(source({ persona: ANA_ID })).personId).toBe(ANA_ID);
        expect(parseFormParams(source({ persona: "abc" })).personId).toBeNull();
    });

    it("origen explícito, inválido y deducido", () => {
        expect(parseFormParams(source({ origen: "prestamo" })).origin).toBe("prestamo");
        expect(parseFormParams(source({ origen: "otro" })).origin).toBe("gasto");
        expect(parseFormParams(source({ movimiento: MOVEMENT_ID, cuenta: DEBIT_ID })).origin).toBe("movimiento");
        expect(parseFormParams(source({ compra: PURCHASE_ID })).origin).toBe("compra");
    });

    it("movimiento sin cuenta (o con cuenta inválida) se ignora", () => {
        expect(parseFormParams(source({ origen: "movimiento", movimiento: MOVEMENT_ID }))).toMatchObject({
            movementId: null,
            accountId: null,
        });
        expect(parseFormParams(source({ movimiento: MOVEMENT_ID, cuenta: "x" })).movementId).toBeNull();
        expect(parseFormParams(source({ movimiento: MOVEMENT_ID, cuenta: DEBIT_ID }))).toMatchObject({
            movementId: MOVEMENT_ID,
            accountId: DEBIT_ID,
        });
    });

    it("la compra solo cuenta si es UUID", () => {
        expect(parseFormParams(source({ compra: "zzz" })).purchaseId).toBeNull();
        expect(parseFormParams(source({ origen: "compra", compra: PURCHASE_ID })).purchaseId).toBe(PURCHASE_ID);
    });
});

describe("clampPage", () => {
    it("no pasa de la última página ni baja de 1", () => {
        expect(clampPage(5, 3)).toBe(3);
        expect(clampPage(2, 3)).toBe(2);
        expect(clampPage(4, 0)).toBe(1);
    });
});

describe("parámetros de las deudas de la ficha", () => {
    it.each([
        [{}, { state: "todas", search: "", page: 1 }],
        [{ estado: "activas" }, { state: "activas", search: "", page: 1 }],
        [
            { estado: "cobradas", buscar: " cena ", pagina: "2" },
            { state: "cobradas", search: "cena", page: 2 },
        ],
        [
            { estado: "ACTIVE", pagina: "0" },
            { state: "todas", search: "", page: 1 },
        ],
    ])("%j", (values, expected) => {
        expect(parseContactDebtParams(source(values))).toEqual(expected);
    });

    it("el serializador omite «todas», la búsqueda vacía y la primera página", () => {
        expect(serializeContactDebtParams({ state: "todas", search: "", page: 1 })).toEqual({
            estado: null,
            buscar: null,
            pagina: null,
        });
        expect(serializeContactDebtParams({ state: "anuladas", search: "luz", page: 3 })).toEqual({
            estado: "anuladas",
            buscar: "luz",
            pagina: "3",
        });
    });
});
