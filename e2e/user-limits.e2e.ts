import { expect, test, type Locator, type Page } from "@playwright/test";
import { fillRegister, openRegister, signIn } from "./support/access";
import { accountsApi } from "./support/accounts";
import { seedBalancesScenario, type Scenario } from "./support/balances";
import { expectTouchTarget } from "./support/geometry";
import { peopleApi } from "./support/people";
import { newUser, registerViaApi, type TestUser } from "./support/users";

const WIDTHS = [360, 412, 768, 1280];
const ACCOUNTS_FULL = "Llegaste al máximo de 100 cuentas. Elimina una sin uso para crear otra.";
const QUOTA_MESSAGE = "Llegaste al máximo de cambios de hoy y no se guardó nada. Vuelve a intentarlo en 01:30.";

interface Usage {
    resource: string;
    used: number;
    limit: number;
}

async function mockLimits(page: Page, resources: Usage[], writes: object | null = null): Promise<void> {
    await page.route("**/api/v1/limites", (route) => route.fulfill({ json: { writes, resources } }));
}

async function reject(page: Page, url: string, status: number, code: string, details: object[] = []): Promise<void> {
    await page.route(url, (route) =>
        route.request().method() === "POST"
            ? route.fulfill({
                  status,
                  headers: status === 429 ? { "Retry-After": "90" } : {},
                  json: { error: { code, message: "server text", details } },
              })
            : route.fallback(),
    );
}

const accounts = (used: number): Usage[] => [{ resource: "accounts", used, limit: 100 }];
const notice = (page: Page) => page.getByTestId("limit-notice");
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const posts = (page: Page, path: string): string[] => {
    const seen: string[] = [];
    page.on("request", (request) => {
        if (request.method() === "POST" && request.url().endsWith(path)) {
            seen.push(request.url());
        }
    });
    return seen;
};
const newAccount = (page: Page, role: "link" | "button") =>
    page.getByRole("main").getByRole(role, { name: "Nueva cuenta" }).last();

async function reasonOf(page: Page, control: Locator): Promise<Locator> {
    const id = await control.getAttribute("aria-describedby");
    return page.locator(`[id="${id ?? "-"}"]`);
}

async function open(page: Page, request: Parameters<typeof registerViaApi>[0], url: string): Promise<TestUser> {
    const user = await registerViaApi(request, newUser());
    await signIn(page, user);
    await page.goto(url);
    return user;
}

