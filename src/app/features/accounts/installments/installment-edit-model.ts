import { centsToInput, parseMoney } from "@app/shared";
import type { EditPurchaseBody, EditPurchaseResult, InstallmentPurchase } from "./installment-model";

export type EditedDebt = EditPurchaseResult["debts"][number];
export type DebtAmount = NonNullable<EditPurchaseBody["debtAmounts"]>[number];
// Solo guarda las deudas que la persona tocó; el resto sigue con su importe actual.
export type DebtTexts = Readonly<Partial<Record<string, string>>>;

export interface EditFormValue {
    description: string;
    category: string;
    total: string;
    installments: number;
}

type Editable = Pick<InstallmentPurchase, "description" | "category" | "totalAmountInCents" | "totalInstallments">;

export function editFormOf(purchase: Editable): EditFormValue {
    return {
        description: purchase.description,
        category: purchase.category ?? "",
        total: centsToInput(purchase.totalAmountInCents),
        installments: purchase.totalInstallments,
    };
}

// Un total ilegible cuenta como cambio: debe poder enviarse para que la validación lo señale.
export function editsAmounts(purchase: Editable, value: EditFormValue): boolean {
    return parseMoney(value.total) !== purchase.totalAmountInCents || value.installments !== purchase.totalInstallments;
}

export function editBody(
    purchase: Editable,
    value: EditFormValue,
    debtAmounts: readonly DebtAmount[] = [],
): EditPurchaseBody {
    const description = value.description.trim();
    const category = value.category === "" ? null : value.category;
    const total = parseMoney(value.total);
    return {
        ...(description === purchase.description.trim() ? {} : { description }),
        ...(category === purchase.category ? {} : { category }),
        ...(total === null || total === purchase.totalAmountInCents ? {} : { totalAmountInCents: total }),
        ...(value.installments === purchase.totalInstallments ? {} : { totalInstallments: value.installments }),
        ...(debtAmounts.length > 0 && editsAmounts(purchase, value) ? { debtAmounts: [...debtAmounts] } : {}),
    };
}

// Tras releer la compra, lo que no se tocó toma el valor nuevo y lo escrito se conserva.
export function rebaseForm(value: EditFormValue, before: EditFormValue, after: EditFormValue): EditFormValue {
    const pick = <K extends keyof EditFormValue>(key: K) => (value[key] === before[key] ? after[key] : value[key]);
    return {
        description: pick("description"),
        category: pick("category"),
        total: pick("total"),
        installments: pick("installments"),
    };
}

export function debtProblem(text: string, debt: Pick<EditedDebt, "collectedInCents">): "invalid" | "below" | null {
    const amount = parseMoney(text);
    if (amount === null) {
        return "invalid";
    }
    return amount < debt.collectedInCents ? "below" : null;
}

export function debtAmountsOf(debts: readonly EditedDebt[], texts: DebtTexts): DebtAmount[] {
    return debts.flatMap((debt) => {
        const text = texts[debt.debtId];
        if (debt.status !== "ACTIVE" || text === undefined) {
            return [];
        }
        const amountInCents = parseMoney(text);
        return amountInCents === null || amountInCents === debt.fromInCents
            ? []
            : [{ debtId: debt.debtId, amountInCents }];
    });
}

export interface DebtFloor {
    minimumInCents: number;
    blocking: { debt: EditedDebt; amountInCents: number }[];
    cancellable: boolean;
}

// Total más bajo que admiten las deudas: lo liquidado no cambia y una activa no baja de lo cobrado ni de un centavo.
export function debtFloor(debts: readonly EditedDebt[], totalInCents: number): DebtFloor | null {
    const minimumInCents = debts.reduce(
        (sum, debt) => sum + (debt.status === "ACTIVE" ? Math.max(debt.collectedInCents, 1) : debt.fromInCents),
        0,
    );
    const blocking = debts.flatMap((debt) => {
        if (debt.status !== "ACTIVE") {
            return [{ debt, amountInCents: debt.fromInCents }];
        }
        return debt.collectedInCents > 0 ? [{ debt, amountInCents: debt.collectedInCents }] : [];
    });
    if (totalInCents >= minimumInCents || blocking.length === 0) {
        return null;
    }
    const cancellable = debts.some((debt) => debt.status === "ACTIVE" && debt.collectedInCents === 0);
    return { minimumInCents, blocking, cancellable };
}
