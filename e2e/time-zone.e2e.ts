import { expect, test, type Page } from "@playwright/test";
import {
    fillLogin,
    goHome,
    goToProfile,
    isDesktop,
    mockUnreadCount,
    signIn,
    signOut,
    greeting,
} from "./support/access";
import { expectTouchTarget } from "./support/geometry";
import { preferencesApi, setPreferencesViaApi, watchPreferences } from "./support/preferences";
import {
    civilDayIn,
    DEFAULT_ZONE,
    defaultZoneButton,
    headerDateIn,
    MINUS,
    proposal,
    waitForZones,
    zoneSearch,
    zoneSelect,
    ZONES_URL,
} from "./support/time-zone";
import { newUser, registerViaApi, type TestUser } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const PREFERENCES = /\/api\/v1\/usuarios\/[^/]+\/preferencias$/;
const MAZATLAN = "America/Mazatlan";
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const save = (page: Page) => page.getByRole("button", { name: "Guardar preferencias" });

// Con updatedAt nulo el primer guardado de la cuenta añade el tema vigente; se fija un valor antes para ver el cuerpo exacto.
async function start(page: Page, request: Request, preferences: { timeZone?: string } = {}): Promise<TestUser> {
    const user = await registerViaApi(request, newUser());
    await setPreferencesViaApi(request, user, { currency: "MXN", ...preferences });
    await mockUnreadCount(page, 0);
    return user;
}

async function toProfile(page: Page, user: TestUser): Promise<void> {
    await signIn(page, user);
    await goToProfile(page);
    await waitForZones(page);
}

test.describe("zona horaria: preferencias", () => {
    test("31.1 el selector muestra la zona actual con su desfase, agrupa, busca y guarda el cuerpo exacto", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        await toProfile(page, user);
        const traffic = watchPreferences(page);
        const select = zoneSelect(page);
        await expect(select).toHaveValue(DEFAULT_ZONE);
        await expect(select.locator("option:checked")).toHaveText(`Mexico City · UTC${MINUS}06:00`);
        await expect(select.locator("option")).toHaveCount(419);
        await expect(select.locator("optgroup")).toHaveCount(11);
        await expect(select.locator("optgroup").first()).toHaveAttribute("label", "África");
        await expect(page.getByTestId("zone-results")).toHaveText("419 zonas");

        await zoneSearch(page).fill("mazat");
        await expect(page.getByTestId("zone-results")).toHaveText("1 zona coincide");
        await expect(select.locator("option")).toHaveText([
            `Mazatlan · UTC${MINUS}07:00`,
            `Mexico City · UTC${MINUS}06:00`,
        ]);
        await expect(select).toHaveValue(DEFAULT_ZONE);
        await zoneSearch(page).fill("zzzz");
        await expect(page.getByTestId("zone-results")).toHaveText("Ninguna zona coincide con “zzzz”");
        await expect(select.locator("option")).toHaveCount(1);
        await zoneSearch(page).fill("mazat");

        await expectTouchTarget(select, { axis: "height" });
        await expectTouchTarget(zoneSearch(page), { axis: "height" });
        // El mockup dibuja este botón de 40 px en escritorio y de 44 px en móvil.
        await expectTouchTarget(defaultZoneButton(page), { axis: "height", minimum: isDesktop(page) ? 40 : 44 });
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        await select.selectOption(MAZATLAN);
        await expect(save(page)).not.toHaveAttribute("aria-disabled", "true");
        await save(page).click();
        await expect(toast(page, "Preferencias guardadas.")).toBeVisible();
        expect(traffic.patches()).toEqual([{ timeZone: MAZATLAN }]);
        expect((await (await preferencesApi(request, user)).get()).timeZone).toBe(MAZATLAN);

        await page.reload();
        await waitForZones(page);
        await expect(zoneSelect(page)).toHaveValue(MAZATLAN);
        await expect(zoneSelect(page).locator("option:checked")).toHaveText(`Mazatlan · UTC${MINUS}07:00`);
    });

    test("31.2 «Usar la zona por defecto» envía null y «Restablecer» general no toca la zona", async ({
        page,
        request,
    }) => {
        const user = await start(page, request, { timeZone: MAZATLAN });
        await toProfile(page, user);
        const traffic = watchPreferences(page);
        await expect(zoneSelect(page)).toHaveValue(MAZATLAN);
        await expect(defaultZoneButton(page)).not.toHaveAttribute("aria-disabled", "true");
        await defaultZoneButton(page).click();
        await expect(toast(page, "Zona restablecida.")).toBeVisible();
        expect(traffic.patches()).toEqual([{ timeZone: null }]);
        await expect(zoneSelect(page)).toHaveValue(DEFAULT_ZONE);
        await expect(defaultZoneButton(page)).toHaveAttribute("aria-disabled", "true");
        expect((await (await preferencesApi(request, user)).get()).timeZone).toBe(DEFAULT_ZONE);

        await setPreferencesViaApi(request, user, { currency: "USD", timeZone: MAZATLAN });
        await page.reload();
        await waitForZones(page);
        await expect(zoneSelect(page)).toHaveValue(MAZATLAN);
        await page.getByRole("button", { name: "Restablecer", exact: true }).click();
        await expect(toast(page, "Preferencias restablecidas.")).toBeVisible();
        expect(traffic.patches().at(-1)).toEqual({ currency: null, locale: null, theme: null, palette: null });
        await expect(zoneSelect(page)).toHaveValue(MAZATLAN);
        expect((await (await preferencesApi(request, user)).get()).timeZone).toBe(MAZATLAN);
    });

    test("31.3 en el borde de medianoche la vista previa y el tablero siguen la zona guardada", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        await signIn(page, user);
        await page.clock.setFixedTime("2026-12-18T06:30:00Z");
        await goToProfile(page);
        await waitForZones(page);
        await expect(page.getByTestId("preview-time")).toHaveText("Hora en tu zona: 00:30");
        await expect(page.getByTestId("preview-date")).toHaveText(/viernes, 18 de diciembre/i);
        await zoneSelect(page).selectOption(MAZATLAN);
        await expect(page.getByTestId("preview-time")).toHaveText("Hora en tu zona: 23:30");
        await expect(page.getByTestId("preview-date")).toHaveText(/jueves, 17 de diciembre/i);
        await save(page).click();
        await expect(toast(page, "Preferencias guardadas.")).toBeVisible();

        const board = page.waitForRequest((candidate) => new URL(candidate.url()).pathname === "/api/v1/tablero");
        await goHome(page);
        await board;
        await expect(page.locator("zx-page-header p")).toHaveText(/jueves 17 de diciembre/i);
    });

    test("31.4 el día del tablero del servidor coincide con el de la zona guardada y con la cabecera", async ({
        page,
        request,
    }) => {
        for (const zone of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
            const user = await start(page, request, { timeZone: zone });
            const api = await preferencesApi(request, user);
            const response = await request.get("/api/v1/tablero", {
                headers: { Authorization: `Bearer ${api.token}` },
            });
            const { today } = (await response.json()) as { today: string };
            const now = new Date();
            expect(today).toBe(civilDayIn(zone, now));
            await signIn(page, user);
            await expect(page.locator("zx-page-header p")).toHaveText(new RegExp(headerDateIn(zone, now), "i"));
            await page.context().clearCookies();
            await page.evaluate(() => {
                sessionStorage.clear();
            });
        }
        expect(civilDayIn("Pacific/Kiritimati")).not.toBe(civilDayIn("Pacific/Pago_Pago"));
    });
});

