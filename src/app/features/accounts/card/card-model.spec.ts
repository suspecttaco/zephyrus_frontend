import { cutOffChip, plainMoney, statementView } from "./card-model";

describe("cutOffChip", () => {
    it.each([
        [0, "Hoy", true],
        [1, "Mañana", true],
        [3, "Faltan 3 días", true],
        [4, "Faltan 4 días", false],
    ])("faltan %s días: «%s», aviso %s", (days, text, warning) => {
        expect(cutOffChip(days)).toEqual({ text, warning });
    });
});

describe("plainMoney", () => {
    it("quita los centavos en cero y conserva los que existen", () => {
        expect(plainMoney(500_000)).toBe("$5,000");
        expect(plainMoney(500_050)).toBe("$5,000.50");
    });
});

describe("statementView", () => {
    const source = {
        statementCutOffDate: "2026-12-10",
        statementDueDate: "2026-12-18",
        daysUntilStatementDue: 6,
        statementBalanceInCents: 100_000,
        statementPaidInCents: 40_000,
        payableInCents: 60_000,
        unbilledInCents: 15_000,
    };

    it("sin los campos del estado no hay vista", () => {
        expect(statementView(null)).toBeNull();
        expect(statementView({})).toBeNull();
    });

    it("con por pagar conserva fecha límite y días", () => {
        expect(statementView(source)).toMatchObject({
            dueDate: "2026-12-18",
            days: 6,
            owes: true,
            payableInCents: 60_000,
        });
    });

    it("con por pagar en cero no trae fecha ni días", () => {
        expect(statementView({ ...source, payableInCents: 0, statementPaidInCents: 100_000 })).toMatchObject({
            dueDate: null,
            days: null,
            owes: false,
        });
    });
});
