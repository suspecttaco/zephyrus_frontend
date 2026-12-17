import {
    budgetPhase,
    buildBudgetBody,
    exportFileName,
    netPhrase,
    parseContentDisposition,
    progressState,
    PROGRESS_META,
    trendLabel,
    validateBudgetForm,
    type BudgetDraft,
} from "./reports-model";
import { civilOf } from "./reports-time";

const draft = (patch: Partial<BudgetDraft> = {}): BudgetDraft => ({
    categoryId: "c0000000-0000-4000-8000-000000000001",
    amount: "4000.10",
    mode: "month",
    month: "2026-12",
    from: "",
    to: "",
    ...patch,
});

describe("progressState", () => {
    it.each([
        [45, false, "normal"],
        [79.99, false, "normal"],
        [80, false, "warning"],
        [88, false, "warning"],
        [99.96, false, "warning"],
        [100, false, "warning"],
        [111.36, true, "exceeded"],
        [500, true, "exceeded"],
    ] as const)("%s exceeded=%s → %s", (usedPercent, exceeded, expected) => {
        expect(progressState({ usedPercent, exceeded })).toBe(expected);
    });

    it("cada estado lleva icono y texto además del color", () => {
        expect(PROGRESS_META.normal.label).toBe("Dentro del presupuesto");
        expect(PROGRESS_META.warning.label).toBe("Cerca del límite");
        expect(PROGRESS_META.exceeded.label).toBe("Excedido");
        expect(new Set(Object.values(PROGRESS_META).map((m) => m.icon)).size).toBe(3);
    });
});

describe("budgetPhase", () => {
    const budget = { periodStart: "2026-12-01T06:00:00.000Z", periodEnd: "2027-01-01T06:00:00.000Z" };
    it.each([
        ["2026-12-01T05:59:59.999Z", "future"],
        ["2026-12-01T06:00:00.000Z", "active"],
        ["2027-01-01T05:59:59.999Z", "active"],
        ["2027-01-01T06:00:00.000Z", "ended"],
    ])("ahora=%s → %s", (now, expected) => {
        expect(budgetPhase(budget, new Date(now))).toBe(expected);
    });
});

describe("validateBudgetForm y buildBudgetBody", () => {
    it("un formulario válido no tiene errores", () => {
        expect(validateBudgetForm(draft())).toEqual({});
    });

    it.each([["0"], [""], ["-5"], ["abc"]])("límite %j es inválido", (amount) => {
        expect(validateBudgetForm(draft({ amount })).amount).toBeDefined();
    });

    it("pide categoría y fechas", () => {
        expect(validateBudgetForm(draft({ categoryId: "" })).category).toBeDefined();
        expect(validateBudgetForm(draft({ mode: "range" })).period).toBe("Elige una fecha.");
    });

    it("hasta antes de desde es un error y el mismo día es válido", () => {
        expect(validateBudgetForm(draft({ mode: "range", from: "2026-12-10", to: "2026-12-09" })).period).toContain(
            "anterior",
        );
        expect(validateBudgetForm(draft({ mode: "range", from: "2026-12-10", to: "2026-12-10" }))).toEqual({});
    });

    it("366 días es válido y 367 no", () => {
        expect(validateBudgetForm(draft({ mode: "range", from: "2026-01-01", to: "2026-12-31" }))).toEqual({});
        expect(validateBudgetForm(draft({ mode: "range", from: "2028-01-01", to: "2028-12-31" }))).toEqual({});
        expect(validateBudgetForm(draft({ mode: "range", from: "2028-01-01", to: "2029-01-01" })).period).toBe(
            "El periodo no puede pasar de 366 días.",
        );
    });

    it("un mes arma el cuerpo exacto con -06:00 y periodEnd del primer día del mes siguiente", () => {
        expect(buildBudgetBody(draft(), "g1")).toEqual({
            groupId: "g1",
            categoryId: "c0000000-0000-4000-8000-000000000001",
            limitAmountInCents: 400_010,
            periodStart: "2026-12-01T00:00:00-06:00",
            periodEnd: "2027-01-01T00:00:00-06:00",
        });
    });

    it("otro periodo incluye el día «hasta»: periodEnd es el inicio del día siguiente", () => {
        const body = buildBudgetBody(draft({ mode: "range", from: "2026-12-01", to: "2026-12-15" }), "g1");
        expect(body?.periodStart).toBe("2026-12-01T00:00:00-06:00");
        expect(body?.periodEnd).toBe("2026-12-16T00:00:00-06:00");
    });

    it("un formulario inválido no arma cuerpo", () => {
        expect(buildBudgetBody(draft({ amount: "0" }), "g1")).toBeNull();
    });
});

describe("archivos y frases", () => {
    it.each([
        ['attachment; filename="reporte-ejecutivo-20261201-20261231.csv"', "reporte-ejecutivo-20261201-20261231.csv"],
        ["attachment; filename=reporte-ejecutivo-20260101-20261231.xlsx", "reporte-ejecutivo-20260101-20261231.xlsx"],
        ['attachment; filename="../../etc/passwd"', null],
        ['attachment; filename="reporte-ejecutivo-2026-12.csv"', null],
        ["attachment", null],
        [null, null],
    ])("parseContentDisposition(%s)", (header, expected) => {
        expect(parseContentDisposition(header)).toBe(expected);
    });

    it("el nombre derivado del periodo usa el último día incluido", () => {
        expect(exportFileName("csv", { mes: "2026-12" }, civilOf)).toBe("reporte-ejecutivo-20261201-20261231.csv");
        expect(
            exportFileName("excel", { from: "2026-07-01T00:00:00-06:00", to: "2027-01-01T00:00:00-06:00" }, civilOf),
        ).toBe("reporte-ejecutivo-20260701-20261231.xlsx");
        expect(exportFileName("pdf", { mes: "2028-02" }, civilOf)).toBe("reporte-ejecutivo-20280201-20280229.pdf");
    });

    it("netPhrase y trendLabel", () => {
        expect([netPhrase(5), netPhrase(-5), netPhrase(0)]).toEqual(["Le deben", "Debe", "Saldado"]);
        expect(trendLabel({ direction: "up" })).toBe("Al alza");
        expect(trendLabel({ direction: "insufficient_data" })).toContain("3 meses completos");
    });
});
