import { expect, test } from "@playwright/test";
import { preferencesApi } from "./support/preferences";
import { loginViaApi, newUser, registerViaApi } from "./support/users";

const CURRENCIES = [
    "ARS",
    "AUD",
    "BRL",
    "CAD",
    "CHF",
    "COP",
    "CRC",
    "DOP",
    "EUR",
    "GBP",
    "GTQ",
    "MXN",
    "PEN",
    "USD",
    "UYU",
];
const LOCALES = ["en-GB", "en-US", "es-AR", "es-CO", "es-ES", "es-MX", "pt-BR"];

test.describe("contrato de preferencias (sin interfaz)", () => {
    test("un usuario nuevo recibe los valores por defecto con updatedAt nulo", async ({ request }) => {
        const user = await registerViaApi(request, newUser());
        const api = await preferencesApi(request, user);
        expect(await api.get()).toEqual({
            userId: api.userId,
            currency: "MXN",
            theme: "LIGHT",
            locale: "es-MX",
            timeZone: "America/Mexico_City",
            palette: "BOSQUE",
            reminderLeadDays: 3,
            cardCutOffReminders: true,
            cardPaymentReminders: true,
            installmentChargeReminders: true,
            recurringPaymentReminders: true,
            debtReminders: true,
            updatedAt: null,
        });
    });

    test("la paleta se guarda, null la reinicia y un valor fuera del catálogo responde 400", async ({ request }) => {
        const api = await preferencesApi(request, await registerViaApi(request, newUser()));
        for (const palette of ["MARINO", "ARCILLA", "CIRUELA", "BOSQUE"]) {
            expect((await api.set({ palette })).palette).toBe(palette);
        }
        await api.set({ palette: "CIRUELA", theme: "DARK" });
        const reset = await api.set({ palette: null });
        expect([reset.palette, reset.theme]).toEqual(["BOSQUE", "DARK"]);
        const invalid = await api.raw("PATCH", { palette: "marino" });
        expect(invalid.status).toBe(400);
        const details = (invalid.body as { error: { details: { field: string }[] } }).error.details;
        expect(details.map((detail) => detail.field)).toEqual(["palette"]);
    });

    test("los recordatorios se guardan por clave, null vuelve al defecto y la antelación va de 0 a 30", async ({
        request,
    }) => {
        const api = await preferencesApi(request, await registerViaApi(request, newUser()));
        const saved = await api.raw("PATCH", { reminderLeadDays: 0, debtReminders: false });
        expect(saved.body).toMatchObject({ reminderLeadDays: 0, debtReminders: false, cardCutOffReminders: true });
        const reset = await api.raw("PATCH", { reminderLeadDays: null, debtReminders: null });
        expect(reset.body).toMatchObject({ reminderLeadDays: 3, debtReminders: true });
        for (const reminderLeadDays of [-1, 31]) {
            expect((await api.raw("PATCH", { reminderLeadDays })).status).toBe(400);
        }
    });

    test("el PATCH es parcial y null reinicia esa clave", async ({ request }) => {
        const api = await preferencesApi(request, await registerViaApi(request, newUser()));
        const first = await api.set({ currency: "USD" });
        expect([first.currency, first.locale, first.theme]).toEqual(["USD", "es-MX", "LIGHT"]);
        expect(first.updatedAt).not.toBeNull();
        const second = await api.set({ locale: "en-US", theme: "DARK" });
        expect([second.currency, second.locale, second.theme]).toEqual(["USD", "en-US", "DARK"]);
        const reset = await api.set({ currency: null });
        expect([reset.currency, reset.locale, reset.theme]).toEqual(["MXN", "en-US", "DARK"]);
        const all = await api.set({ currency: null, locale: null, theme: null });
        expect([all.currency, all.locale, all.theme]).toEqual(["MXN", "es-MX", "LIGHT"]);
    });

    test("un cambio sin efecto responde 200 sin tocar updatedAt", async ({ request }) => {
        const api = await preferencesApi(request, await registerViaApi(request, newUser()));
        const first = await api.set({ currency: "EUR" });
        const again = await api.set({ currency: "EUR" });
        expect(again.updatedAt).toBe(first.updatedAt);
    });

    test("400 por campo y por cuerpo vacío", async ({ request }) => {
        const api = await preferencesApi(request, await registerViaApi(request, newUser()));
        const fields = await api.raw("PATCH", { currency: "usd", locale: "fr-FR", theme: "NOPE", x: 1 });
        expect(fields.status).toBe(400);
        const details = (fields.body as { error: { details: { field: string; message: string }[] } }).error.details;
        expect(details.map((detail) => detail.field).sort()).toEqual(["currency", "locale", "theme", "x"]);
        const empty = await api.raw("PATCH", {});
        expect(empty.status).toBe(400);
        expect((empty.body as { error: { details: { field: string }[] } }).error.details[0]?.field).toBe("body");
    });

    test("404 uniforme con el id de otro usuario, uno inexistente y uno mal formado", async ({ request }) => {
        const api = await preferencesApi(request, await registerViaApi(request, newUser()));
        const other = await preferencesApi(request, await registerViaApi(request, newUser("Otra Persona")));
        for (const id of [other.userId, "00000000-0000-4000-8000-000000000000", "abc"]) {
            expect((await api.raw("GET", undefined, id)).status).toBe(404);
            expect((await api.raw("PATCH", { currency: "USD" }, id)).status).toBe(404);
        }
        expect((await other.get()).currency).toBe("MXN");
    });

    test("401 sin token", async ({ request }) => {
        const api = await preferencesApi(request, await registerViaApi(request, newUser()));
        expect((await request.get(`/api/v1/usuarios/${api.userId}/preferencias`)).status()).toBe(401);
        expect((await request.get("/api/v1/monedas")).status()).toBe(401);
        expect((await request.get("/api/v1/locales")).status()).toBe(401);
    });

    test("los catálogos traen 15 monedas y 7 locales", async ({ request }) => {
        const token = await loginViaApi(request, await registerViaApi(request, newUser()));
        const headers = { Authorization: `Bearer ${token}` };
        const currencies = (await (await request.get("/api/v1/monedas", { headers })).json()) as {
            data: { code: string; minorUnits: number }[];
        };
        expect(currencies.data.map((item) => item.code)).toEqual(CURRENCIES);
        expect(new Set(currencies.data.map((item) => item.minorUnits))).toEqual(new Set([2]));
        const locales = (await (await request.get("/api/v1/locales", { headers })).json()) as {
            data: { code: string }[];
        };
        expect(locales.data.map((item) => item.code)).toEqual(LOCALES);
    });
});
