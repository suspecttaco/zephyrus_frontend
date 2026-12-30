import { movementSeries } from "./reports-presenters";
import { civilRangeLabel, formatMonth, formatPercent, formatPeriod } from "./reports-format";
import { setFormat } from "@app/shared";

describe("formatPercent", () => {
    it.each([
        [88, { exceeded: false }, "88 %"],
        [80, { exceeded: false }, "80 %"],
        [99.96, { exceeded: false }, "99.9 %"],
        [100.01, { exceeded: true }, "100.1 %"],
        [111.36, { exceeded: true }, "111.4 %"],
        [500, { exceeded: true }, "500 %"],
        [0, { exceeded: false }, "0 %"],
        [77.88, {}, "77.9 %"],
        [22.12, {}, "22.1 %"],
        [-25, { sign: true }, "−25 %"],
        [20, { sign: true }, "+20 %"],
    ] as const)("%s %j → %s", (value, options, expected) => {
        expect(formatPercent(value, options)).toBe(expected);
    });

    it("null se muestra como raya", () => {
        expect(formatPercent(null)).toBe("—");
    });

    it("un presupuesto no excedido nunca se ve como 100 % ni uno excedido como 100 % o menos", () => {
        expect(formatPercent(99.99, { exceeded: false })).not.toBe("100 %");
        expect(formatPercent(100.01, { exceeded: true })).toBe("100.1 %");
    });
});

describe("formatPeriod y formatMonth", () => {
    it("un mes completo y varios meses", () => {
        expect(formatPeriod("2026-12-01T06:00:00.000Z", "2027-01-01T06:00:00.000Z")).toBe("diciembre de 2026");
        expect(formatPeriod("2026-07-01T00:00:00-06:00", "2027-01-01T00:00:00-06:00")).toBe(
            "julio – diciembre de 2026",
        );
        expect(formatPeriod("2026-11-01T00:00:00-06:00", "2027-02-01T00:00:00-06:00")).toBe(
            "noviembre de 2026 – enero de 2027",
        );
    });

    it("un rango que no son meses completos muestra días", () => {
        expect(formatPeriod("2026-12-10T00:00:00-06:00", "2026-12-16T00:00:00-06:00")).toContain("2026");
        expect(civilRangeLabel("2026-12-10", "2026-12-15")).toBe("10 dic – 15 dic de 2026");
    });

    it("formatMonth", () => {
        expect(formatMonth("2026-03")).toBe("marzo de 2026");
    });
});

describe("civilRangeLabel", () => {
    it("repite el año cuando el periodo cruza de año", () => {
        expect(civilRangeLabel("2026-12-20", "2027-01-05")).toBe("20 dic de 2026 – 5 ene de 2027");
    });
});

describe("formato de reportes por locale", () => {
    it("porcentaje con coma decimal y espacio previo al %", () => {
        setFormat({ locale: "es-ES", currency: "EUR" });
        expect(formatPercent(12.5)).toBe("12,5 %");
        setFormat({ locale: "pt-BR", currency: "BRL" });
        expect(formatPercent(12.5)).toBe("12,5 %");
        setFormat({ locale: "en-US", currency: "USD" });
        expect(formatPercent(12.5)).toBe("12.5 %");
    });

    it("rangos en es-* conservan el conector «de»", () => {
        setFormat({ locale: "es-ES", currency: "EUR" });
        expect(civilRangeLabel("2026-12-10", "2026-12-15")).toMatch(/^10 dic – 15 dic de 2026$/);
        expect(civilRangeLabel("2026-12-10", "2027-01-05")).toMatch(/^10 dic de 2026 – 5 ene de 2027$/);
    });

    it("en-US compone el rango con Intl, sin conectores en español", () => {
        setFormat({ locale: "en-US", currency: "USD" });
        expect(civilRangeLabel("2026-12-10", "2026-12-15")).toBe("Dec 10 – Dec 15, 2026");
        expect(civilRangeLabel("2026-12-10", "2027-01-05")).toBe("Dec 10, 2026 – Jan 5, 2027");
        expect(civilRangeLabel("2026-12-10", "2026-12-15")).not.toContain(" de ");
    });

    it("pt-BR compone el rango con su propio conector", () => {
        setFormat({ locale: "pt-BR", currency: "BRL" });
        const label = civilRangeLabel("2026-12-10", "2026-12-15");
        expect(label).toContain("10");
        expect(label).toContain("15");
        expect(label).toContain("2026");
        expect(label).toContain(" – ");
    });

    it("formatPeriod de varios meses sin año repetido en en-US", () => {
        setFormat({ locale: "en-US", currency: "USD" });
        expect(formatPeriod("2026-07-01T06:00:00.000Z", "2027-01-01T06:00:00.000Z")).toBe("July – December 2026");
        expect(formatMonth("2026-12")).toBe("December 2026");
    });
});

describe("series personales (F69 R20)", () => {
    it("una serie por categoría con el nombre del servidor y sin códigos ni ids", () => {
        const rows = [
            { category: "OTHER", categoryName: "Otro", totalInCents: 100 },
            { category: "d0000000-0000-4000-8000-000000000001", categoryName: "Mascotas", totalInCents: 200 },
            { category: "d0000000-0000-4000-8000-000000000002", categoryName: "Unknown", totalInCents: 300 },
        ];
        expect(movementSeries(rows).map((row) => row.label)).toEqual(["Otro", "Mascotas", "Sin nombre"]);
        expect(movementSeries(rows).map((row) => row.id)).toEqual(rows.map((row) => row.category));
    });
});