test.describe("zona horaria: propuesta del navegador", () => {
    test.describe("con el navegador en America/Mazatlan", () => {
        test.use({ timezoneId: MAZATLAN });

        test("31.5 aparece una vez, «Usar esta zona» guarda la zona y no vuelve", async ({ page, request }) => {
            const user = await start(page, request);
            const traffic = watchPreferences(page);
            await signIn(page, user);
            const notice = proposal(page);
            await expect(notice).toContainText(`Tu dispositivo está en Mazatlan (UTC${MINUS}07:00).`);
            await expect(notice).toContainText("¿Usar esta zona para tus cortes, pagos y reportes?");
            await expectTouchTarget(notice.getByRole("button", { name: "Usar esta zona" }), { axis: "height" });
            await notice.getByRole("button", { name: "Usar esta zona" }).click();
            await expect(notice).toHaveCount(0);
            expect(traffic.patches()).toEqual([{ timeZone: MAZATLAN }]);
            expect((await (await preferencesApi(request, user)).get()).timeZone).toBe(MAZATLAN);
            await page.reload();
            await expect(greeting(page, user)).toBeVisible();
            await expect(proposal(page)).toHaveCount(0);
        });

        test("31.5 «Ahora no» lo oculta y no reaparece tras recargar", async ({ page, request }) => {
            const user = await start(page, request);
            const traffic = watchPreferences(page);
            await signIn(page, user);
            await proposal(page).getByRole("button", { name: "Ahora no" }).click();
            await expect(proposal(page)).toHaveCount(0);
            expect(traffic.patches()).toEqual([]);
            const stored = await page.evaluate(() => localStorage.getItem("zx.tz-prompt"));
            expect(JSON.parse(stored ?? "null")).toMatchObject({ zones: [MAZATLAN] });
            await page.reload();
            await expect(greeting(page, user)).toBeVisible();
            await expect(proposal(page)).toHaveCount(0);
            expect((await (await preferencesApi(request, user)).get()).timeZone).toBe(DEFAULT_ZONE);
        });

        test("31.5 con el usuario ya en otra zona no aparece", async ({ page, request }) => {
            const user = await start(page, request, { timeZone: "Asia/Calcutta" });
            let catalogRequests = 0;
            page.on("request", (candidate) => {
                if (candidate.url().includes("/zonas-horarias")) {
                    catalogRequests += 1;
                }
            });
            await signIn(page, user);
            await expect(proposal(page)).toHaveCount(0);
            expect(catalogRequests).toBe(0);
        });
    });

    test.describe("con el navegador en una zona fuera del catálogo", () => {
        test.use({ timezoneId: "Etc/GMT+7" });

        test("31.5 no se propone nada", async ({ page, request }) => {
            const user = await start(page, request);
            const catalog = page.waitForResponse((response) => response.url().includes("/zonas-horarias"));
            await signIn(page, user);
            await catalog;
            await expect(proposal(page)).toHaveCount(0);
        });
    });
});

