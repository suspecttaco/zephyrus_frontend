import { computed } from "@angular/core";
import {
    DEFAULT_CURRENCY,
    DEFAULT_LOCALE,
    formatCurrency,
    formatLocale,
    resetFormat,
    setFormat,
} from "./format-settings";
import { formatMoney } from "./money";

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
