import { expect, test, type Page, type Route } from "@playwright/test";
import { goToProfile, isDesktop, mockUnreadCount, signIn, signOut, greeting } from "./support/access";
import { accountsApi } from "./support/accounts";
import { seedBudgetScenario } from "./support/budgets";
import { createLoanViaApi, getLoanViaApi, seedLoansScenario } from "./support/loans";
import { contrast } from "./support/contrast";
import { expectTouchTarget } from "./support/geometry";
import {
    getPreferencesViaApi,
    MONEY_123456,
    readThemeRecord,
    recordTheme,
    setPreferencesViaApi,
    watchPreferences,
} from "./support/preferences";
import { asReader } from "./support/people";
import { newUser, registerViaApi, type TestUser } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const PREFERENCES = /\/api\/v1\/usuarios\/[^/]+\/preferencias$/;
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const theme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-theme"));
const currency = (page: Page) => page.getByLabel("Moneda");
const locale = (page: Page) => page.getByLabel("Formato regional");
const save = (page: Page) => page.getByRole("button", { name: "Guardar preferencias" });
const switchOf = (page: Page) => page.getByRole("switch", { name: "Modo oscuro" });

async function start(page: Page, request: Request): Promise<TestUser> {
    const user = await registerViaApi(request, newUser());
    await mockUnreadCount(page, 0);
    return user;
}

async function toProfile(page: Page, user: TestUser): Promise<void> {
    await signIn(page, user);
    await goToProfile(page);
    await expect(currency(page)).toBeEnabled();
    await expect(locale(page)).toBeEnabled();
}

async function holdPatch(page: Page, handler: (route: Route, index: number) => Promise<void>): Promise<() => number> {
    let index = 0;
    await page.route(PREFERENCES, async (route) => {
        if (route.request().method() !== "PATCH") {
            await route.fallback();
            return;
        }
        await handler(route, index);
        index += 1;
    });
    return () => index;
}

