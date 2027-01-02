import {
    allocate,
    maxAmountWithin,
    receivableEntry,
    sameAllocation,
    scopeOf,
    suggestedAmount,
} from "./bulk-collection-model";
import {
    CARD_ID,
    DEBIT_ID,
    DEBT_ACTIVE,
    DEBT_PARTIAL,
    DEBT_PURCHASE,
    emptyReceivable,
    receivableDebt,
    SNAPSHOT_ALL,
    SNAPSHOT_CARD,
    twoAccounts,
} from "./people-fixtures";

const pairs = (list: { debtId: string; amountInCents: number }[]) =>
    list.map((item) => [item.debtId, item.amountInCents]);

describe("scopeOf", () => {
    it("sin cuenta o con una desconocida es el global, sin creditorAccountId", () => {
        const view = twoAccounts();
        for (const id of [null, "", "desconocida"]) {
            const scope = scopeOf(view, id);
            expect([scope.remainingInCents, scope.dueNowInCents, scope.snapshot]).toEqual([
                149_000,
                109_000,
                SNAPSHOT_ALL,
            ]);
            expect(scope.debts).toHaveLength(3);
            expect("creditorAccountId" in scope).toBe(false);
        }
    });

    it("de una cuenta toma sus totales, su snapshot y solo sus deudas", () => {
        const scope = scopeOf(twoAccounts(), CARD_ID);
        expect([scope.remainingInCents, scope.dueNowInCents, scope.snapshot, scope.creditorAccountId]).toEqual([
            60_000,
            20_000,
            SNAPSHOT_CARD,
            CARD_ID,
        ]);
        expect(scope.debts.map((debt) => debt.debtId)).toEqual([DEBT_PURCHASE]);
        expect(scopeOf(twoAccounts(), DEBIT_ID).debts).toHaveLength(2);
    });
});

describe("suggestedAmount", () => {
    it("propone lo exigible y, si es cero, el saldo", () => {
        expect(suggestedAmount({ dueNowInCents: 10, remainingInCents: 30 })).toBe(10);
        expect(suggestedAmount({ dueNowInCents: 0, remainingInCents: 30 })).toBe(30);
    });
});

describe("allocate", () => {
    const debts = [
        receivableDebt({ debtId: "a", remainingInCents: 100, dueNowInCents: 40 }),
        receivableDebt({ debtId: "b", remainingInCents: 50, dueNowInCents: 50 }),
        receivableDebt({ debtId: "c", remainingInCents: 30, dueNowInCents: 0 }),
    ];

    it("primero lo exigible de cada una y después el resto, en el orden recibido", () => {
        expect(pairs(allocate(debts, 30))).toEqual([["a", 30]]);
        expect(pairs(allocate(debts, 60))).toEqual([
            ["a", 40],
            ["b", 20],
        ]);
        expect(pairs(allocate(debts, 90))).toEqual([
            ["a", 40],
            ["b", 50],
        ]);
        expect(pairs(allocate(debts, 160))).toEqual([
            ["a", 100],
            ["b", 50],
            ["c", 10],
        ]);
        expect(pairs(allocate(debts, 180))).toEqual([
            ["a", 100],
            ["b", 50],
            ["c", 30],
        ]);
        expect(allocate(debts, 0)).toEqual([]);
    });

    it("no reordena: el orden lo manda el servidor", () => {
        const reversed = [...debts].reverse();
        expect(pairs(allocate(reversed, 60))).toEqual([
            ["b", 50],
            ["a", 10],
        ]);
    });
});

describe("maxAmountWithin", () => {
    const many = (count: number, dueNow: number, remaining: number) =>
        Array.from({ length: count }, (_, index) =>
            receivableDebt({ debtId: `d${String(index)}`, dueNowInCents: dueNow, remainingInCents: remaining }),
        );

    it("es lo asignado justo antes de que entre la deuda 101", () => {
        const debts = many(101, 10, 10);
        const max = maxAmountWithin(debts, 100);
        expect(max).toBe(1_000);
        expect(allocate(debts, max)).toHaveLength(100);
        expect(allocate(debts, max + 1)).toHaveLength(101);
    });

    it("cuenta la segunda pasada: una deuda sin exigible que entra ahí también tiene tope", () => {
        const debts = [...many(2, 10, 30), receivableDebt({ debtId: "z", dueNowInCents: 0, remainingInCents: 5 })];
        expect(maxAmountWithin(debts, 2)).toBe(60);
        expect(allocate(debts, 60)).toHaveLength(2);
        expect(allocate(debts, 61)).toHaveLength(3);
    });

    it("si todas caben devuelve el saldo entero", () => {
        expect(maxAmountWithin(many(3, 10, 30), 100)).toBe(90);
    });
});

describe("sameAllocation", () => {
    const base = [
        { debtId: DEBT_ACTIVE, amountInCents: 10 },
        { debtId: DEBT_PARTIAL, amountInCents: 20 },
    ];

    it("ignora el orden y distingue deudas y montos", () => {
        expect(sameAllocation(base, [...base].reverse())).toBe(true);
        expect(sameAllocation(base, base.slice(1))).toBe(false);
        expect(sameAllocation(base, [base[0], { debtId: DEBT_PARTIAL, amountInCents: 21 }])).toBe(false);
        expect(sameAllocation(base, [base[0], { debtId: DEBT_PURCHASE, amountInCents: 20 }])).toBe(false);
    });
});

describe("receivableEntry", () => {
    it("deriva la entrada del contacto y es nula sin deudas", () => {
        expect(receivableEntry(null)).toBeNull();
        expect(receivableEntry(emptyReceivable())).toBeNull();
        const entry = receivableEntry(twoAccounts());
        expect(entry?.count).toBe(3);
        expect(entry?.byAccount[1]).toEqual({
            accountId: CARD_ID,
            accountName: "Tarjeta Oro",
            remainingInCents: 60_000,
        });
        expect(entry?.concepts.map((item) => item.debtId)).toEqual([DEBT_ACTIVE, DEBT_PARTIAL, DEBT_PURCHASE]);
    });
});
