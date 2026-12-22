import { summaryDto } from "./installment-fixtures";
import { toSummaryView } from "./installments-summary";

describe("toSummaryView", () => {
    it("copia las cifras del servidor tal cual, sin recalcular ni sumar páginas", () => {
        const dto = summaryDto();
        const view = toSummaryView(dto);
        expect(view).toEqual({
            totalDebtInCents: 2_200_000,
            activePlans: 2,
            activeCards: 2,
            monthDueInCents: 200_000,
            monthPlans: 2,
            nextCharge: dto.nextCharge,
            followingCharge: dto.followingCharge,
            coveredInstallments: 2,
            totalInstallments: 22,
            counts: dto.counts,
        });
        expect(view).not.toHaveProperty("month");
    });

    it("sin compras vigentes conserva ceros y cargos nulos", () => {
        const view = toSummaryView(
            summaryDto({
                totalDebtInCents: 0,
                activePlans: 0,
                activeCards: 0,
                monthDueInCents: 0,
                monthPlans: 0,
                nextCharge: null,
                followingCharge: null,
                coveredInstallments: 0,
                totalInstallments: 0,
            }),
        );
        expect(view.nextCharge).toBeNull();
        expect(view.followingCharge).toBeNull();
        expect(view.totalDebtInCents).toBe(0);
    });
});
