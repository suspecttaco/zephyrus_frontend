import { cutOffChip, installmentsUpToFollowingCutOff, plainMoney, statementView } from "./card-model";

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

describe("installmentsUpToFollowingCutOff", () => {
    // Corte el 15: el próximo es 2027-01-15 y el siguiente 2027-02-15.
    const sum = (dates: (string | null)[], api = 0) =>
        installmentsUpToFollowingCutOff(
            dates.map((nextChargeDate) => ({ nextChargeDate, nextChargeAmountInCents: 10_000 })),
            "2027-01-15",
            15,
            api,
        );

    it("cuenta el cargo antes del corte y el del corte mismo", () => {
        expect(sum(["2027-01-10", "2027-01-15"])).toBe(20_000);
    });

    it("cuenta el cargo del ciclo siguiente", () => {
        expect(sum(["2027-02-15"])).toBe(10_000);
    });

    it("excluye el cargo posterior al ciclo siguiente", () => {
        expect(sum(["2027-03-15"])).toBe(0);
    });

    it("omite las compras sin fecha", () => {
        expect(sum([null, "2027-02-01"])).toBe(10_000);
    });

    it("suma varias compras una sola vez cada una", () => {
        expect(sum(["2027-01-15", "2027-02-15", "2027-03-15"])).toBe(20_000);
    });

    it("sin compras es 0 y respeta el total de la API si es mayor", () => {
        expect(sum([])).toBe(0);
        expect(sum([null], 30_000)).toBe(30_000);
    });

    it("sin fecha o día de corte devuelve el total de la API", () => {
        expect(installmentsUpToFollowingCutOff([], null, 15, 5_000)).toBe(5_000);
        expect(installmentsUpToFollowingCutOff([], "2027-01-15", null, 5_000)).toBe(5_000);
    });
});