test.describe("preferencias: carga y guardado", () => {
    test("17.1 al entrar hace un solo GET, la sección muestra los valores de fábrica y la restauración por cookie también", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        const traffic = watchPreferences(page);
        await signIn(page, user, { remember: true });
        expect(traffic.gets()).toBe(1);
        await goToProfile(page);
        await expect(currency(page)).toHaveValue("MXN");
        await expect(currency(page).locator("option:checked")).toHaveText(/peso mexicano/i);
        await expect(locale(page).locator("option:checked")).toHaveText("español de México");
        await expect(switchOf(page)).toHaveAttribute("aria-checked", "false");
        expect(await theme(page)).toBeNull();

        await page.evaluate(() => {
            sessionStorage.clear();
        });
        const before = traffic.gets();
        await page.goto("/");
        await expect(greeting(page, user)).toBeVisible();
        expect(traffic.gets() - before).toBe(1);
    });

    test("17.2 elegir USD y en-US cambia la vista previa sin tocar otras pantallas y guardar envía el cuerpo exacto", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        await toProfile(page, user);
        const traffic = watchPreferences(page);
        await expect(page.getByTestId("preview-money")).toHaveText("$12,345.67");
        await currency(page).selectOption("USD");
        await locale(page).selectOption("en-US");
        await expect(page.getByTestId("preview-money")).toHaveText("$12,345.67");
        await expect(page.getByTestId("preview-date")).toHaveText(/^[A-Z][a-z]+day, [A-Z][a-z]+ \d{1,2}/);
        await expect(page.getByText(/Cuenta creada el\s+\d{1,2}\s+[a-z]{3,4}\.?\s+\d{4}/)).toBeVisible();
        expect(traffic.patches()).toEqual([]);
        await expect(save(page)).not.toHaveAttribute("aria-disabled", "true");
        await save(page).click();
        await expect(toast(page, "Preferencias guardadas.")).toBeVisible();
        await expect(save(page)).toHaveAttribute("aria-disabled", "true");
        expect(traffic.patches()).toEqual([{ currency: "USD", locale: "en-US", theme: "LIGHT" }]);
        const saved = await getPreferencesViaApi(request, user);
        expect([saved.currency, saved.locale, saved.theme]).toEqual(["USD", "en-US", "LIGHT"]);
        await expect(page.getByText(/Cuenta creada el\s+[A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}/)).toBeVisible();
    });

    test("17.3 el formato cambia en cuentas, tablero y una pantalla posterior sin cambiar las cifras", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        const api = await accountsApi(request, user);
        const account = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.move(account.id, "INCOME", 123_456);
        const cases = [
            { currency: "USD", locale: "en-US", key: "en-US/USD" },
            { currency: "COP", locale: "en-US", key: "en-US/COP" },
            { currency: "EUR", locale: "es-ES", key: "es-ES/EUR" },
        ] as const;
        for (const entry of cases) {
            await setPreferencesViaApi(request, user, { currency: entry.currency, locale: entry.locale });
            await page.context().clearCookies();
            await signIn(page, user);
            await expect(page.getByTestId("assets")).toHaveText(MONEY_123456[entry.key]);
            await page.goto("/cuentas");
            await expect(page.getByText(MONEY_123456[entry.key]).first()).toBeVisible();
            const accounts = (await (
                await request.get("/api/v1/cuentas", { headers: { Authorization: `Bearer ${api.token}` } })
            ).json()) as { balanceInCents: number }[];
            expect(accounts.map((item) => item.balanceInCents)).toEqual([123_456]);
            await page.evaluate(() => {
                sessionStorage.clear();
                localStorage.clear();
            });
        }
    });

    test("17.3 una pantalla posterior (presupuestos) escribe el mismo importe con es-ES/EUR", async ({
        page,
        request,
    }) => {
        const s = await seedBudgetScenario(request, page);
        await setPreferencesViaApi(request, s.ana, { currency: "EUR", locale: "es-ES" });
        await signIn(page, s.ana);
        await page.goto("/presupuestos");
        await expect(page.getByTestId("budget-card").first()).toBeVisible();
        await expect(page.getByTestId("budget-card").filter({ hasText: /120,00\s€/ })).toHaveCount(1);
        await expect(page.getByTestId("budget-card").filter({ hasText: /\$/ })).toHaveCount(0);
    });
});

test.describe("preferencias: formato en pantallas de etapas posteriores", () => {
    test("17.3 préstamos escribe el mismo importe con pt-BR/BRL y es-ES/EUR sin cambiar la respuesta de la API", async ({
        page,
        request,
    }) => {
        const s = await seedLoansScenario(request, page);
        const loan = await createLoanViaApi(request, s.ana, {
            groupId: s.group.id,
            lenderId: s.ana.id,
            borrowerId: s.luis.id,
            amountInCents: 300_000,
            description: "Seguro auto",
        });
        const cases = [
            { currency: "BRL", locale: "pt-BR", text: /R\$\s3\.000,00/ },
            { currency: "EUR", locale: "es-ES", text: /3000,00\s€/ },
        ] as const;
        for (const entry of cases) {
            await setPreferencesViaApi(request, s.luis, { currency: entry.currency, locale: entry.locale });
            await page.context().clearCookies();
            await signIn(page, s.luis);
            await page.goto("/prestamos");
            await expect(page.getByTestId("loan-remaining")).toHaveText(entry.text);
            const stored = await getLoanViaApi(request, s.luis, loan.id);
            expect(stored.remainingInCents).toBe(300_000);
            await page.evaluate(() => {
                sessionStorage.clear();
                localStorage.clear();
            });
        }
    });
});

