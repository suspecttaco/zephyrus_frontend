import {
    debtAmountsOf,
    debtFloor,
    debtProblem,
    editBody,
    editFormOf,
    editsAmounts,
    rebaseForm,
    type EditedDebt,
} from "./installment-edit-model";
import { purchase } from "./installment-fixtures";

const debt = (patch: Partial<EditedDebt> = {}): EditedDebt => ({
    debtId: "d1",
    contactId: "c1",
    concept: "Mitad",
    status: "ACTIVE",
    collectedInCents: 0,
    fromInCents: 100_000,
    toInCents: 100_000,
    ...patch,
});

describe("editBody", () => {
    const current = purchase({ category: "RENT" });
    const form = editFormOf(current);

    it("sin cambios no lleva nada, tampoco con espacios alrededor", () => {
        expect(form).toEqual({ description: "Refrigerador", category: "RENT", total: "3000.00", installments: 6 });
        expect(editBody(current, form)).toEqual({});
        expect(editBody(current, { ...form, description: "  Refrigerador ", total: "3,000" })).toEqual({});
    });

    it.each([
        [{ description: " Lavadora " }, { description: "Lavadora" }],
        [{ category: "GROCERIES" }, { category: "GROCERIES" }],
        [{ category: "" }, { category: null }],
        [{ total: "3,600" }, { totalAmountInCents: 360_000 }],
        [{ installments: 12 }, { totalInstallments: 12 }],
    ])("el cambio %o envía solo %o", (patch, body) => {
        expect(editBody(current, { ...form, ...patch })).toEqual(body);
    });

    it("una compra sin categoría que sigue sin ella no la envía", () => {
        const plain = purchase();
        expect(editBody(plain, editFormOf(plain))).toEqual({});
    });

    it("las deudas solo viajan junto a un cambio de importes", () => {
        const amounts = [{ debtId: "d1", amountInCents: 90_000 }];
        expect(editBody(current, { ...form, description: "Lavadora" }, amounts)).toEqual({ description: "Lavadora" });
        expect(editBody(current, { ...form, installments: 3 }, amounts)).toEqual({
            totalInstallments: 3,
            debtAmounts: amounts,
        });
    });

    it("un total ilegible cuenta como cambio de importes y no viaja", () => {
        expect(editsAmounts(current, { ...form, total: "abc" })).toBe(true);
        expect(editBody(current, { ...form, total: "abc" })).toEqual({});
        expect(editsAmounts(current, form)).toBe(false);
    });
});

describe("rebaseForm", () => {
    const before = { description: "Refrigerador", category: "RENT", total: "3000.00", installments: 6 };
    const after = { description: "Lavadora", category: "OTHER", total: "3600.00", installments: 12 };

    it("lo no tocado toma el valor nuevo y lo escrito se conserva", () => {
        expect(rebaseForm({ ...before, description: "Mi texto", installments: 3 }, before, after)).toEqual({
            description: "Mi texto",
            category: "OTHER",
            total: "3600.00",
            installments: 3,
        });
    });
});

describe("importes de deuda", () => {
    it("solo van las activas cuyo importe cambió", () => {
        const debts = [
            debt(),
            debt({ debtId: "d2" }),
            debt({ debtId: "d3", status: "SETTLED" }),
            debt({ debtId: "d4" }),
        ];
        expect(debtAmountsOf(debts, { d1: "900", d2: "1,000", d3: "1", d4: "" })).toEqual([
            { debtId: "d1", amountInCents: 90_000 },
        ]);
    });

    it.each([
        ["", "invalid"],
        ["0", "invalid"],
        ["199.99", "below"],
        ["200", null],
    ])("%o frente a 200.00 cobrados es %o", (text, problem) => {
        expect(debtProblem(text, { collectedInCents: 20_000 })).toBe(problem);
    });
});

describe("debtFloor", () => {
    const settled = debt({ debtId: "s", status: "SETTLED", fromInCents: 50_000, collectedInCents: 50_000 });
    const collected = debt({ debtId: "c", collectedInCents: 30_000 });
    const clean = debt({ debtId: "f" });

    it("suma lo liquidado, lo cobrado y un centavo por cada activa sin cobros", () => {
        expect(debtFloor([settled, collected, clean], 80_000)).toEqual({
            minimumInCents: 80_001,
            blocking: [
                { debt: settled, amountInCents: 50_000 },
                { debt: collected, amountInCents: 30_000 },
            ],
            cancellable: true,
        });
        expect(debtFloor([settled, collected, clean], 80_001)).toBeNull();
    });

    it("sin activas libres no ofrece anular y sin cobros ni liquidadas no hay mínimo que explicar", () => {
        expect(debtFloor([settled], 1)?.cancellable).toBe(false);
        expect(debtFloor([clean], 0)).toBeNull();
    });
});
