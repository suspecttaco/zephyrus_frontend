import type { components } from "@app/core/api";

export type InstallmentsSummaryDto = components["schemas"]["InstallmentPurchaseSummary"];
export type InstallmentCharge = components["schemas"]["InstallmentChargeRef"];

export interface CountPair {
    purchases: number;
    cards: number;
}

export interface InstallmentsSummaryView {
    totalDebtInCents: number;
    activePlans: number;
    activeCards: number;
    monthDueInCents: number;
    monthPlans: number;
    nextCharge: InstallmentCharge | null;
    followingCharge: InstallmentCharge | null;
    coveredInstallments: number;
    totalInstallments: number;
    counts: { active: CountPair; finished: CountPair; all: CountPair };
}

// Las cifras vienen agregadas por el servidor: sumar páginas del listado daría resultados parciales.
export function toSummaryView(dto: InstallmentsSummaryDto): InstallmentsSummaryView {
    return {
        totalDebtInCents: dto.totalDebtInCents,
        activePlans: dto.activePlans,
        activeCards: dto.activeCards,
        monthDueInCents: dto.monthDueInCents,
        monthPlans: dto.monthPlans,
        nextCharge: dto.nextCharge,
        followingCharge: dto.followingCharge,
        coveredInstallments: dto.coveredInstallments,
        totalInstallments: dto.totalInstallments,
        counts: dto.counts,
    };
}
