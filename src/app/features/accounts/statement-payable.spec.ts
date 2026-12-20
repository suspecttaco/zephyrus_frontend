import { owesStatement, statementOf, type StatementSource } from "./statement-payable";

const NULLS: StatementSource = {
    statementCutOffDate: null,
    statementDueDate: null,
    daysUntilStatementDue: null,
    statementBalanceInCents: null,
    statementPaidInCents: null,
    payableInCents: null,
    unbilledInCents: null,
};

function source(patch: Partial<StatementSource>): StatementSource {
    return {
        statementCutOffDate: "2026-12-06",
        statementDueDate: "2026-12-26",
        daysUntilStatementDue: 6,
        statementBalanceInCents: 100_000,
        statementPaidInCents: 0,
        payableInCents: 100_000,
        unbilledInCents: 0,
        ...patch,
    };
}

describe("statementOf", () => {
    it("devuelve null sin corte, en cuentas que no son de crédito o con la franja desbordada (todo null)", () => {
        expect(statementOf(NULLS)).toBeNull();
        expect(owesStatement(NULLS)).toBeNull();
    });

    it("trata los campos undefined (backend previo) y la ausencia de tarjeta como sin estado", () => {
        expect(statementOf({})).toBeNull();
        expect(statementOf(undefined)).toBeNull();
        expect(statementOf(null)).toBeNull();
        expect(owesStatement({})).toBeNull();
    });

    it("copia los campos del contrato sin recalcular", () => {
        expect(statementOf(source({}))).toEqual({
            cutOffDate: "2026-12-06",
            dueDate: "2026-12-26",
            days: 6,
            balanceInCents: 100_000,
            paidInCents: 0,
            payableInCents: 100_000,
            unbilledInCents: 0,
        });
    });

    it("estado cerrado en cero con cargos posteriores: payable 0 y no se debe nada del estado", () => {
        const closedAtZero = source({
            statementBalanceInCents: 0,
            payableInCents: 0,
            unbilledInCents: 182_483,
        });
        expect(statementOf(closedAtZero)?.payableInCents).toBe(0);
        expect(statementOf(closedAtZero)?.unbilledInCents).toBe(182_483);
        expect(owesStatement(closedAtZero)).toBe(false);
    });

    it("pago parcial: conserva lo pagado y lo que falta", () => {
        const partial = source({ statementPaidInCents: 40_000, payableInCents: 60_000 });
        expect(statementOf(partial)).toMatchObject({ paidInCents: 40_000, payableInCents: 60_000 });
        expect(owesStatement(partial)).toBe(true);
    });

    it("estado vencido: días negativos y sigue debiendo", () => {
        const overdue = source({ daysUntilStatementDue: -3, statementDueDate: "2026-12-10" });
        expect(statementOf(overdue)?.days).toBe(-3);
        expect(owesStatement(overdue)).toBe(true);
    });

    it("sin paymentDueDays hay monto pero no fecha límite ni días", () => {
        const undated = source({ statementDueDate: null, daysUntilStatementDue: null });
        expect(statementOf(undated)).toMatchObject({ dueDate: null, days: null, payableInCents: 100_000 });
        expect(owesStatement(undated)).toBe(true);
    });

    it("rellena con 0 los montos undefined cuando hay payable", () => {
        expect(statementOf({ payableInCents: 5 })).toMatchObject({
            balanceInCents: 0,
            paidInCents: 0,
            unbilledInCents: 0,
            cutOffDate: null,
        });
    });
});
