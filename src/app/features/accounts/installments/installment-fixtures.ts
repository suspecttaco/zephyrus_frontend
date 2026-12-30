import { movement } from "../movements/movement-fixtures";
import type { InstallmentListItem, InstallmentPaymentResult, InstallmentPurchase } from "./installment-model";
import type { InstallmentsSummaryDto } from "./installments-summary";

export const PURCHASE_ID = "7f9b2c1e-3a4d-4e6f-8a0b-5c1d2e3f4a5b";
export const CARD_ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11";

export function purchase(patch: Partial<InstallmentPurchase> = {}): InstallmentPurchase {
    return {
        id: PURCHASE_ID,
        accountId: CARD_ID,
        description: "Refrigerador",
        category: null,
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
        postedDate: null,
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

export function listItem(patch: Partial<InstallmentListItem> = {}): InstallmentListItem {
    return { ...purchase(), accountName: "Visa Oro", ...patch };
}

export function summaryDto(patch: Partial<InstallmentsSummaryDto> = {}): InstallmentsSummaryDto {
    return {
        totalDebtInCents: 2_200_000,
        activePlans: 2,
        activeCards: 2,
        month: "2026-12",
        monthDueInCents: 200_000,
        monthPlans: 2,
        nextCharge: {
            purchaseId: PURCHASE_ID,
            accountId: CARD_ID,
            accountName: "Visa Oro",
            description: "Equipo de cómputo",
            date: "2026-12-20",
            amountInCents: 50_000,
        },
        followingCharge: {
            purchaseId: "8a0c3d2f-4b5e-4f70-9b1c-6d2e3f4a5b6c",
            accountId: "1c7a7e63-8e0d-4b56-9c8c-3e2e6c4f9d22",
            accountName: "Mastercard Azul",
            description: "Refrigerador",
            date: "2026-12-29",
            amountInCents: 150_000,
        },
        coveredInstallments: 2,
        totalInstallments: 22,
        counts: {
            active: { purchases: 2, cards: 2 },
            finished: { purchases: 1, cards: 1 },
            all: { purchases: 3, cards: 2 },
        },
        ...patch,
    };
}

export function listPage(
    data: InstallmentListItem[],
    patch: { page?: number; totalPages?: number; total?: number } = {},
) {
    return page(data, patch) as {
        data: InstallmentListItem[];
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}
