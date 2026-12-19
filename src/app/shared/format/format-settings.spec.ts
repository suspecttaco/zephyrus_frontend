import { computed } from "@angular/core";
import {
    DEFAULT_CURRENCY,
    DEFAULT_LOCALE,
    DEFAULT_TIME_ZONE,
    formatCurrency,
    formatLocale,
    formatTimeZone,
    resetFormat,
    resolveTimeZone,
    setFormat,
} from "./format-settings";
import { todayCivil } from "./civil-date";
import { formatDate } from "./date";
import { formatMoney } from "./money";
import { formatTime } from "./time";

describe("FormatSettings", () => {
    it("parte de es-MX y MXN", () => {
        expect(formatLocale()).toBe(DEFAULT_LOCALE);
        expect(formatCurrency()).toBe(DEFAULT_CURRENCY);
        expect([DEFAULT_LOCALE, DEFAULT_CURRENCY]).toEqual(["es-MX", "MXN"]);
    });

    it("setFormat cambia las dos señales y resetFormat las devuelve al defecto", () => {
        setFormat({ locale: "en-US", currency: "USD" });
        expect(formatLocale()).toBe("en-US");
        expect(formatCurrency()).toBe("USD");
        resetFormat();
        expect(formatLocale()).toBe("es-MX");
        expect(formatCurrency()).toBe("MXN");
    });

    it("un computed que llama a formatMoney reacciona al cambio", () => {
        const text = computed(() => formatMoney(123456));
        expect(text()).toBe("$1,234.56");
        setFormat({ locale: "en-US", currency: "USD" });
        expect(text()).toBe("$1,234.56");
        setFormat({ locale: "pt-BR", currency: "BRL" });
        expect(text()).toContain("1.234,56");
    });

    it("la configuración global de pruebas restablece el formato entre especificaciones", () => {
        setFormat({ locale: "en-US", currency: "USD" });
        expect(formatLocale()).toBe("en-US");
    });

    it("...y la siguiente especificación vuelve a partir del defecto", () => {
        expect(formatLocale()).toBe("es-MX");
    });
});

describe("zona horaria del estado de formato", () => {
    const INSTANT = new Date("2026-12-18T06:30:00Z");

    it("parte de America/Mexico_City y resetFormat la restablece", () => {
        expect(DEFAULT_TIME_ZONE).toBe("America/Mexico_City");
        expect(formatTimeZone()).toBe("America/Mexico_City");
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: "America/Mazatlan" });
        expect(formatTimeZone()).toBe("America/Mazatlan");
        resetFormat();
        expect(formatTimeZone()).toBe("America/Mexico_City");
    });

    it("setFormat sin zona deja la vigente", () => {
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: "America/Mazatlan" });
        setFormat({ locale: "en-US", currency: "USD" });
        expect(formatTimeZone()).toBe("America/Mazatlan");
    });

    it("una zona explícita gana al estado y la indefinida usa la del usuario", () => {
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: "America/Mazatlan" });
        expect(resolveTimeZone("Asia/Tokyo")).toBe("Asia/Tokyo");
        expect(resolveTimeZone(undefined)).toBe("America/Mazatlan");
    });

    it.each([
        ["America/Mexico_City", "2026-12-18", "00:30", "Hoy", "Ayer"],
        ["America/Mazatlan", "2026-12-17", "23:30", "18 dic", "Hoy"],
    ])("con %s: hoy %s, hora %s; el 18 se lee «%s» y el 17 «%s»", (zone, today, time, day18, day17) => {
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: zone });
        expect(todayCivil(INSTANT, undefined)).toBe(today);
        expect(formatTime(INSTANT)).toBe(time);
        expect(formatDate("2026-12-18", { now: INSTANT })).toBe(day18);
        expect(formatDate("2026-12-17", { now: INSTANT })).toBe(day17);
    });

    it("un computed que llama a todayCivil y a formatTime reacciona al cambio de zona sin reconstruirse", () => {
        const today = computed(() => todayCivil(INSTANT, undefined));
        const time = computed(() => formatTime(INSTANT));
        expect([today(), time()]).toEqual(["2026-12-18", "00:30"]);
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: "America/Mazatlan" });
        expect([today(), time()]).toEqual(["2026-12-17", "23:30"]);
    });

    it("una zona explícita ignora el estado", () => {
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: "Asia/Tokyo" });
        expect(todayCivil(INSTANT, "America/Mexico_City")).toBe("2026-12-18");
        expect(formatTime(INSTANT, { timeZone: "America/Mazatlan" })).toBe("23:30");
    });
});