test.describe("preferencias: tema", () => {
    test("17.4 con zx.theme oscuro y servidor DARK, data-theme no cambia durante la carga", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        await setPreferencesViaApi(request, user, { theme: "DARK" });
        await recordTheme(page, { localTheme: "dark" });
        await signIn(page, user);
        const record = await readThemeRecord(page);
        expect(record.values).toEqual(["dark"]);
        expect(await theme(page)).toBe("dark");
    });

    test("17.4 con zx.theme oscuro y servidor LIGHT explícito cambia una sola vez y antes del saludo", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        await setPreferencesViaApi(request, user, { theme: "LIGHT" });
        await recordTheme(page, { localTheme: "dark" });
        await signIn(page, user);
        const record = await readThemeRecord(page);
        expect(record.values).toEqual(["dark", null]);
        expect(record.changedAt).not.toBeNull();
        expect(record.helloAt).not.toBeNull();
        expect(record.changedAt ?? 0).toBeLessThanOrEqual(record.helloAt ?? 0);
        expect(await theme(page)).toBeNull();
    });

    test("17.4 con servidor sin preferencias y tema local oscuro sigue oscuro y no hay PATCH", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        const traffic = watchPreferences(page);
        await recordTheme(page, { localTheme: "dark" });
        await signIn(page, user);
        expect((await readThemeRecord(page)).values).toEqual(["dark"]);
        expect(traffic.patches()).toEqual([]);
        expect((await getPreferencesViaApi(request, user)).updatedAt).toBeNull();
    });

    test("17.5 el interruptor cambia al instante, guarda en la cuenta y persiste al recargar", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        await toProfile(page, user);
        const traffic = watchPreferences(page);
        const hint = isDesktop(page)
            ? "Se guarda en tu cuenta y se aplica en todos tus dispositivos."
            : "Alterna entre el tema claro y oscuro de la interfaz.";
        await expect(page.getByText(hint)).toBeVisible();
        await expectTouchTarget(switchOf(page), { axis: "height" });
        const saved = page.waitForResponse(
            (response) => response.request().method() === "PATCH" && PREFERENCES.test(response.url()),
        );
        await switchOf(page).click();
        expect(await theme(page)).toBe("dark");
        await expect(switchOf(page)).toHaveAttribute("aria-checked", "true");
        await saved;
        expect(traffic.patches()).toEqual([{ theme: "DARK" }]);
        expect((await getPreferencesViaApi(request, user)).theme).toBe("DARK");
        await page.reload();
        await expect(switchOf(page)).toHaveAttribute("aria-checked", "true");
        expect(await theme(page)).toBe("dark");
    });

    test("17.5 un 500 devuelve el interruptor y el tema a claro y avisa", async ({ page, request }) => {
        const user = await start(page, request);
        await toProfile(page, user);
        await holdPatch(page, async (route) => {
            await route.fulfill({
                status: 500,
                json: { error: { code: "internal_server_error", message: "x" } },
            });
        });
        await switchOf(page).click();
        await expect(
            page.getByRole("alert").filter({ hasText: "No se pudo guardar el tema en tu cuenta." }),
        ).toBeVisible();
        await expect(switchOf(page)).toHaveAttribute("aria-checked", "false");
        expect(await theme(page)).toBeNull();
        expect(await page.evaluate(() => localStorage.getItem("zx.theme"))).toBe("light");
    });

    test("17.5 cuatro clics rápidos con uno en vuelo envían solo dos peticiones: el primero y el valor final", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        await toProfile(page, user);
        const bodies: unknown[] = [];
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        await holdPatch(page, async (route, index) => {
            bodies.push(route.request().postDataJSON());
            if (index === 0) {
                await gate;
            }
            await route.fallback();
        });
        for (let click = 0; click < 4; click++) {
            await switchOf(page).click();
        }
        expect(bodies).toEqual([{ theme: "DARK" }]);
        release();
        await expect.poll(() => bodies.length).toBe(2);
        expect(bodies).toEqual([{ theme: "DARK" }, { theme: "LIGHT" }]);
        await expect.poll(async () => (await getPreferencesViaApi(request, user)).theme).toBe("LIGHT");
    });

    test("17.6 restablecer deja MXN, es-MX y claro y el servidor lo confirma", async ({ page, request }) => {
        const user = await start(page, request);
        await toProfile(page, user);
        await currency(page).selectOption("USD");
        await locale(page).selectOption("en-US");
        await save(page).click();
        await expect(toast(page, "Preferencias guardadas.")).toBeVisible();
        await switchOf(page).click();
        await expect.poll(async () => (await getPreferencesViaApi(request, user)).theme).toBe("DARK");
        await page.getByRole("button", { name: "Restablecer" }).click();
        await expect(toast(page, "Preferencias restablecidas.")).toBeVisible();
        await expect(currency(page)).toHaveValue("MXN");
        await expect(locale(page)).toHaveValue("es-MX");
        await expect(switchOf(page)).toHaveAttribute("aria-checked", "false");
        expect(await theme(page)).toBeNull();
        const saved = await getPreferencesViaApi(request, user);
        expect([saved.currency, saved.locale, saved.theme]).toEqual(["MXN", "es-MX", "LIGHT"]);
        await expect(page.getByRole("button", { name: "Restablecer" })).toHaveAttribute("aria-disabled", "true");
    });
});