test.describe("zona horaria: errores y sesión", () => {
    test("31.6 con el catálogo caído hay alerta con «Reintentar», el campo se bloquea y lo demás se guarda", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        let failing = true;
        await page.route(ZONES_URL, async (route) => {
            if (failing) {
                await route.fulfill({
                    status: 500,
                    json: { error: { code: "internal_server_error", message: "x" } },
                });
            } else {
                await route.fallback();
            }
        });
        await signIn(page, user);
        await goToProfile(page);
        const traffic = watchPreferences(page);
        const row = page.getByTestId("preferences-time-zone");
        await expect(row).toContainText("No pudimos cargar las zonas horarias.");
        await expect(zoneSelect(page)).toBeDisabled();
        await expect(zoneSelect(page).locator("option:checked")).toHaveText(`Mexico City · UTC${MINUS}06:00`);
        await expect(page.getByLabel("Moneda")).toBeEnabled();
        await page.getByLabel("Moneda").selectOption("USD");
        await save(page).click();
        await expect(toast(page, "Preferencias guardadas.")).toBeVisible();
        expect(traffic.patches()).toEqual([{ currency: "USD" }]);

        failing = false;
        await row.getByRole("button", { name: "Reintentar" }).click();
        await waitForZones(page);
        await expect(zoneSelect(page).locator("option")).toHaveCount(419);
    });

    test("31.7 un 400 por timeZone se muestra ligado al campo y no se reenvía el mismo valor", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        let rejected = 0;
        await page.route(PREFERENCES, async (route) => {
            const body = route.request().postDataJSON() as { timeZone?: string } | null;
            if (route.request().method() === "PATCH" && body?.timeZone === MAZATLAN) {
                rejected += 1;
                await route.fulfill({
                    status: 400,
                    json: {
                        error: {
                            code: "invalid_request",
                            message: "The request is invalid.",
                            details: [{ field: "timeZone", message: "Invalid value." }],
                        },
                    },
                });
            } else {
                await route.fallback();
            }
        });
        await toProfile(page, user);
        await zoneSelect(page).selectOption(MAZATLAN);
        await save(page).click();
        await expect(page.getByTestId("preferences-time-zone")).toContainText("Elige una zona horaria de la lista.");
        await expect(zoneSelect(page)).toHaveAttribute("aria-invalid", "true");
        expect(rejected).toBe(1);
        await save(page).click();
        await page.waitForTimeout(300);
        expect(rejected).toBe(1);
        await zoneSelect(page).selectOption("Asia/Calcutta");
        await save(page).click();
        await expect(toast(page, "Preferencias guardadas.")).toBeVisible();
        expect((await (await preferencesApi(request, user)).get()).timeZone).toBe("Asia/Calcutta");
    });

    test("31.8 /acceso no pide preferencias ni zonas y una sesión nueva no hereda la zona de la anterior", async ({
        page,
        request,
    }) => {
        const first = await start(page, request, { timeZone: MAZATLAN });
        const second = await start(page, request);
        const calls: string[] = [];
        page.on("request", (candidate) => {
            const path = new URL(candidate.url()).pathname;
            if (path.endsWith("/preferencias") || path.endsWith("/zonas-horarias")) {
                calls.push(path);
            }
        });
        await page.goto("/acceso");
        await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toBeVisible();
        await page.waitForLoadState("networkidle");
        expect(calls).toEqual([]);

        await fillLogin(page, first.email, first.password);
        await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
        await expect(page.getByRole("heading", { name: `Hola, ${first.name}` })).toBeVisible();
        await page.clock.setFixedTime("2026-12-18T06:30:00Z");
        await goToProfile(page);
        await expect(page.getByTestId("preview-time")).toHaveText("Hora en tu zona: 23:30");
        await signOut(page, first);
        await expect(page.getByRole("tab", { name: "Iniciar sesión" })).toBeVisible();

        await fillLogin(page, second.email, second.password);
        await page.getByRole("button", { name: "Entrar a Zaldeo", exact: true }).click();
        await expect(page.getByRole("heading", { name: `Hola, ${second.name}` })).toBeVisible();
        await goToProfile(page);
        await waitForZones(page);
        await expect(zoneSelect(page)).toHaveValue(DEFAULT_ZONE);
        await expect(page.getByTestId("preview-time")).toHaveText("Hora en tu zona: 00:30");
    });
});