test.describe("aviso y bloqueo por tope", () => {
    test("al 80 % avisa sin bloquear la creación", async ({ page, request }) => {
        await mockLimits(page, accounts(80));
        await open(page, request, "/cuentas");
        await expect(notice(page)).toContainText("80 de 100 cuentas. Quedan 20.");
        await expect(notice(page)).toHaveAttribute("role", "status");
        await newAccount(page, "link").click();
        await expect(page.getByRole("dialog", { name: "Agregar nueva cuenta" })).toBeVisible();
    });

    test("al 100 % el control queda enfocable, anuncia el motivo y no abre ni envía", async ({ page, request }) => {
        await mockLimits(page, accounts(100));
        const sent = posts(page, "/api/v1/cuentas");
        await open(page, request, "/cuentas");
        await expect(notice(page)).toContainText(ACCOUNTS_FULL);
        await expect(notice(page)).toHaveAttribute("role", "alert");

        const blocked = newAccount(page, "button");
        await expect(blocked).toHaveAttribute("aria-disabled", "true");
        await expect(await reasonOf(page, blocked)).toContainText(ACCOUNTS_FULL);
        await blocked.focus();
        await expect(blocked).toBeFocused();
        await page.keyboard.press("Enter");
        await page.keyboard.press("Space");
        await expect(page).toHaveURL("/cuentas");
        await expect(page.getByRole("dialog")).toHaveCount(0);

        for (const width of WIDTHS) {
            await page.setViewportSize({ width, height: 900 });
            await expect(notice(page)).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await expectTouchTarget(newAccount(page, "button"), { axis: "height" });
        }

        await page.goto("/cuentas(modal:cuenta/nueva)");
        const dialog = page.getByRole("dialog", { name: "Agregar nueva cuenta" });
        await dialog.getByLabel("Nombre de la cuenta").fill("Nómina");
        const submit = dialog.getByRole("button", { name: "Crear cuenta" });
        await expect(submit).toHaveAttribute("aria-disabled", "true");
        await expect(await reasonOf(page, submit)).toContainText(ACCOUNTS_FULL);
        await submit.focus();
        await page.keyboard.press("Enter");
        await expect(dialog).toBeVisible();
        expect(sent).toHaveLength(0);
    });

    test("con hogares al tope también se bloquea la creación de la cabecera y del estado vacío", async ({
        page,
        request,
    }) => {
        await mockLimits(page, [{ resource: "households", used: 10, limit: 10 }]);
        await open(page, request, "/grupo");
        await expect(notice(page)).toContainText("Ya perteneces a 10 hogares, el máximo.");
        await expect(page.locator('a[href$="(modal:grupo/nuevo)"]')).toHaveCount(0);
        const blocked = page.locator("button.zx-limit-blocked").filter({ visible: true });
        await expect(blocked.first()).toBeVisible();
        for (const control of await blocked.all()) {
            await control.click({ force: true });
        }
        await expect(page).toHaveURL("/grupo");
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("el detalle del hogar avisa con las cifras del hogar de la ruta", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page, { withExpenses: false });
        await page.route(`**/api/v1/grupos/${s.group.id}/limites`, (route) =>
            route.fulfill({ json: { resources: [{ resource: "household_members", used: 20, limit: 20 }] } }),
        );
        await signIn(page, s.ana);
        await page.goto(`/grupo/${s.group.id}/ajustes`);
        await expect(notice(page)).toContainText("El hogar llegó al máximo de 20 miembros.");
        await expect(page.locator('a[href*="/invitar"]')).toHaveCount(0);
        for (const width of WIDTHS) {
            await page.setViewportSize({ width, height: 900 });
            expect(await overflow(page)).toBeLessThanOrEqual(0);
        }
    });

    test("sin interceptar, las dos consultas responden y no se pinta ningún aviso", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page, { withExpenses: false });
        await signIn(page, s.ana);
        const mine = page.waitForResponse((response) => response.url().endsWith("/api/v1/limites"));
        await page.goto("/cuentas");
        expect((await mine).status()).toBe(200);
        const household = page.waitForResponse((response) =>
            response.url().endsWith(`/api/v1/grupos/${s.group.id}/limites`),
        );
        await page.goto(`/grupo/${s.group.id}/ajustes`);
        expect((await household).status()).toBe(200);
        await expect(page.locator('a[href*="/invitar"]').first()).toBeAttached();
        await expect(notice(page)).toHaveCount(0);
    });

    test("con movimiento reducido el aviso solo se funde y el control bloqueado no se anima", async ({
        page,
        request,
    }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await mockLimits(page, accounts(100));
        await open(page, request, "/cuentas");
        const blocked = newAccount(page, "button");
        await expect(blocked).toBeVisible();
        const animation = (element: Element) => getComputedStyle(element).animationName;
        const pane = page.locator(".zx-pane").filter({ has: notice(page) });
        expect([await blocked.evaluate(animation), await pane.evaluate(animation)]).toEqual(["none", "zx-fade-in"]);
    });
});