test.describe("preferencias: entrada de montos, errores y sesión", () => {
    test("17.7 con es-ES «1.250,50» envía 125050, «1,250.50» muestra el ejemplo del locale y el prefijo es €", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        const api = await accountsApi(request, user);
        const account = await api.create({ name: "Nómina", type: "DEBIT" });
        await setPreferencesViaApi(request, user, { currency: "EUR", locale: "es-ES" });
        await signIn(page, user);
        await page.goto(`/movimientos/nuevo?cuenta=${account.id}`);
        await expect(page.locator("zx-money-field span[aria-hidden='true']")).toHaveText("€");
        await expect(page.getByLabel("Monto")).toHaveAttribute("placeholder", "0,00");
        await page.getByLabel("Monto").fill("1,250.50");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page.getByText("Escribe un monto mayor que cero, por ejemplo 1.250,50.")).toBeVisible();
        let body: { amountInCents?: number } = {};
        page.on("request", (req) => {
            if (req.method() === "POST" && /\/api\/v1\/cuentas\/[^/]+\/movimientos/.test(req.url())) {
                body = req.postDataJSON() as { amountInCents?: number };
            }
        });
        await page.getByLabel("Monto").fill("1.250,50");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect.poll(() => body.amountInCents).toBe(125_050);
    });

    test("17.7 con es-MX el comportamiento no cambia", async ({ page, request }) => {
        const user = await start(page, request);
        const api = await accountsApi(request, user);
        const account = await api.create({ name: "Nómina", type: "DEBIT" });
        await signIn(page, user);
        await page.goto(`/movimientos/nuevo?cuenta=${account.id}`);
        await expect(page.locator("zx-money-field span[aria-hidden='true']")).toHaveText("$");
        await page.getByLabel("Monto").fill("1.250,50");
        await page.getByRole("button", { name: "Registrar egreso" }).click();
        await expect(page.getByText("Escribe un monto mayor que cero, por ejemplo 1,250.50.")).toBeVisible();
    });

    test("17.8 un 400 por campo se muestra bajo el selector con foco; un 500 da el aviso general y conserva la selección", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        await toProfile(page, user);
        await currency(page).selectOption("USD");
        await holdPatch(page, async (route, index) => {
            if (index === 0) {
                await route.fulfill({
                    status: 400,
                    json: {
                        error: {
                            code: "invalid_request",
                            message: "x",
                            details: [{ field: "currency", message: "Invalid value." }],
                        },
                    },
                });
            } else if (index === 1) {
                await route.fulfill({
                    status: 500,
                    json: { error: { code: "internal_server_error", message: "x" } },
                });
            } else {
                await route.fallback();
            }
        });
        await save(page).click();
        await expect(page.getByText("Elige una moneda de la lista.")).toBeVisible();
        await expect(currency(page)).toBeFocused();
        await currency(page).selectOption("EUR");
        await save(page).click();
        await expect(page.getByRole("alert").filter({ hasText: "No pudimos guardar tus preferencias." })).toBeVisible();
        await expect(currency(page)).toHaveValue("EUR");
        await save(page).click();
        await expect(toast(page, "Preferencias guardadas.")).toBeVisible();
        await expect(page.getByRole("alert")).toHaveCount(0);
        expect((await getPreferencesViaApi(request, user)).currency).toBe("EUR");
    });

    test("17.9 al cerrar sesión zx.prefs desaparece, zx.theme se conserva y otro usuario parte de MXN y es-MX", async ({
        page,
        request,
    }) => {
        const first = await start(page, request);
        await toProfile(page, first);
        await currency(page).selectOption("USD");
        await locale(page).selectOption("en-US");
        await save(page).click();
        await expect(toast(page, "Preferencias guardadas.")).toBeVisible();
        await switchOf(page).click();
        await expect.poll(async () => (await getPreferencesViaApi(request, first)).theme).toBe("DARK");
        expect(await page.evaluate(() => localStorage.getItem("zx.prefs"))).toContain("USD");
        await signOut(page, first);
        await expect(page).toHaveURL(/\/acceso/);
        expect(await page.evaluate(() => localStorage.getItem("zx.prefs"))).toBeNull();
        expect(await page.evaluate(() => localStorage.getItem("zx.theme"))).toBe("dark");
        expect(await theme(page)).toBe("dark");

        const second = await registerViaApi(request, newUser("Otra Persona"));
        await signIn(page, second);
        await goToProfile(page);
        await expect(currency(page)).toHaveValue("MXN");
        await expect(locale(page)).toHaveValue("es-MX");
    });
});

