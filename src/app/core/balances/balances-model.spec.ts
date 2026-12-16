import { ANA_ID, LUIS_ID } from "../groups/group-fixtures";
import {
    directBalances,
    line,
    MARIANA_ID,
    netRows,
    planPayments,
    settlementLine,
    triangleDirect,
    trianglePlan,
} from "./balances-fixtures";
import {
    DIRECTION_LABELS,
    isSettlementLine,
    labelOf,
    lineKey,
    lineSentence,
    netState,
    ORIGIN_ICONS,
    ORIGIN_LABELS,
    ORIGINS,
    percentOf,
    planRows,
    statusBadge,
    STATUS_LABELS,
    sumOf,
    TYPE_LABELS,
    type DebtPayment,
    type MyShareOrigin,
    type MyShareSourceType,
} from "./balances-model";

describe("netState", () => {
    it.each([
        [8000, "credit"],
        [1, "credit"],
        [0, "even"],
        [-1, "debit"],
        [-5500, "debit"],
    ] as const)("%i → %s", (cents, state) => {
        expect(netState(cents)).toBe(state);
    });
});

describe("sumOf", () => {
    it("los netos del sondeo suman cero y la suma es entera", () => {
        expect(sumOf(netRows().map((row) => row.netInCents))).toBe(0);
        expect(sumOf([])).toBe(0);
        expect(sumOf([999, -999, 1])).toBe(1);
    });
});

describe("percentOf", () => {
    it("redondea al entero más cercano y no produce NaN con total cero", () => {
        expect(percentOf(100, 300)).toBe(33);
        expect(percentOf(1, 3)).toBe(33);
        expect(percentOf(2, 3)).toBe(67);
        expect(percentOf(0, 0)).toBe(0);
        expect(percentOf(5, 0)).toBe(0);
        expect(percentOf(15_000, 15_000)).toBe(100);
    });
});

describe("planRows", () => {
    const pay = (amountInCents: number): DebtPayment => ({
        debtorId: MARIANA_ID,
        creditorId: ANA_ID,
        amountInCents,
    });

    it("monto igual → completa; mayor → completa; menor → parcial con el directo", () => {
        const direct = [{ debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 4000 }];
        expect(planRows([pay(4000)], direct)[0].mark).toEqual({ kind: "full" });
        expect(planRows([pay(3000)], direct)[0].mark).toEqual({ kind: "full" });
        expect(planRows([pay(5500)], direct)[0].mark).toEqual({ kind: "partial", directInCents: 4000 });
    });

    it("el sentido contrario y la ausencia de pareja no cuentan", () => {
        const opposite = [{ debtorId: ANA_ID, creditorId: MARIANA_ID, amountInCents: 9000 }];
        expect(planRows([pay(100)], opposite)[0].mark).toEqual({ kind: "none" });
        expect(planRows([pay(100)], [])[0].mark).toEqual({ kind: "none" });
    });

    it("un saldo directo de cero no es saldo directo", () => {
        const zero = [{ debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 0 }];
        expect(planRows([pay(100)], zero)[0].mark).toEqual({ kind: "none" });
    });

    it("direct nulo → sin marca", () => {
        expect(planRows([pay(100)], null)[0].mark).toBeNull();
    });

    it("conserva el orden y el monto del servidor", () => {
        const rows = planRows(planPayments(), directBalances());
        expect(rows.map((row) => row.payment)).toEqual(planPayments());
        expect(rows.map((row) => row.mark)).toEqual([{ kind: "partial", directInCents: 4000 }, { kind: "full" }]);
    });

    it("el triángulo no tiene saldo directo entre la pareja del plan", () => {
        expect(planRows(trianglePlan(), triangleDirect())[0].mark).toEqual({ kind: "none" });
    });
});

