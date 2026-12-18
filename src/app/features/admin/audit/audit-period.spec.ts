import { periodToRange, validateRange } from "./audit-period";

const ZONE = "America/Mexico_City";
const NOW = new Date("2026-12-16T18:00:00Z");

describe("periodToRange", () => {
    it("todo no limita", () => {
        expect(periodToRange("todo", "", "", NOW, ZONE)).toEqual({});
    });

    it("hoy empieza a la medianoche civil de Ciudad de México", () => {
        expect(periodToRange("hoy", "", "", NOW, ZONE)).toEqual({ from: "2026-12-16T00:00:00-06:00" });
        expect(periodToRange("hoy", "", "", new Date("2026-12-17T03:30:00Z"), ZONE)).toEqual({
            from: "2026-12-16T00:00:00-06:00",
        });
    });

    it("7 y 30 días restan los días al instante actual", () => {
        expect(periodToRange("7d", "", "", NOW, ZONE)).toEqual({ from: "2026-12-09T18:00:00.000Z" });
        expect(periodToRange("30d", "", "", NOW, ZONE)).toEqual({ from: "2026-11-16T18:00:00.000Z" });
    });

    it("el rango personalizado incluye el día «Hasta» enviando el siguiente como `to`", () => {
        expect(periodToRange("rango", "2026-12-01", "2026-12-10", NOW, ZONE)).toEqual({
            from: "2026-12-01T00:00:00-06:00",
            to: "2026-12-11T00:00:00-06:00",
        });
    });

    it("cruza el fin de mes y el de año", () => {
        expect(periodToRange("rango", "2026-12-20", "2026-12-31", NOW, ZONE)).toEqual({
            from: "2026-12-20T00:00:00-06:00",
            to: "2027-01-01T00:00:00-06:00",
        });
        expect(periodToRange("rango", "2026-02-27", "2026-02-28", NOW, ZONE).to).toBe("2026-03-01T00:00:00-06:00");
    });

    it("un mismo día de inicio y fin es un rango de 24 horas", () => {
        expect(periodToRange("rango", "2026-12-05", "2026-12-05", NOW, ZONE)).toEqual({
            from: "2026-12-05T00:00:00-06:00",
            to: "2026-12-06T00:00:00-06:00",
        });
    });

    it("con un solo extremo envía solo ese", () => {
        expect(periodToRange("rango", "2026-12-05", "", NOW, ZONE)).toEqual({ from: "2026-12-05T00:00:00-06:00" });
        expect(periodToRange("rango", "", "2026-12-05", NOW, ZONE)).toEqual({ to: "2026-12-06T00:00:00-06:00" });
    });
});

describe("validateRange", () => {
    it("«Desde» posterior a «Hasta» es un error local", () => {
        expect(validateRange("rango", "2026-12-10", "2026-12-01")).toBe("“Desde” debe ser anterior a “Hasta”.");
    });

    it("fechas iguales, ordenadas, incompletas o fuera del rango no dan error", () => {
        expect(validateRange("rango", "2026-12-01", "2026-12-01")).toBeNull();
        expect(validateRange("rango", "2026-12-01", "2026-12-10")).toBeNull();
        expect(validateRange("rango", "2026-12-10", "")).toBeNull();
        expect(validateRange("7d", "2026-12-10", "2026-12-01")).toBeNull();
    });
});