test.describe("preferencias: presentación", () => {
    test("R15 sin desbordamiento, objetivos de 44 px y contraste del aviso en ambos temas", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        await toProfile(page, user);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        for (const control of [
            currency(page),
            locale(page),
            save(page),
            page.getByRole("button", { name: "Restablecer" }),
        ]) {
            await expectTouchTarget(control, { axis: "height" });
        }
        await holdPatch(page, async (route) => {
            await route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "x" } } });
        });
        for (const dark of [false, true]) {
            if (dark) {
                await page.evaluate(() => {
                    document.documentElement.setAttribute("data-theme", "dark");
                });
            }
            await currency(page).selectOption(dark ? "EUR" : "USD");
            await save(page).click();
            const alert = page.getByRole("alert").filter({ hasText: "No pudimos guardar tus preferencias." });
            await expect(alert).toBeVisible();
            await expect
                .poll(async () => {
                    const colors = await alert.evaluate((node) => {
                        const style = getComputedStyle(node);
                        return { fg: style.color, bg: style.backgroundColor };
                    });
                    try {
                        return contrast(colors.fg, colors.bg);
                    } catch {
                        return 0;
                    }
                })
                .toBeGreaterThanOrEqual(4.5);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
        }
    });

    test("el prefijo del campo de monto acompaña a la moneda guardada (CHF)", async ({ page, request }) => {
        const user = await start(page, request);
        const api = await accountsApi(request, user);
        const account = await api.create({ name: "Nómina", type: "DEBIT" });
        await setPreferencesViaApi(request, user, { currency: "CHF" });
        await signIn(page, user);
        await page.goto(`/movimientos/nuevo?cuenta=${account.id}`);
        await expect(page.locator("zx-money-field span[aria-hidden='true']")).toHaveText("CHF");
        await expect(page.locator("zx-money-field .sr-only")).toHaveText("CHF");
        await expect(page.getByLabel("Monto")).toHaveClass(/pl-12/);
    });
});