describe("lineSentence", () => {
    it("redacta por dirección", () => {
        expect(lineSentence(line({ direction: "owed_to_me" }), "Ana")).toEqual({
            text: "Ana te debe",
            tone: "credit",
            sign: "+",
        });
        expect(lineSentence(line({ direction: "i_owe" }), "Ana")).toEqual({
            text: "Le debes a Ana",
            tone: "debit",
            sign: "−",
        });
    });

    it("en el origen PAYMENT invierte la frase y no lleva signo ni tono de saldo", () => {
        expect(lineSentence(settlementLine({ direction: "i_owe" }), "Luis")).toEqual({
            text: "Luis te pagó",
            tone: "neutral",
            sign: "",
        });
        expect(lineSentence(settlementLine({ direction: "owed_to_me" }), "Luis")).toEqual({
            text: "Le pagaste a Luis",
            tone: "neutral",
            sign: "",
        });
    });

    it.each([
        ["EXPENSE", "owed_to_me", "credit", "+"],
        ["EXPENSE", "i_owe", "debit", "−"],
        ["LOAN", "owed_to_me", "credit", "+"],
        ["HOUSEHOLD_DEBT", "i_owe", "debit", "−"],
        ["PAYMENT", "owed_to_me", "neutral", ""],
        ["PAYMENT", "i_owe", "neutral", ""],
    ] as const)("origen %s en dirección %s: tono %s y signo «%s»", (origin, direction, tone, sign) => {
        const result = lineSentence(line({ origin, direction }), "Ana");
        expect([result.tone, result.sign]).toEqual([tone, sign]);
    });
});

describe("lineKey e isSettlementLine", () => {
    it("dos líneas del mismo gasto con distinta contraparte tienen claves distintas", () => {
        const first = line({ counterpartyUserId: ANA_ID });
        const second = line({ counterpartyUserId: LUIS_ID });
        expect(first.refId).toBe(second.refId);
        expect(lineKey(first)).not.toBe(lineKey(second));
        expect(lineKey(first)).toBe(`expense|${first.refId}|${ANA_ID}|i_owe`);
    });

    it("sólo la liquidación se reconoce como tal", () => {
        expect(isSettlementLine(settlementLine())).toBe(true);
        expect(isSettlementLine(line())).toBe(false);
    });
});

describe("tablas de etiquetas", () => {
    it("cubren todos los valores de los enums generados", () => {
        const origins: Record<MyShareOrigin, true> = {
            EXPENSE: true,
            SHOPPING_LIST: true,
            UTILITY: true,
            HOUSEHOLD_DEBT: true,
            LOAN: true,
            PAYMENT: true,
        };
        const types: Record<MyShareSourceType, true> = {
            expense: true,
            household_debt: true,
            loan: true,
            loan_payment: true,
            household_debt_collection: true,
            settlement: true,
        };
        expect(Object.keys(ORIGIN_LABELS).sort()).toEqual(Object.keys(origins).sort());
        expect(Object.keys(ORIGIN_ICONS).sort()).toEqual(Object.keys(origins).sort());
        expect([...ORIGINS].sort()).toEqual(Object.keys(origins).sort());
        expect(Object.keys(TYPE_LABELS).sort()).toEqual(Object.keys(types).sort());
        expect(Object.keys(STATUS_LABELS).sort()).toEqual(["ACTIVE", "DISPUTED", "PAID", "SETTLED"]);
        expect(Object.keys(DIRECTION_LABELS).sort()).toEqual(["i_owe", "owed_to_me"]);
    });

    it("las etiquetas son las del spec", () => {
        expect(ORIGIN_LABELS.PAYMENT).toBe("Pagos");
        expect(TYPE_LABELS.settlement).toBe("Liquidación");
        expect(STATUS_LABELS.DISPUTED).toEqual({ label: "En disputa", tone: "warning" });
        expect(DIRECTION_LABELS.owed_to_me).toBe("Te deben");
    });

    it("un valor desconocido se muestra tal cual sin romper", () => {
        expect(labelOf(ORIGIN_LABELS, "COMPRA")).toBe("COMPRA");
        expect(labelOf(ORIGIN_LABELS, "LOAN")).toBe("Préstamos");
        expect(labelOf(ORIGIN_LABELS, "toString")).toBe("toString");
        expect(statusBadge("ARCHIVED")).toEqual({ label: "ARCHIVED", tone: "neutral" });
        expect(statusBadge("PAID").label).toBe("Pagado");
    });
});