test.describe("rechazos del servidor", () => {
    async function fillAccount(page: Page, request: Parameters<typeof registerViaApi>[0]): Promise<Locator> {
        await open(page, request, "/cuentas(modal:cuenta/nueva)");
        const dialog = page.getByRole("dialog", { name: "Agregar nueva cuenta" });
        await dialog.getByLabel("Nombre de la cuenta").fill("Nómina");
        return dialog;
    }

    async function expectKept(dialog: Locator, message: string): Promise<void> {
        await expect(dialog.getByTestId("form-error-panel")).toContainText(message);
        await expect(dialog.getByLabel("Nombre de la cuenta")).toHaveValue("Nómina");
        await expect(dialog.getByRole("button", { name: "Crear cuenta" })).not.toHaveAttribute("aria-disabled", "true");
    }

    test("un tope al guardar deja el formulario abierto con lo escrito", async ({ page, request }) => {
        await mockLimits(page, accounts(10));
        await reject(page, "**/api/v1/cuentas", 409, "limit_reached", [
            { field: "limit", message: "x", reason: "limit_reached", resource: "accounts", limit: 100 },
        ]);
        const dialog = await fillAccount(page, request);
        await dialog.getByRole("button", { name: "Crear cuenta" }).click();
        await expectKept(dialog, ACCOUNTS_FULL);
    });

    test("el cupo agotado dice cuándo volver, conserva lo escrito y no reintenta", async ({ page, request }) => {
        await mockLimits(page, accounts(10), { used: 400, limit: 500, resetInSeconds: 90 });
        await reject(page, "**/api/v1/cuentas", 429, "write_quota_exceeded");
        const sent = posts(page, "/api/v1/cuentas");
        const dialog = await fillAccount(page, request);
        await expect(dialog.getByTestId("write-quota-notice")).toContainText("Hoy llevas 400 de 500 cambios.");
        await dialog.getByRole("button", { name: "Crear cuenta" }).click();
        await expectKept(dialog, QUOTA_MESSAGE);
        for (const width of WIDTHS) {
            await page.setViewportSize({ width, height: 700 });
            await dialog.getByRole("button", { name: "Crear cuenta" }).scrollIntoViewIfNeeded();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
        }
        expect(sent).toHaveLength(1);
    });

    test("con el cupo del día agotado el diálogo lo avisa sin bloquear", async ({ page, request }) => {
        await mockLimits(page, accounts(10), { used: 500, limit: 500, resetInSeconds: 90 });
        const dialog = await fillAccount(page, request);
        await expect(dialog.getByTestId("write-quota-notice")).toContainText(
            "Llegaste al máximo de cambios de hoy. Podrás guardar en 01:30.",
        );
        await expect(dialog.getByRole("button", { name: "Crear cuenta" })).not.toHaveAttribute("aria-disabled", "true");
    });

    test("el freno de altas habla de cuentas creadas y conserva lo escrito", async ({ page }) => {
        await page.route("**/api/v1/auth/register", (route) =>
            route.fulfill({
                status: 429,
                headers: { "Retry-After": "5400" },
                json: { error: { code: "too_many_requests", message: "x", details: [] } },
            }),
        );
        const user = newUser();
        await openRegister(page);
        await fillRegister(page, user);
        await page.locator('button[type="submit"]').click();
        await expect(
            page.getByText("Se crearon demasiadas cuentas desde tu conexión. Podrás registrarte en 2 h."),
        ).toBeVisible();
        await expect(page.locator('input[type="email"]')).toHaveValue(user.email);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});

const USER_RESOURCES = [
    "accounts",
    "households",
    "installment_purchases",
    "contacts_total",
    "contacts_active",
    "recurring_payments",
    "personal_debts",
];
const HOUSEHOLD_RESOURCES = [
    "household_members",
    "household_invitations",
    "budgets",
    "shopping_lists",
    "loans",
    "investments",
    "household_debts",
];

const usageOf = (resources: string[], used: number) => resources.map((resource) => ({ resource, used, limit: 100 }));

async function mockEveryLimit(page: Page, state: { used: number; writes: object | null }): Promise<void> {
    await page.route("**/api/v1/limites", (route) =>
        route.fulfill({ json: { writes: state.writes, resources: usageOf(USER_RESOURCES, state.used) } }),
    );
    await page.route("**/api/v1/grupos/*/limites", (route) =>
        route.fulfill({ json: { resources: usageOf(HOUSEHOLD_RESOURCES, state.used) } }),
    );
}

interface Seed {
    s: Scenario;
    cardId: string;
    contactId: string;
}

interface Ids {
    groupId: string;
    cardId: string;
    contactId: string;
}

async function seedEverything(request: Parameters<typeof registerViaApi>[0], page: Page): Promise<Seed> {
    const s = await seedBalancesScenario(request, page);
    const api = await accountsApi(request, s.ana);
    await api.create({ name: "Nómina", type: "DEBIT" });
    const visa = await api.create({ name: "Visa", type: "CREDIT", creditLimitInCents: 5_000_000, cutOffDay: 18 });
    const marta = await (await peopleApi(request, s.ana)).createPerson("Tía Marta");
    await signIn(page, s.ana);
    return { s, cardId: visa.id, contactId: marta.id };
}

interface View {
    name: string;
    url: (ids: Ids) => string;
    // Trozo del enlace o nombre del botón que crea el recurso.
    link?: string;
    button?: string;
    empty?: boolean;
}

const VIEWS: View[] = [
    { name: "Cuentas", url: () => "/cuentas", link: "cuenta/nueva" },
    { name: "Inicio sin cuentas", url: () => "/", link: "cuenta/nueva", empty: true },
    { name: "Movimientos sin cuentas", url: () => "/movimientos", link: "cuenta/nueva", empty: true },
    { name: "Grupo", url: () => "/grupo", link: "grupo/nuevo" },
    { name: "detalle de grupo", url: ({ groupId }) => `/grupo/${groupId}/ajustes`, link: "/invitar" },
    { name: "Compras a plazos", url: () => "/movimientos?vista=plazos", link: "compras/nueva" },
    { name: "detalle de tarjeta", url: ({ cardId }) => `/cuentas/${cardId}?vista=plazos`, link: "nueva-compra" },
    { name: "Contactos", url: () => "/contactos", link: "contacto/nuevo" },
    { name: "Deudas por cobrar", url: () => "/contactos/deudas", link: "deuda-personal/nueva" },
    { name: "detalle de contacto", url: ({ contactId }) => `/contactos/${contactId}`, link: "deuda-personal/nueva" },
    { name: "Pagos recurrentes", url: () => "/pagos-recurrentes", link: "pago-recurrente/nuevo" },
    { name: "Calendario de pagos", url: () => "/pagos-recurrentes?vista=calendario", link: "pago-recurrente/nuevo" },
    { name: "Presupuestos", url: () => "/presupuestos", link: "presupuesto/nuevo" },
    { name: "Listas", url: () => "/listas", button: "Nueva lista" },
    { name: "Préstamos", url: () => "/prestamos", link: "prestamo/nuevo" },
    { name: "Inversiones", url: () => "/inversiones", link: "inversion/nueva" },
    { name: "Deudas del hogar", url: () => "/deudas", link: "deuda-hogar/nueva" },
];

test.describe("cada vista de la tabla", () => {
    for (const view of VIEWS) {
        test(`${view.name}: el control de crear y el envío del diálogo se bloquean al tope`, async ({
            page,
            request,
        }) => {
            const state = { used: 0, writes: null };
            await mockEveryLimit(page, state);
            if (view.empty) {
                await open(page, request, "/perfil");
            }
            const seed = view.empty ? null : await seedEverything(request, page);
            const url = view.url({
                groupId: seed?.s.group.id ?? "",
                cardId: seed?.cardId ?? "",
                contactId: seed?.contactId ?? "",
            });
            await page.goto(url);
            const main = page.locator("body");
            const enabled = view.link
                ? main.locator(`a[href*="${view.link}"]`)
                : main.getByRole("button", { name: view.button }).and(page.locator(":not([aria-disabled])"));
            const blocked = page.locator('button[aria-disabled="true"][aria-describedby^="limit-notice"]');
            await expect(enabled.filter({ visible: true }).first()).toBeVisible();
            await enabled.filter({ visible: true }).first().click();
            await expect(page.getByRole("dialog")).toBeVisible();
            const dialogUrl = page.url();

            state.used = 100;
            await page.goto(url);
            await expect(page.locator('[data-testid="limit-notice"][role="alert"]').first()).toBeVisible();
            await expect(blocked.filter({ visible: true }).first()).toBeVisible();
            await expect(enabled.filter({ visible: true })).toHaveCount(0);

            // El diálogo de lista no tiene ruta: su envío se prueba en su spec.
            if (view.link) {
                await page.goto(dialogUrl);
                const submit = page.getByRole("dialog").locator('button[type="submit"]');
                await expect(submit).toHaveAttribute("aria-disabled", "true");
            }
        });
    }
});

test.describe("el uso se vuelve a pedir sin salir de la vista", () => {
    // Al cambiar de tono el aviso anterior sale animado: se espera a que quede solo el nuevo.
    async function expectOnlyNotice(page: Page, text: string): Promise<void> {
        await expect(notice(page).filter({ hasText: text })).toBeVisible();
        await expect(notice(page)).toHaveCount(1);
    }

    async function createRecurring(page: Page): Promise<void> {
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("Nombre", { exact: true }).fill("Internet");
        await dialog.getByLabel("Monto", { exact: true }).fill("599");
        await dialog.getByLabel("Día de pago", { exact: true }).fill("12");
        await dialog.getByRole("radio", { name: /^Nómina/ }).click();
        await dialog.getByRole("button", { name: "Crear pago recurrente" }).click();
        await expect(dialog).toHaveCount(0);
    }

    for (const view of ["", "?vista=calendario"]) {
        test(`crear el último pago recurrente bloquea el alta${view}`, async ({ page, request }) => {
            const state = { used: 99, writes: null };
            await mockEveryLimit(page, state);
            page.on("request", (sent) => {
                if (sent.method() === "POST" && sent.url().endsWith("/pagos-recurrentes")) {
                    state.used = 100;
                }
            });
            await seedEverything(request, page);
            await page.goto(`/pagos-recurrentes${view}`);
            await expectOnlyNotice(page, "99 de 100 pagos recurrentes. Queda 1.");
            await page.locator('a[href*="pago-recurrente/nuevo"]').filter({ visible: true }).first().click();
            await createRecurring(page);
            await expectOnlyNotice(page, "Llegaste al máximo de 100 pagos recurrentes.");
            await expect(page.locator('a[href*="pago-recurrente/nuevo"]').filter({ visible: true })).toHaveCount(0);
        });
    }

    test("registrar la última compra a plazos bloquea y cancelarla desbloquea", async ({ page, request }) => {
        const state = { used: 99, writes: null };
        await mockEveryLimit(page, state);
        page.on("request", (sent) => {
            if (sent.method() === "POST" && sent.url().endsWith("/compras-plazos")) {
                state.used = 100;
            }
            if (sent.method() === "POST" && sent.url().endsWith("/cancelar")) {
                state.used = 99;
            }
        });
        await seedEverything(request, page);
        await page.goto("/movimientos?vista=plazos");
        const create = page.locator('a[href*="compras/nueva"]').filter({ visible: true });
        await create.first().click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("Descripción").fill("Refrigerador");
        await dialog.getByLabel("Monto total").fill("3,000");
        await dialog.getByRole("button", { name: "Registrar compra a plazos" }).click();
        await expect(dialog).toHaveCount(0);
        await expectOnlyNotice(page, "Llegaste al máximo de 100 compras a plazos activas.");
        await expect(create).toHaveCount(0);

        await page.getByRole("button", { name: /^Cancelar plan/ }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar plan", exact: true }).click();
        await expectOnlyNotice(page, "99 de 100 compras a plazos activas. Queda 1.");
        await expect(create.first()).toBeVisible();
    });
});

test.describe("aviso de cupo en movimiento y gasto compartido", () => {
    const writes = { used: 500, limit: 500, resetInSeconds: 90 };
    const message = "Llegaste al máximo de cambios de hoy. Podrás guardar en 01:30.";

    test("los dos diálogos lo avisan sin bloquear", async ({ page, request }) => {
        await mockEveryLimit(page, { used: 0, writes });
        const { cardId } = await seedEverything(request, page);
        for (const url of [`/cuentas/${cardId}(modal:movimiento/nuevo;cuenta=${cardId})`, "/gastos-grupo/nuevo"]) {
            await page.goto(url);
            const dialog = page.getByRole("dialog");
            await expect(dialog.getByTestId("write-quota-notice")).toContainText(message);
            await expect(dialog.locator('button[type="submit"]')).not.toHaveAttribute("aria-disabled", "true");
        }
    });
});