test.describe("preferencias: recordatorios", () => {
    const lead = (page: Page) => page.getByLabel("Avisarme con anticipación");
    const reminder = (page: Page, name: string) => page.getByRole("switch", { name, exact: true });
    const NAMES = ["Corte de tarjeta", "Fecha límite de pago", "Mensualidades", "Pagos recurrentes", "Deudas"];

    test("cada cambio envía solo su clave, persiste al recargar y no ensucia el formulario", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        await toProfile(page, user);
        await expect(page.getByRole("heading", { name: "Recordatorios", level: 2 })).toBeVisible();
        await expect(page.getByRole("main")).toContainText("no enviamos correos ni avisos al teléfono");
        await expect(lead(page)).toHaveValue("3");
        await expect(lead(page).locator("option")).toHaveCount(31);
        for (const name of NAMES) {
            await expect(reminder(page, name)).toHaveAttribute("aria-checked", "true");
        }
        const bodies: unknown[] = [];
        await holdPatch(page, async (route) => {
            bodies.push(route.request().postDataJSON());
            await route.fallback();
        });
        await reminder(page, "Deudas").click();
        await expect.poll(async () => (await getPreferencesViaApi(request, user)).debtReminders).toBe(false);
        await lead(page).selectOption({ label: "El mismo día" });
        await expect.poll(async () => (await getPreferencesViaApi(request, user)).reminderLeadDays).toBe(0);
        expect(bodies).toHaveLength(2);
        expect(bodies[0]).toMatchObject({ debtReminders: false });
        expect(bodies[0]).not.toHaveProperty("reminderLeadDays");
        expect(bodies[1]).toEqual({ reminderLeadDays: 0 });
        await expect(save(page)).toHaveAttribute("aria-disabled", "true");
        await page.reload();
        await expect(lead(page)).toHaveValue("0");
        await expect(reminder(page, "Deudas")).toHaveAttribute("aria-checked", "false");
        await expect(reminder(page, "Pagos recurrentes")).toHaveAttribute("aria-checked", "true");
    });

    test("un 500 devuelve el interruptor a lo confirmado y avisa", async ({ page, request }) => {
        const user = await start(page, request);
        await toProfile(page, user);
        await holdPatch(page, async (route) => {
            await route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "x" } } });
        });
        await reminder(page, "Mensualidades").click();
        await expect(
            page.getByRole("alert").filter({ hasText: "No pudimos guardar tus recordatorios." }),
        ).toBeVisible();
        await expect(reminder(page, "Mensualidades")).toHaveAttribute("aria-checked", "true");
    });

    test("si las preferencias no cargan, los controles quedan deshabilitados hasta reintentar", async ({
        page,
        request,
    }) => {
        const user = await start(page, request);
        let fail = true;
        await page.route(PREFERENCES, async (route) => {
            if (fail) {
                await route.fulfill({ status: 500, json: { error: { code: "internal_server_error", message: "x" } } });
                return;
            }
            await route.fallback();
        });
        await signIn(page, user);
        await goToProfile(page);
        const problem = page.getByTestId("reminders-load-error");
        await expect(problem).toContainText("No pudimos cargar tus recordatorios.");
        await expect(lead(page)).toBeDisabled();
        await expect(reminder(page, "Deudas")).toBeDisabled();
        fail = false;
        await problem.getByRole("button", { name: "Reintentar" }).click();
        await expect(lead(page)).toBeEnabled();
        await expect(reminder(page, "Deudas")).toHaveAttribute("aria-checked", "true");
    });

    test("la cuenta Lectora también los cambia y los controles miden 44 px sin desborde", async ({ page, request }) => {
        const user = await start(page, request);
        await asReader(page);
        await toProfile(page, user);
        await reminder(page, "Corte de tarjeta").click();
        await expect.poll(async () => (await getPreferencesViaApi(request, user)).cardCutOffReminders).toBe(false);
        for (const name of NAMES) {
            await expectTouchTarget(reminder(page, name));
        }
        await expectTouchTarget(lead(page));
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});
