import {
    addCivilDays,
    civilDaysBetween,
    civilNoonIso,
    civilStartIso,
    isCivilDate,
    todayCivil,
    zoneOffsetMinutes,
} from "./civil-date";
import { setFormat } from "./format-settings";

const MEXICO = "America/Mexico_City";

describe("addCivilDays", () => {
    it.each([
        ["2026-12-31", 1, "2027-01-01"],
        ["2028-02-28", 1, "2028-02-29"],
        ["2026-02-28", 1, "2026-03-01"],
        ["2026-12-06", 1, "2026-12-07"],
        ["2026-03-01", -1, "2026-02-28"],
        ["2026-12-06", 0, "2026-12-06"],
    ])("%s %i día(s) → %s", (civil, days, expected) => {
        expect(addCivilDays(civil, days)).toBe(expected);
    });

    it("rechaza un texto que no es fecha civil", () => {
        expect(() => addCivilDays("2026-2-3", 1)).toThrow(RangeError);
    });
});

describe("civilStartIso y civilNoonIso", () => {
    it.each([
        ["2026-12-06", MEXICO, "2026-12-06T00:00:00-06:00"],
        ["2026-12-06", "America/New_York", "2026-12-06T00:00:00-05:00"],
        ["2026-07-06", "America/New_York", "2026-07-06T00:00:00-04:00"],
        ["2026-12-06", "Asia/Kolkata", "2026-12-06T00:00:00+05:30"],
        ["2026-12-06", "UTC", "2026-12-06T00:00:00+00:00"],
    ])("inicio de %s en %s → %s", (civil, zone, expected) => {
        expect(civilStartIso(civil, zone)).toBe(expected);
    });

    it("el mediodía usa el desfase real de la zona en esa fecha", () => {
        expect(civilNoonIso("2026-11-01", MEXICO)).toBe("2026-11-01T12:00:00-06:00");
        expect(civilNoonIso("2026-07-01", MEXICO)).toBe("2026-07-01T12:00:00-06:00");
        expect(civilNoonIso("2026-07-01", "America/New_York")).toBe("2026-07-01T12:00:00-04:00");
    });

    it("en el día de cambio de horario toma el desfase de la hora pedida", () => {
        expect(civilStartIso("2026-03-08", "America/New_York")).toBe("2026-03-08T00:00:00-05:00");
        expect(civilNoonIso("2026-03-08", "America/New_York")).toBe("2026-03-08T12:00:00-04:00");
    });
});

describe("todayCivil", () => {
    it("usa la zona, no la de UTC: a las 03:00Z del 7 aún es 6 en Ciudad de México", () => {
        expect(todayCivil(new Date("2026-12-07T03:00:00Z"), MEXICO)).toBe("2026-12-06");
        expect(todayCivil(new Date("2026-12-07T03:00:00Z"), "UTC")).toBe("2026-12-07");
    });
});

describe("isCivilDate", () => {
    it.each([
        ["2026-12-06", true],
        ["2028-02-29", true],
        ["2026-02-30", false],
        ["2026-2-3", false],
        ["", false],
        ["2026-13-01", false],
        ["2026-12-06T00:00:00", false],
    ])("%j → %s", (value, expected) => {
        expect(isCivilDate(value)).toBe(expected);
    });
});

describe("civil-date con la zona del usuario", () => {
    const INSTANT = new Date("2026-12-18T06:30:00Z");

    it.each([
        ["America/Mexico_City", "2026-12-18", "2026-12-18T00:00:00-06:00"],
        ["America/Mazatlan", "2026-12-17", "2026-12-18T00:00:00-07:00"],
    ])("con %s: hoy %s y el inicio del 18 es %s", (zone, today, start) => {
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: zone });
        expect(todayCivil(INSTANT, undefined)).toBe(today);
        expect(civilStartIso("2026-12-18", undefined)).toBe(start);
        expect(civilNoonIso("2026-12-18", undefined)).toBe(start.replace("T00:00", "T12:00"));
    });

    it("zoneOffsetMinutes: invierno y verano, media hora y UTC", () => {
        expect(zoneOffsetMinutes(INSTANT, "America/Mazatlan")).toBe(-420);
        expect(zoneOffsetMinutes(new Date("2026-01-15T12:00:00Z"), "Europe/Madrid")).toBe(60);
        expect(zoneOffsetMinutes(new Date("2026-07-15T12:00:00Z"), "Europe/Madrid")).toBe(120);
        expect(zoneOffsetMinutes(INSTANT, "Asia/Kolkata")).toBe(330);
        expect(zoneOffsetMinutes(INSTANT, "UTC")).toBe(0);
    });
});

describe("civilDaysBetween", () => {
    it.each([
        ["2026-12-19", "2026-12-28", 9],
        ["2026-12-19", "2027-01-28", 40],
        ["2026-12-28", "2026-12-19", -9],
        ["2028-02-28", "2028-03-01", 2],
        ["2027-02-28", "2027-03-01", 1],
        ["2026-12-19", "2026-12-19", 0],
    ])("de %s a %s hay %i días", (from, to, days) => {
        expect(civilDaysBetween(from, to)).toBe(days);
    });

    it("rechaza una fecha civil no válida", () => {
        expect(() => civilDaysBetween("hoy", "2026-12-19")).toThrow(RangeError);
    });
});
