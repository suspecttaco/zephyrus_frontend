import { movement } from "../movements/movement-fixtures";
import type { InstallmentPaymentResult, InstallmentPurchase } from "./installment-model";

export const PURCHASE_ID = "7f9b2c1e-3a4d-4e6f-8a0b-5c1d2e3f4a5b";
export const CARD_ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11";

export function purchase(patch: Partial<InstallmentPurchase> = {}): InstallmentPurchase {
    return {
        id: PURCHASE_ID,
        accountId: CARD_ID,
        description: "Refrigerador",
        totalAmountInCents: 300_000,
        totalInstallments: 6,
        paidInstallments: 0,
        advancedInstallments: 0,
        monthlyPaymentInCents: 50_000,
        partialPaidInCents: 0,
        nextChargeAmountInCents: 50_000,
        remainingInstallments: 6,
        remainingDebtInCents: 300_000,
        active: true,
        status: "ACTIVE",
        nextChargeDate: "2026-12-15",
        startDate: "2026-12-06T18:00:00.000Z",
        createdAt: "2026-12-06T18:00:00.000Z",
        ...patch,
    };
}

export function advancedPurchase(patch: Partial<InstallmentPurchase> = {}): InstallmentPurchase {
    return purchase({
        paidInstallments: 1,
        advancedInstallments: 3,
        partialPaidInCents: 10_000,
        remainingInstallments: 2,
        remainingDebtInCents: 90_000,
        nextChargeDate: "2027-01-15",
        ...patch,
    });
}

export function settledPurchase(patch: Partial<InstallmentPurchase> = {}): InstallmentPurchase {
    return purchase({
        paidInstallments: 6,
        remainingInstallments: 0,
        remainingDebtInCents: 0,
        nextChargeAmountInCents: 0,
        active: false,
        status: "SETTLED",
        nextChargeDate: null,
        ...patch,
    });
}

export function cancelledPurchase(patch: Partial<InstallmentPurchase> = {}): InstallmentPurchase {
    return advancedPurchase({ active: false, status: "CANCELLED", nextChargeDate: null, ...patch });
}

export function page(data: InstallmentPurchase[], patch: { page?: number; totalPages?: number; total?: number } = {}) {
    return {
        data,
        page: patch.page ?? 1,
        limit: 20,
        total: patch.total ?? data.length,
        totalPages: patch.totalPages ?? 1,
    };
}

export function paymentResult(
    updated: InstallmentPurchase,
    amountInCents = 50_000,
    description = "Installment payment: Refrigerador",
): InstallmentPaymentResult {
    return {
        purchase: updated,
        movement: movement({ accountId: updated.accountId, amountInCents, description }),
    };
}
