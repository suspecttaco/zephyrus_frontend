import { totals } from "./movement-fixtures";
import { summaryMetrics } from "./movements-summary";

describe("summaryMetrics", () => {
    it("entrega Ingresos, Egresos, Balance neto y Transferencias en ese orden con sus cifras y conteos", () => {
        const metrics = summaryMetrics(totals({ incomeInCents: 4_880_000, expenseInCents: 1_790_000 }));
        expect(metrics.map((metric) => metric.id)).toEqual(["income", "expense", "net", "transfer"]);
        expect(metrics.map((metric) => metric.label)).toEqual([
            "Ingresos",
            "Egresos",
            "Balance neto",
            "Transferencias",
        ]);
        expect(metrics.map((metric) => metric.cents)).toEqual([4_880_000, 1_790_000, 375_000, 1_000]);
        expect(metrics.map((metric) => metric.count)).toEqual([1, 2, null, 1]);
        expect(metrics[2]?.note).toBe("Ingresos menos egresos");
    });

    it("solo Ingresos va resaltado y el balance lleva signo siempre", () => {
        const metrics = summaryMetrics(totals());
        expect(metrics.map((metric) => metric.highlighted)).toEqual([true, false, false, false]);
        expect(metrics.map((metric) => metric.sign)).toEqual(["auto", "auto", "always", "auto"]);
    });

    it("tonos: ingresos sobre primary-container, egresos en error, balance en éxito o error si es negativo", () => {
        expect(summaryMetrics(totals()).map((metric) => metric.tone)).toEqual([
            "text-on-primary-container",
            "text-error",
            "text-success",
            "text-on-surface",
        ]);
        expect(summaryMetrics(totals({ netInCents: -500 }))[2]?.tone).toBe("text-error");
    });
});
