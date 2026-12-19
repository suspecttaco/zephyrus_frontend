import { setFormat } from "./format-settings";
import { formatTime } from "./time";

describe("formatTime", () => {
    const cases: [string, string | undefined, string][] = [
        ["2026-12-15T18:05:00.000Z", "America/Mexico_City", "12:05"],
        ["2026-12-15T18:05:00.000Z", "UTC", "18:05"],
        ["2026-12-15T18:05:00.000Z", "Asia/Tokyo", "03:05"],
        ["2026-12-15T06:00:00.000Z", "America/Mexico_City", "00:00"],
        ["2026-12-15T05:59:00.000Z", "America/Mexico_City", "23:59"],
        ["2026-12-15T23:30:00-06:00", "America/Mexico_City", "23:30"],
    ];

    it.each(cases)("%s en %s → %s", (value, timeZone, expected) => {
        expect(formatTime(value, { timeZone })).toBe(expected);
    });

    it("acepta una fecha y usa 24 horas sin a. m. ni p. m.", () => {
        expect(formatTime(new Date("2026-12-15T21:07:00Z"), { timeZone: "UTC" })).toBe("21:07");
    });

    it("rechaza un valor que no es una hora", () => {
        expect(() => formatTime("no es una hora")).toThrow(RangeError);
    });

    it.each(["es-MX", "es-ES", "es-AR", "es-CO", "en-US", "en-GB", "pt-BR"])(
        "%s usa 24 horas y la hora correcta de la zona",
        (locale) => {
            expect(formatTime("2026-12-15T21:07:00Z", { timeZone: "UTC", locale })).toMatch(/^21[:.]07$/);
            expect(formatTime("2026-12-15T18:05:00Z", { timeZone: "America/Mexico_City", locale })).toMatch(
                /^12[:.]05$/,
            );
        },
    );

    it("sigue el locale vigente de la preferencia", () => {
        setFormat({ locale: "en-GB", currency: "GBP" });
        expect(formatTime("2026-12-15T21:07:00Z", { timeZone: "UTC" })).toBe("21:07");
    });

    it("sin zona explícita usa la del usuario y no la del dispositivo", () => {
        const instant = "2026-12-18T06:30:00Z";
        expect(formatTime(instant)).toBe("00:30");
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: "America/Mazatlan" });
        expect(formatTime(instant)).toBe("23:30");
    });
});
