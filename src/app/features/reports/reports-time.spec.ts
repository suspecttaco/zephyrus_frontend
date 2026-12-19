import {
    civilDaysBetween,
    civilOf,
    clampMonth,
    currentMonth,
    monthBounds,
    monthWindow,
    reportQuery,
    shiftMonth,
    windowFor,
} from "./reports-time";
import { setFormat } from "@app/shared";

const at = (iso: string) => new Date(iso);

describe("reports-time", () => {
    it.each([
        ["2026-12-15T18:00:00Z", "2026-12"],
        ["2027-01-01T03:00:00Z", "2026-12"],
        ["2027-01-01T06:00:00Z", "2027-01"],
        ["2026-03-31T23:00:00Z", "2026-03"],
    ])("mes en curso de %s en la zona de negocio → %s", (now, expected) => {
        expect(currentMonth(at(now))).toBe(expected);
    });

    it("monthBounds usa el inicio del primer día de cada mes con -06:00", () => {
        expect(monthBounds("2026-12")).toEqual({ from: "2026-12-01T00:00:00-06:00", to: "2027-01-01T00:00:00-06:00" });
    });

    it.each([
        ["3m", "2026-12-15T18:00:00Z", "2026-10-01T00:00:00-06:00", "2027-01-01T00:00:00-06:00"],
        ["6m", "2026-12-15T18:00:00Z", "2026-07-01T00:00:00-06:00", "2027-01-01T00:00:00-06:00"],
        ["12m", "2026-12-15T18:00:00Z", "2026-01-01T00:00:00-06:00", "2027-01-01T00:00:00-06:00"],
        ["3m", "2027-01-15T18:00:00Z", "2026-11-01T00:00:00-06:00", "2027-02-01T00:00:00-06:00"],
        ["6m", "2026-03-31T18:00:00Z", "2025-10-01T00:00:00-06:00", "2026-04-01T00:00:00-06:00"],
        ["12m", "2026-01-01T03:00:00Z", "2025-01-01T00:00:00-06:00", "2026-01-01T00:00:00-06:00"],
    ] as const)("ventana %s con ahora=%s", (period, now, from, to) => {
        expect(windowFor(period, at(now))).toEqual({ from, to });
    });

    it("ninguna ventana pasa de 366 días, ni en año bisiesto", () => {
        for (const now of ["2026-12-15T18:00:00Z", "2024-12-15T18:00:00Z", "2025-02-28T18:00:00Z"]) {
            const { from, to } = windowFor("12m", at(now));
            expect(civilDaysBetween(civilOf(from), civilOf(to))).toBeLessThanOrEqual(366);
        }
        const { from, to } = windowFor("12m", at("2024-12-15T18:00:00Z"));
        expect(civilDaysBetween(civilOf(from), civilOf(to))).toBe(366);
    });

    it("reportQuery nunca queda vacío: mes explícito o ventana con from/to", () => {
        const now = at("2026-12-15T18:00:00Z");
        expect(reportQuery({ period: "mes", month: null }, now)).toEqual({ mes: "2026-12" });
        expect(reportQuery({ period: "mes", month: "2026-09" }, now)).toEqual({ mes: "2026-09" });
        expect(reportQuery({ period: "6m", month: "2026-09" }, now)).toEqual({
            from: "2026-07-01T00:00:00-06:00",
            to: "2027-01-01T00:00:00-06:00",
        });
    });

    it("clampMonth ajusta a la ventana de 60 meses atrás y 1 adelante", () => {
        const now = at("2026-12-15T18:00:00Z");
        expect(monthWindow(now)).toEqual({ min: "2021-12", max: "2027-01" });
        expect(clampMonth("1999-01", now)).toBe("2021-12");
        expect(clampMonth("2030-05", now)).toBe("2027-01");
        expect(clampMonth("2026-06", now)).toBe("2026-06");
    });

    it("shiftMonth cruza años", () => {
        expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    });
});

describe("reports-time con la zona del usuario", () => {
    const edge = at("2026-12-01T06:30:00Z");

    it("el mes en curso del borde 2026-12-01T06:30Z es diciembre en Ciudad de México y noviembre en Mazatlán", () => {
        expect(currentMonth(edge)).toBe("2026-12");
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: "America/Mazatlan" });
        expect(currentMonth(edge)).toBe("2026-11");
    });

    it("los límites de mes y la ventana usan el desfase de la zona del usuario", () => {
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: "America/Mazatlan" });
        expect(monthBounds("2026-12")).toEqual({ from: "2026-12-01T00:00:00-07:00", to: "2027-01-01T00:00:00-07:00" });
        expect(windowFor("3m", edge)).toEqual({ from: "2026-09-01T00:00:00-07:00", to: "2026-12-01T00:00:00-07:00" });
        expect(civilOf("2026-12-01T06:30:00Z")).toBe("2026-11-30");
    });
});
