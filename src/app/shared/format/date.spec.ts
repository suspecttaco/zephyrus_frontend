import { formatDate } from "./date";
import { resetFormat, setFormat } from "./format-settings";

const MX = "America/Mexico_City";
const NOW = new Date("2026-12-05T18:00:00Z");
const ctx = { now: NOW, timeZone: MX };

describe("formatDate: día civil", () => {
    it.each([
        ["2026-12-05", "Hoy"],
        ["2026-12-04", "Ayer"],
        ["2026-12-06", "6 dic"],
        ["2026-12-02", "2 dic"],
        ["2026-09-15", "15 sep"],
        ["2025-12-02", "2 dic 2025"],
        ["2028-02-29", "29 feb 2028"],
    ])("short %s → %s", (value, expected) => {
        expect(formatDate(value, ctx)).toBe(expected);
    });

    it.each(["2026-02-30", "2026-13-01", "2027-02-29", "hoy", "", "2026-1-1", "2026-12-05 "])(
        "%j lanza RangeError",
        (value) => {
            expect(() => formatDate(value, ctx)).toThrow(RangeError);
        },
    );

    it("el día civil no se desplaza con la zona horaria", () => {
        for (const timeZone of ["UTC", MX, "Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
            expect(formatDate("2026-12-02", { now: NOW, timeZone }, "medium")).toBe("2 dic 2026");
        }
    });
});

describe("formatDate: instante", () => {
    it("convierte al día civil de la zona: 05:30Z es el 2 dic en Ciudad de México y el 3 en UTC", () => {
        const value = "2026-12-03T05:30:00Z";
        expect(formatDate(value, { now: NOW, timeZone: MX })).toBe("2 dic");
        expect(formatDate(value, { now: NOW, timeZone: "UTC" })).toBe("3 dic");
    });

    it("medianoche local: 06:00:00Z abre el día de hoy y 05:59:59Z cierra ayer", () => {
        const now = new Date("2026-12-05T20:00:00Z");
        const c = { now, timeZone: MX };
        expect(formatDate("2026-12-05T06:00:00Z", c)).toBe("Hoy");
        expect(formatDate("2026-12-05T05:59:59Z", c)).toBe("Ayer");
    });

    it("acepta offsets y objetos Date", () => {
        expect(formatDate("2026-12-05T01:00:00-06:00", ctx)).toBe("Hoy");
        expect(formatDate(new Date("2026-12-04T20:00:00Z"), ctx)).toBe("Ayer");
    });

    it("cambio de año: 1 ene contra 31 dic es «Ayer»; y un 2 dic del año anterior lleva año", () => {
        const now = new Date("2027-01-01T18:00:00Z");
        expect(formatDate("2026-12-31T18:00:00Z", { now, timeZone: MX })).toBe("Ayer");
        expect(formatDate("2026-12-31", { now, timeZone: MX }, "medium")).toBe("31 dic 2026");
        expect(formatDate("2026-12-02", { now, timeZone: MX })).toBe("2 dic 2026");
        expect(formatDate("2027-01-02", { now, timeZone: MX })).toBe("2 ene");
    });

    it("año bisiesto", () => {
        const now = new Date("2028-03-01T18:00:00Z");
        expect(formatDate("2028-02-29", { now, timeZone: MX })).toBe("Ayer");
        expect(formatDate("2028-02-28", { now, timeZone: MX })).toBe("28 feb");
    });

    it.each(["2026-12-02T10:00:00", "2026-12-02T10:00", "hoy", "2026-12-02T25:00:00Z"])(
        "%j lanza RangeError (sin zona o inválido)",
        (value) => {
            expect(() => formatDate(value, ctx)).toThrow(RangeError);
        },
    );

    it("un Date inválido lanza RangeError", () => {
        expect(() => formatDate(new Date("x"), ctx)).toThrow(RangeError);
    });
});

describe("formatDate: estilos", () => {
    it("medium nunca es relativo", () => {
        expect(formatDate("2026-12-05", ctx, "medium")).toBe("5 dic 2026");
        expect(formatDate("2026-12-04", ctx, "medium")).toBe("4 dic 2026");
    });

    it("day nunca es relativo ni lleva año, aunque el año difiera", () => {
        expect(formatDate("2026-12-04", ctx, "day")).toBe("4 dic");
        expect(formatDate("2026-12-05", ctx, "day")).toBe("5 dic");
        expect(formatDate("2027-01-28", ctx, "day")).toBe("28 ene");
        expect(formatDate("2025-03-01", ctx, "day")).toBe("1 mar");
    });

    it("long: día de la semana, y año solo si difiere", () => {
        expect(formatDate("2026-12-05", ctx, "long")).toBe("Sábado, 5 de diciembre");
        expect(formatDate("2025-03-01", ctx, "long")).toBe("Sábado, 1 de marzo de 2025");
        expect(formatDate("2026-12-06", ctx, "long")).toBe("Domingo, 6 de diciembre");
    });

    it("los doce meses de es-MX equivalen a las tablas históricas", () => {
        const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
        const long = [
            "enero",
            "febrero",
            "marzo",
            "abril",
            "mayo",
            "junio",
            "julio",
            "agosto",
            "septiembre",
            "octubre",
            "noviembre",
            "diciembre",
        ];
        months.forEach((month, index) => {
            const value = `2026-${String(index + 1).padStart(2, "0")}-20`;
            const now = new Date("2026-06-01T12:00:00Z");
            expect(formatDate(value, { now, timeZone: "UTC" })).toBe(`20 ${month}`);
            expect(formatDate(value, { now, timeZone: "UTC" }, "long")).toMatch(
                new RegExp(`^[A-ZÁÉÍÓÚ][a-zéáíóú]+, 20 de ${long[index]}$`),
            );
        });
    });

    it("los siete días de la semana de es-MX equivalen a la tabla histórica", () => {
        const weekdays = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
        weekdays.forEach((weekday, index) => {
            const value = `2026-12-${String(6 + index).padStart(2, "0")}`;
            expect(formatDate(value, ctx, "long")).toMatch(
                new RegExp(`^${weekday}, ${String(6 + index)} de diciembre$`),
            );
        });
    });
});

describe("formatDate: locales", () => {
    afterEach(resetFormat);

    const LOCALES = ["es-MX", "es-ES", "es-AR", "es-CO", "en-US", "en-GB", "pt-BR"];
    const PAST = "2025-09-06";

    it.each(LOCALES)("%s: tres estilos con el día y el año correctos", (locale) => {
        const options = { ...ctx, locale };
        const medium = formatDate(PAST, options, "medium");
        expect(medium).toMatch(/\b6\b/);
        expect(medium).toContain("2025");
        expect(formatDate(PAST, options)).toContain("2025");
        expect(formatDate("2026-12-06", options)).not.toContain("2026");
        const long = formatDate("2026-12-06", options, "long");
        expect(long).toMatch(/\b6\b/);
        expect(long.charAt(0)).toBe(long.charAt(0).toLocaleUpperCase(locale));
        expect(formatDate(PAST, options, "long")).toContain("2025");
    });

    it.each([
        ["es-MX", "Hoy", "Ayer"],
        ["es-ES", "Hoy", "Ayer"],
        ["en-US", "Today", "Yesterday"],
        ["en-GB", "Today", "Yesterday"],
        ["pt-BR", "Hoje", "Ontem"],
    ])("%s: «Hoy» y «Ayer» localizados", (locale, today, yesterday) => {
        const options = { ...ctx, locale };
        expect(formatDate("2026-12-05", options)).toBe(today);
        expect(formatDate("2026-12-04", options)).toBe(yesterday);
        expect(formatDate("2026-12-05", options, "medium")).not.toBe(today);
    });

    it("en-US escribe el mes antes del día y sin «de»", () => {
        const options = { ...ctx, locale: "en-US" };
        expect(formatDate("2026-12-06", options)).toBe("Dec 6");
        expect(formatDate("2026-12-06", options, "long")).toBe("Sunday, December 6");
    });

    it("usa el locale vigente cuando no se pasa uno explícito", () => {
        setFormat({ locale: "en-US", currency: "MXN" });
        expect(formatDate("2026-12-06", ctx)).toBe("Dec 6");
        setFormat({ locale: "pt-BR", currency: "MXN" });
        expect(formatDate("2026-12-05", ctx)).toBe("Hoje");
    });

    it("el día civil no cambia con la zona en ningún locale", () => {
        for (const locale of LOCALES) {
            const reference = formatDate("2026-12-02", { now: NOW, timeZone: MX, locale }, "medium");
            for (const timeZone of ["UTC", "Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
                expect(formatDate("2026-12-02", { now: NOW, timeZone, locale }, "medium")).toBe(reference);
            }
        }
    });
});
