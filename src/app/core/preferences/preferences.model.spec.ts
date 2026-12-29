import {
    DEFAULT_PREFERENCES,
    DEFAULT_REMINDERS,
    isCurrencyCode,
    isLocaleCode,
    isTheme,
    isTimeZoneCode,
    normalizePreferences,
} from "./preferences.model";

const VALID = {
    userId: "u1",
    currency: "USD",
    locale: "en-US",
    theme: "DARK",
    timeZone: "America/Mazatlan",
    updatedAt: "2026-12-15T18:00:00.000Z",
};

describe("normalizePreferences", () => {
    it("conserva una respuesta válida", () => {
        expect(normalizePreferences(VALID)).toEqual({
            currency: "USD",
            locale: "en-US",
            theme: "DARK",
            palette: "bosque",
            timeZone: "America/Mazatlan",
            ...DEFAULT_REMINDERS,
            updatedAt: "2026-12-15T18:00:00.000Z",
        });
    });

    it("los valores de fábrica conservan updatedAt nulo", () => {
        expect(
            normalizePreferences({
                ...VALID,
                currency: "MXN",
                locale: "es-MX",
                theme: "LIGHT",
                timeZone: "America/Mexico_City",
                updatedAt: null,
            }),
        ).toEqual({
            ...DEFAULT_PREFERENCES,
            updatedAt: null,
        });
    });

    it.each([
        [{ currency: "XXX" }, { currency: "MXN", locale: "en-US", theme: "DARK" }],
        [{ currency: "usd" }, { currency: "MXN", locale: "en-US", theme: "DARK" }],
        [{ currency: 5 }, { currency: "MXN", locale: "en-US", theme: "DARK" }],
        [{ locale: "zz-ZZ" }, { currency: "USD", locale: "es-MX", theme: "DARK" }],
        [{ locale: "no es un locale" }, { currency: "USD", locale: "es-MX", theme: "DARK" }],
        [{ locale: null }, { currency: "USD", locale: "es-MX", theme: "DARK" }],
        [{ theme: "NOPE" }, { currency: "USD", locale: "en-US", theme: "LIGHT" }],
        [{ theme: "dark" }, { currency: "USD", locale: "en-US", theme: "LIGHT" }],
    ])("la clave inválida %j se sustituye sola", (patch, expected) => {
        expect(normalizePreferences({ ...VALID, ...patch })).toMatchObject(expected);
    });

    it.each([
        [{ timeZone: "Marte/Olympus" }, "America/Mexico_City"],
        [{ timeZone: "" }, "America/Mexico_City"],
        [{ timeZone: 7 }, "America/Mexico_City"],
        [{ timeZone: null }, "America/Mexico_City"],
        [{ timeZone: "Asia/Kolkata" }, "Asia/Kolkata"],
    ])("la zona %j se valida sola: da %s y no descarta moneda ni tema", (patch, zone) => {
        expect(normalizePreferences({ ...VALID, ...patch })).toMatchObject({
            timeZone: zone,
            currency: "USD",
            theme: "DARK",
        });
    });

    it("una respuesta sin la llave de zona usa el defecto", () => {
        const { timeZone: _omitted, ...legacy } = VALID;
        expect(normalizePreferences(legacy).timeZone).toBe("America/Mexico_City");
    });

    it.each([null, undefined, 42, "texto", []])("una respuesta que no es un objeto (%j) da los defectos", (raw) => {
        expect(normalizePreferences(raw)).toEqual({ ...DEFAULT_PREFERENCES, updatedAt: null });
    });

    it("un updatedAt que no es texto se trata como nulo", () => {
        expect(normalizePreferences({ ...VALID, updatedAt: 5 }).updatedAt).toBeNull();
    });
});

describe("validadores", () => {
    it("moneda", () => {
        expect(isCurrencyCode("COP")).toBe(true);
        expect(["", "XXX", "mxn", "MXNN", null].some((value) => isCurrencyCode(value))).toBe(false);
    });

    it("locale", () => {
        expect(["es-MX", "en-US", "pt-BR", "es-ES"].every((value) => isLocaleCode(value))).toBe(true);
        expect(["", "zz-ZZ", "###", 3].some((value) => isLocaleCode(value))).toBe(false);
    });

    it("zona horaria: valida con Intl y no contra el catálogo", () => {
        expect(["America/Mazatlan", "UTC", "Asia/Kolkata", "Pacific/Kiritimati"].every((v) => isTimeZoneCode(v))).toBe(
            true,
        );
        expect(["", "Marte/Olympus", "mexico city", 3, null].some((v) => isTimeZoneCode(v))).toBe(false);
    });

    it("tema", () => {
        expect(["LIGHT", "DARK", "SYSTEM"].every((value) => isTheme(value))).toBe(true);
        expect(["light", "NOPE", null].some((value) => isTheme(value))).toBe(false);
    });
});

describe("normalizePreferences: paleta (F61 R15)", () => {
    it.each([
        ["BOSQUE", "bosque"],
        ["MARINO", "marino"],
        ["ARCILLA", "arcilla"],
        ["CIRUELA", "ciruela"],
    ])("%s del servidor es la paleta %s", (palette, expected) => {
        expect(normalizePreferences({ ...VALID, palette }).palette).toBe(expected);
    });

    it.each([undefined, null, "", "BBVA", 3])("%j cae en la base sin descartar el resto", (palette) => {
        expect(normalizePreferences({ ...VALID, palette })).toMatchObject({ palette: "bosque", currency: "USD" });
    });
});

describe("recordatorios (F68 R8-R10)", () => {
    const KEYS = {
        reminderLeadDays: 3,
        cardCutOffReminders: true,
        cardPaymentReminders: true,
        installmentChargeReminders: true,
        recurringPaymentReminders: true,
        debtReminders: true,
    };

    it("sin las claves usa los valores de fábrica", () => {
        expect(normalizePreferences({})).toMatchObject(KEYS);
    });

    it("conserva lo que manda el servidor, incluidos 0, 30 y los apagados", () => {
        expect(normalizePreferences({ reminderLeadDays: 0, debtReminders: false })).toMatchObject({
            reminderLeadDays: 0,
            debtReminders: false,
            cardCutOffReminders: true,
        });
        expect(normalizePreferences({ reminderLeadDays: 30 }).reminderLeadDays).toBe(30);
    });

    it.each([-1, 31, 2.5, "7", null])("la antelación %j no válida cae en 3 sin descartar el resto", (value) => {
        expect(normalizePreferences({ reminderLeadDays: value, cardPaymentReminders: false })).toMatchObject({
            reminderLeadDays: 3,
            cardPaymentReminders: false,
        });
    });
});
