import { expect, test, type Page } from "@playwright/test";
import { goToNav, mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday, dayOfMonth, type AccountsApiSession } from "./support/accounts";
import { contrast } from "./support/contrast";
import { expectTouchTarget } from "./support/geometry";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

async function start(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    return { user, api };
}

async function setup(page: Page, request: Request) {
    const { user, api } = await start(page, request);
    const cutOffDay = dayOfMonth(civilToday(1));
    const visa = await api.create({
        name: "Visa",
        type: "CREDIT",
        creditLimitInCents: 2_000_000,
        cutOffDay,
        paymentDueDays: 20,
    });
    const nomina = await api.create({ name: "Nomina", type: "DEBIT" });
    await api.move(nomina.id, "INCOME", 500_000);
    return { user, api, visa, nomina };
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const cards = (page: Page) => page.locator("zx-recurring-card");
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const calendarMark = (page: Page) => page.locator("[data-testid='month-title'], [data-testid='month-block']");
const view = (page: Page, name: "pagos" | "calendario") => page.getByTestId(`view-${name}`);
const today = () => civilToday();
const modal = (page: Page) => page.getByRole("dialog");
const newAction = (page: Page) =>
    (page.viewportSize()?.width ?? 0) < 768
        ? page.getByTestId("header-context").getByTestId("header-action")
        : page.getByTestId("new-payment");
const NEW_URL = "/pagos-recurrentes(modal:pago-recurrente/nuevo)";
const confirmUrl = (id: string, origin = "/pagos-recurrentes") =>
    new RegExp(
        `${origin.replace(/[()/]/g, "\\$&")}\\(modal:pago-recurrente/${id}/confirmar;ocurrencia=\\d{4}-\\d{2}-\\d{2}\\)$`,
    );
const field = (page: Page, label: string) => modal(page).getByLabel(label, { exact: true });

async function open(page: Page, user: Awaited<ReturnType<typeof start>>["user"], url: string) {
    await signIn(page, user);
    await page.goto(url);
}

async function useTheme(page: Page, dark: boolean) {
    await page.addInitScript(
        (theme) => {
            localStorage.setItem("zx.theme", theme);
        },
        dark ? "dark" : "light",
    );
}

async function asReader(page: Page) {
    await page.route("**/api/v1/auth/me", async (route) => {
        const response = await route.fetch();
        const body = (await response.json()) as Record<string, unknown>;
        await route.fulfill({ response, json: { ...body, role: "READER" } });
    });
}

async function seedInternet(api: AccountsApiSession, accountId: string, patch: object = {}) {
    return api.createRecurring({
        name: "Internet",
        amountInCents: 59_900,
        accountId,
        payDay: dayOfMonth(today()),
        category: "UTILITIES",
        processingDays: 4,
        ...patch,
    });
}

test.describe("pagos recurrentes: lista y alta", () => {
    test("el menú lleva a /pagos-recurrentes y sin pagos muestra el vacío con la acción de alta", async ({
        page,
        request,
    }) => {
        const { user } = await start(page, request);
        await signIn(page, user);
        await goToNav(page, "Pagos recurrentes");
        await expect(page).toHaveURL("/pagos-recurrentes");
        await expect(page).toHaveTitle("Pagos recurrentes · Zaldeo");
        await expect(page.getByRole("heading", { name: "Pagos recurrentes", level: 1 })).toBeVisible();
        await expect(page.getByText("Aún no tienes pagos recurrentes")).toBeVisible();
        await page.locator("zx-empty-state").getByRole("link", { name: "Nuevo pago recurrente" }).click();
        await expect(page).toHaveURL(NEW_URL);
        await expect(modal(page).getByRole("heading", { name: "Nuevo pago recurrente" })).toBeVisible();
    });

    test("crear un pago desde el formulario lo muestra en la lista con su monto, cuenta y próxima fecha", async ({
        page,
        request,
    }) => {
        const { user } = await setup(page, request);
        await open(page, user, "/pagos-recurrentes/nuevo");
        await field(page, "Nombre").fill("Internet");
        await field(page, "Monto").fill("599");
        await field(page, "Día de pago").fill("12");
        await modal(page).getByRole("radio", { name: /^Visa/ }).click();
        await field(page, "Categoría").selectOption("UTILITIES");
        await modal(page).getByRole("button", { name: "Crear pago recurrente" }).click();
        await expect(toast(page, "Pago recurrente creado")).toBeVisible();
        await expect(modal(page)).toHaveCount(0);
        await expect(page).toHaveURL("/pagos-recurrentes");
        await expect(cards(page)).toHaveCount(1);
        await expect(cards(page).first()).toContainText("$599.00");
        await expect(cards(page).first()).toContainText("Visa");
        await expect(cards(page).first()).toContainText("Servicios");
        await expect(cards(page).first()).toContainText("Próximo pago");
    });

    test("el envío vacío marca los campos y no crea nada", async ({ page, request }) => {
        const { user } = await setup(page, request);
        await open(page, user, "/pagos-recurrentes/nuevo");
        await expect(page).toHaveURL(NEW_URL);
        await modal(page).getByRole("button", { name: "Crear pago recurrente" }).click();
        await expect(modal(page).getByText("Escribe el nombre del pago.")).toBeVisible();
        await expect(modal(page).getByText("Elige la cuenta de cargo.")).toBeVisible();
        await expect(page).toHaveURL(NEW_URL);
    });

    test("el selector de frecuencia cambia los campos y febrero admite hasta el 29", async ({ page, request }) => {
        const { user } = await setup(page, request);
        await open(page, user, "/pagos-recurrentes/nuevo");
        await modal(page).getByRole("radio", { name: "Semanal" }).click();
        await expect(field(page, "Día de la semana")).toBeVisible();
        await expect(field(page, "Día de pago")).toHaveCount(0);
        await modal(page).getByRole("radio", { name: "Anual" }).click();
        await field(page, "Mes").selectOption("2");
        await expect(field(page, "Día de pago")).toHaveAttribute("aria-valuemax", "29");
    });

    test("el alta semanal y la anual se crean desde el formulario y la lista las describe", async ({
        page,
        request,
    }) => {
        const { user } = await setup(page, request);
        await open(page, user, "/pagos-recurrentes/nuevo");
        await field(page, "Nombre").fill("Gimnasio");
        await field(page, "Monto").fill("450");
        await modal(page).getByRole("radio", { name: "Semanal" }).click();
        await field(page, "Día de la semana").selectOption("3");
        await modal(page).getByRole("radio", { name: /^Visa/ }).click();
        await modal(page).getByRole("button", { name: "Crear pago recurrente" }).click();
        await expect(toast(page, "Pago recurrente creado")).toBeVisible();
        await expect(modal(page)).toHaveCount(0);
        await expect(cards(page)).toHaveCount(1);
        await expect(cards(page).first()).toContainText("Gimnasio");

        await newAction(page).click();
        await field(page, "Nombre").fill("Seguro");
        await field(page, "Monto").fill("12500");
        await modal(page).getByRole("radio", { name: "Anual" }).click();
        await field(page, "Mes").selectOption("2");
        await field(page, "Día de pago").fill("29");
        await modal(page).getByRole("radio", { name: /^Visa/ }).click();
        await modal(page).getByRole("button", { name: "Crear pago recurrente" }).click();
        await expect(toast(page, "Pago recurrente creado")).toBeVisible();
        await expect(modal(page)).toHaveCount(0);
        await expect(cards(page)).toHaveCount(2);
    });

    test("un día inexistente en anual lo rechaza la API con 400 y el formulario limita el día a 30 en abril", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        const response = await api.tryRecurring({
            name: "Imposible",
            amountInCents: 1_000,
            accountId: visa.id,
            frequency: "YEARLY",
            payDay: 31,
            payMonth: 4,
            processingDays: 0,
        });
        expect(response.status).toBe(400);
        await open(page, user, "/pagos-recurrentes/nuevo");
        await field(page, "Nombre").fill("Imposible");
        await field(page, "Monto").fill("10");
        await modal(page).getByRole("radio", { name: "Anual" }).click();
        await field(page, "Mes").selectOption("4");
        await field(page, "Día de pago").fill("31");
        await expect(field(page, "Día de pago")).toHaveAttribute("aria-valuemax", "30");
        await field(page, "Día de pago").blur();
        await expect(field(page, "Día de pago")).toHaveValue("30");
    });

    test("con 100 pagos la alta queda bloqueada con su motivo y la API rechaza el 101", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        for (let index = 0; index < 100; index++) {
            await api.createRecurring({
                name: `Pago ${String(index)}`,
                amountInCents: 1_000,
                accountId: visa.id,
                payDay: 5,
            });
        }
        const extra = await api.tryRecurring({
            name: "Uno más",
            amountInCents: 1_000,
            accountId: visa.id,
            frequency: "MONTHLY",
            payDay: 5,
            processingDays: 0,
        });
        expect(extra.status).toBe(409);
        expect(extra.body.error?.code).toBe("limit_reached");
        await open(page, user, "/pagos-recurrentes");
        await expect(page.getByTestId("limit-notice")).toContainText("Llegaste al máximo de 100 pagos recurrentes.");
        await expect(page.getByTestId("new-payment")).toHaveAttribute("aria-disabled", "true");
        await expect(page.getByTestId("payment-count")).toHaveText("100 pagos recurrentes");
        await expect(cards(page)).toHaveCount(20);
        await expect(page.getByTestId("recurring-pager")).toBeVisible();
    });

    test("el pago de otro usuario responde 404 y el detalle dice que no lo encuentra", async ({ page, request }) => {
        const owner = await setup(page, request);
        const payment = await seedInternet(owner.api, owner.visa.id);
        const other = await registerViaApi(request, newUser("Otra Persona"));
        await open(page, other, `/pagos-recurrentes/${payment.id}`);
        await expect(page.getByText("No encontramos este pago")).toBeVisible();
        await expect(page.getByRole("link", { name: "Volver a Pagos recurrentes" })).toBeVisible();
    });

    test("un error 500 simulado muestra el error y «Reintentar» recupera la lista", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        await seedInternet(api, visa.id);
        let failing = true;
        await page.route("**/api/v1/pagos-recurrentes?*", async (route) => {
            if (failing && route.request().method() === "GET") {
                failing = false;
                await route.fulfill({
                    status: 500,
                    contentType: "application/json",
                    body: JSON.stringify({ error: { code: "internal_server_error", message: "x" } }),
                });
                return;
            }
            await route.fallback();
        });
        await open(page, user, "/pagos-recurrentes");
        await expect(page.getByText("Algo salió mal de nuestro lado. Inténtalo más tarde.")).toBeVisible();
        await page.getByRole("button", { name: "Reintentar" }).click();
        await expect(cards(page)).toHaveCount(1);
    });

    test("un lector ve la lista sin acciones de escritura y /nuevo lo devuelve a Cuentas", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        await seedInternet(api, visa.id);
        await signIn(page, user);
        await asReader(page);
        await page.goto("/pagos-recurrentes");
        await expect(cards(page)).toHaveCount(1);
        await expect(page.getByRole("link", { name: "Nuevo pago recurrente" })).toHaveCount(0);
        await expect(page.getByRole("link", { name: /^Confirmar/ })).toHaveCount(0);
        await expect(page.getByRole("link", { name: /^Editar/ })).toHaveCount(0);
        await expect(page.getByRole("button", { name: /^Dar de baja/ })).toHaveCount(0);
        await page.goto("/pagos-recurrentes/nuevo");
        await expect(page).toHaveURL("/cuentas");
    });
});

test.describe("pagos recurrentes: confirmar", () => {
    test("el caso real: pago con demora de 4 días que pasa al ciclo siguiente", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id);
        await open(page, user, `/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}&origen=pagos`);
        await expect(page).toHaveURL(confirmUrl(payment.id));
        await expect(modal(page).getByRole("heading", { name: "Confirmar pago" })).toBeVisible();
        await expect(field(page, "Monto")).toHaveValue("599.00");
        await expect(field(page, "Fecha en que pagaste")).toHaveValue(today());
        await expect(field(page, "Fecha de asiento")).toHaveValue(civilToday(4));
        await expect(modal(page).getByTestId("preview-line")).toContainText("Crédito disponible de Visa después:");
        await modal(page).getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(
            toast(page, /Pago de Internet confirmado\. Pasa al ciclo siguiente: cuenta en el corte del/),
        ).toBeVisible();
        await expect(modal(page)).toHaveCount(0);
        await expect(page).toHaveURL("/pagos-recurrentes");
    });

    test("«Igual que la fecha de pago» iguala el asiento y el envío lo manda tal cual", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id);
        await open(page, user, `/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}`);
        await expect(field(page, "Fecha de asiento")).toHaveValue(civilToday(4));
        await modal(page).getByTestId("same-posted").click();
        await expect(field(page, "Fecha de asiento")).toHaveValue(today());
        await modal(page).getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(toast(page, /Pago de Internet confirmado/)).toBeVisible();
        await expect(modal(page)).toHaveCount(0);
    });

    test("un pago de débito sin saldo suficiente avisa del disponible y se confirma al bajar el monto", async ({
        page,
        request,
    }) => {
        const { user, api } = await start(page, request);
        const pocket = await api.create({ name: "Cartera", type: "DEBIT" });
        await api.move(pocket.id, "INCOME", 10_000);
        const payment = await api.createRecurring({
            name: "Agua",
            amountInCents: 59_900,
            accountId: pocket.id,
            payDay: dayOfMonth(today()),
        });
        await open(page, user, `/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}`);
        await field(page, "Descripción (opcional)").fill("Recibo");
        await modal(page).getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(modal(page).getByText("Saldo insuficiente en «Cartera». Disponible: $100.00.")).toBeVisible();
        await expect(modal(page).getByText("El monto es mayor que el saldo disponible.")).toBeVisible();
        await expect(field(page, "Descripción (opcional)")).toHaveValue("Recibo");
        await field(page, "Monto").fill("80");
        await modal(page).getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(toast(page, "Pago de Agua confirmado")).toBeVisible();
        await expect(modal(page)).toHaveCount(0);
    });

    test("una tarjeta sin crédito suficiente avisa del límite", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const small = await api.create({
            name: "Chica",
            type: "CREDIT",
            creditLimitInCents: 50_000,
            cutOffDay: 20,
            paymentDueDays: 20,
        });
        const payment = await api.createRecurring({
            name: "Renta",
            amountInCents: 59_900,
            accountId: small.id,
            payDay: dayOfMonth(today()),
        });
        await open(page, user, `/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}`);
        await modal(page).getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(
            modal(page).getByText(/Excede el límite de crédito de «Chica»\. Crédito disponible: \$500\.00\./),
        ).toBeVisible();
        await expect(modal(page).getByText("El monto es mayor que el crédito disponible.")).toBeVisible();
    });

    test("confirmar dos veces la misma ocurrencia da un conflicto y la lista se actualiza", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id, { processingDays: 0 });
        await open(page, user, `/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}`);
        await expect(field(page, "Monto")).toBeVisible();
        const first = await api.confirmRecurring(payment.id, {
            occurrenceDate: today(),
            postedDate: today(),
        });
        expect(first.status).toBe(201);
        await modal(page).getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(
            modal(page).getByText("Esa ocurrencia ya no se puede confirmar. Actualizamos la lista."),
        ).toBeVisible();
        const second = await api.confirmRecurring(payment.id, { occurrenceDate: today(), postedDate: today() });
        expect(second.status).toBe(409);
        expect(second.body.error?.code).toBe("conflict");
    });

    test("un lector no puede abrir la confirmación", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id);
        await signIn(page, user);
        await asReader(page);
        await page.goto(`/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}`);
        await expect(page).toHaveURL("/cuentas");
    });
});

test.describe("pagos recurrentes: detalle, edición y baja", () => {
    test("editar cambia el nombre y el monto sin tocar lo ya confirmado", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id, { processingDays: 0 });
        const confirmed = await api.confirmRecurring(payment.id, { occurrenceDate: today(), postedDate: today() });
        expect(confirmed.status).toBe(201);
        await open(page, user, `/pagos-recurrentes/${payment.id}/editar`);
        await expect(page).toHaveURL(`/pagos-recurrentes/${payment.id}(modal:pago-recurrente/${payment.id}/editar)`);
        await expect(field(page, "Nombre")).toHaveValue("Internet");
        await expect(modal(page).getByTestId("edit-note")).toContainText(
            "Los cambios afectan solo a las ocurrencias futuras sin confirmar; lo ya confirmado no cambia.",
        );
        await field(page, "Nombre").fill("Internet fibra");
        await field(page, "Monto").fill("699");
        await modal(page).getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Cambios guardados")).toBeVisible();
        await expect(modal(page)).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Internet fibra", level: 1 })).toBeVisible();
        await expect(page.getByLabel("Datos del pago recurrente")).toContainText("$699.00");
        const movements = await api.movements(visa.id);
        expect(movements.map((movement) => movement.description)).toEqual(["Internet"]);
    });

    test("dar de baja conserva el movimiento ya confirmado", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id, { processingDays: 0 });
        await api.confirmRecurring(payment.id, { occurrenceDate: today(), postedDate: today() });
        await open(page, user, "/pagos-recurrentes");
        await cards(page)
            .first()
            .getByRole("button", { name: /^Dar de baja/ })
            .click();
        const dialog = page.getByRole("alertdialog");
        await expect(dialog).toContainText("Los pagos que ya confirmaste se conservan en tus movimientos.");
        await dialog.getByRole("button", { name: "Dar de baja" }).click();
        await expect(toast(page, "Pago recurrente dado de baja")).toBeVisible();
        await expect(page.getByText("Aún no tienes pagos recurrentes")).toBeVisible();
        expect((await api.movements(visa.id)).length).toBe(1);
    });

    test("el detalle lista las ocurrencias y «Confirmar próximo pago» abre la confirmación", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id);
        await open(page, user, `/pagos-recurrentes/${payment.id}`);
        await expect(page.getByRole("heading", { name: "Internet", level: 1 })).toBeVisible();
        await expect(page.locator("zx-occurrence-list [data-testid='occurrence-row']").first()).toBeVisible();
        await page.getByRole("link", { name: "Confirmar próximo pago" }).click();
        await expect(page).toHaveURL(confirmUrl(payment.id, `/pagos-recurrentes/${payment.id}`));
        await expect(modal(page).getByRole("heading", { name: "Confirmar pago" })).toBeVisible();
    });
});

test.describe("pagos recurrentes: calendario", () => {
    test("un pago vencido aparece como pendiente en el calendario del mes", async ({ page, request }, info) => {
        const { user, api, visa } = await setup(page, request);
        const past = civilToday(-3);
        test.skip(
            info.project.name !== "desktop" && past.slice(0, 7) !== civilToday().slice(0, 7),
            "El calendario móvil no navega de mes",
        );
        await api.createRecurring({
            name: "Gimnasio",
            amountInCents: 45_000,
            accountId: visa.id,
            payDay: dayOfMonth(past),
            startDate: past,
        });
        await open(page, user, `/pagos-recurrentes?vista=calendario&estado=pendientes&mes=${past.slice(0, 7)}`);
        await expect(view(page, "calendario")).toHaveAttribute("aria-current", "page");
        const rows = page.locator("[data-testid='occurrence-row']");
        await expect(rows).toHaveCount(1);
        await expect(rows.first()).toContainText(/Venc/);
    });

    test("el calendario navega de mes, vuelve con «Este mes» y no pasa de 12 meses", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name !== "desktop", "El calendario móvil no navega de mes");
        const { user, api, visa } = await setup(page, request);
        await seedInternet(api, visa.id);
        await open(page, user, "/pagos-recurrentes?vista=calendario");
        const title = page.getByTestId("month-title");
        const current = await title.textContent();
        await page.getByRole("button", { name: "Mes siguiente" }).click();
        await expect(title).not.toHaveText(current ?? "");
        await page.getByRole("button", { name: "Este mes" }).click();
        await expect(title).toHaveText(current ?? "");
        await expect(page).toHaveURL("/pagos-recurrentes?vista=calendario");
        for (let step = 0; step < 12; step++) {
            await page.getByRole("button", { name: "Mes siguiente" }).click();
        }
        await expect(page.getByRole("button", { name: "Mes siguiente" })).toHaveAttribute("aria-disabled", "true");
    });

    test("cambiar de vista nunca deja dos contenidos a la vez", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        await seedInternet(api, visa.id);
        await open(page, user, "/pagos-recurrentes");
        await expect(cards(page)).toHaveCount(1);
        await view(page, "calendario").click();
        await expect(calendarMark(page)).toBeVisible();
        await expect(cards(page)).toHaveCount(0);
        await view(page, "pagos").click();
        await expect(calendarMark(page)).toHaveCount(0);
        await expect(cards(page)).toHaveCount(1);
    });
});

test.describe("pagos recurrentes: enlaces desde el tablero y los cortes", () => {
    test("la agenda del tablero ofrece «Confirmar» en la fila del pago, abre la confirmación sobre el inicio y «Cancelar» vuelve a él", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id);
        await signIn(page, user);
        const row = page.locator("zx-dashboard-agenda").getByRole("listitem").filter({ hasText: "Internet" }).first();
        await expect(row).toBeVisible();
        await expect(row.getByRole("link", { name: /^Confirmar/ })).toHaveCount(1);
        await expect(page.locator("zx-dashboard-agenda").getByRole("link", { name: /^Confirmar/ })).toHaveCount(1);
        await row.getByRole("link", { name: /^Confirmar/ }).click();
        await expect(page).toHaveURL(confirmUrl(payment.id, "/"));
        await expect(page.locator("zx-dashboard-agenda")).toBeAttached();
        await modal(page).getByRole("button", { name: "Cancelar" }).click();
        await expect(modal(page)).toHaveCount(0);
        await expect(page).toHaveURL("/");
    });
});

test.describe("pagos recurrentes: aspecto", () => {
    for (const dark of [false, true]) {
        test(`la lista, el formulario y la confirmación no desbordan y cumplen 44 px y contraste en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            const { user, api, visa } = await setup(page, request);
            const payment = await seedInternet(api, visa.id, {
                name: "Un pago con un nombre bastante largo para probar el ajuste de línea",
            });
            await useTheme(page, dark);
            await open(page, user, "/pagos-recurrentes");
            await expect(cards(page)).toHaveCount(1);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const card = cards(page).first();
            const surface = await card.locator("article").evaluate((el) => getComputedStyle(el).backgroundColor);
            const name = await card.locator("h3").evaluate((el) => getComputedStyle(el).color);
            expect(contrast(name, surface)).toBeGreaterThanOrEqual(4.5);
            const badge = card.locator("span.rounded-full").first();
            const pill = await badge.evaluate((el) => ({
                color: getComputedStyle(el).color,
                background: getComputedStyle(el).backgroundColor,
            }));
            expect(contrast(pill.color, pill.background)).toBeGreaterThanOrEqual(4.5);
            for (const control of [
                card.getByRole("link", { name: /^Ver detalle/ }),
                card.getByRole("link", { name: /^Confirmar/ }),
                card.getByRole("link", { name: /^Editar/ }),
                card.getByRole("button", { name: /^Dar de baja/ }),
            ]) {
                await expect.poll(async () => (await control.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.99);
            }
            // Las pestañas miden 36 px desde 768 px.
            await expectTouchTarget(view(page, "calendario"), {
                axis: "height",
                minimum: test.info().project.name === "mobile" ? 44 : 36,
            });

            await page.goto("/pagos-recurrentes/nuevo");
            await expect(field(page, "Nombre")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await expect
                .poll(
                    async () =>
                        (await modal(page).getByRole("button", { name: "Crear pago recurrente" }).boundingBox())
                            ?.height ?? 0,
                )
                .toBeGreaterThanOrEqual(43.99);

            await page.goto(`/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}`);
            await expect(field(page, "Monto")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const { text, surface: previewSurface } = await modal(page)
                .getByTestId("preview-after")
                .evaluate((el) => {
                    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
                    if (!ctx) {
                        throw new Error("Sin canvas");
                    }
                    const rgba = (css: string): [number, number, number, number] => {
                        ctx.clearRect(0, 0, 1, 1);
                        ctx.fillStyle = css;
                        ctx.fillRect(0, 0, 1, 1);
                        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
                        return [r, g, b, a / 255];
                    };
                    const layers: [number, number, number, number][] = [];
                    for (let node: Element | null = el; node; node = node.parentElement) {
                        layers.push(rgba(getComputedStyle(node).backgroundColor));
                    }
                    let base: [number, number, number] = [255, 255, 255];
                    for (const [r, g, b, a] of layers.reverse()) {
                        base = [r * a + base[0] * (1 - a), g * a + base[1] * (1 - a), b * a + base[2] * (1 - a)];
                    }
                    const [tr, tg, tb] = rgba(getComputedStyle(el).color);
                    return {
                        text: `rgb(${String(tr)}, ${String(tg)}, ${String(tb)})`,
                        surface: `rgb(${base.map((value) => String(Math.round(value))).join(", ")})`,
                    };
                });
            expect(contrast(text, previewSurface)).toBeGreaterThanOrEqual(4.5);
        });
    }

    test("con movimiento reducido las filas no se trasladan y la lista sigue operable", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        await seedInternet(api, visa.id);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await open(page, user, "/pagos-recurrentes");
        await expect(cards(page)).toHaveCount(1);
        const item = page.locator("zx-recurring-list-page ul[role='list'] > li").first();
        expect(await item.evaluate((el) => getComputedStyle(el).transform)).toBe("none");
        await view(page, "calendario").click();
        await expect(calendarMark(page)).toBeVisible();
    });

    test("el foco queda en un lugar útil: el primer campo inválido del alta", async ({ page, request }) => {
        const { user } = await setup(page, request);
        await open(page, user, "/pagos-recurrentes/nuevo");
        await modal(page).getByRole("button", { name: "Crear pago recurrente" }).click();
        await expect(field(page, "Nombre")).toBeFocused();
    });
});

test.describe("pagos recurrentes: móvil", () => {
    test.use({ viewport: { width: 412, height: 900 } });

    test("la cabecera trae la flecha, «Nuevo pago» y la lista calca la tarjeta móvil sin desbordar", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        await seedInternet(api, visa.id);
        await open(page, user, "/pagos-recurrentes");
        const header = page.getByTestId("header-context");
        await expect(header.getByTestId("header-context-title")).toHaveText("Pagos recurrentes");
        const action = header.getByTestId("header-action");
        await expect(action).toHaveText(/Nuevo pago/);
        await expect.poll(async () => (await action.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.99);
        await expect(page.getByRole("heading", { name: "Pagos recurrentes", level: 1 })).toBeAttached();
        await expect(page.getByText("Pagos · Pagos periódicos")).toBeVisible();
        await expect(page.getByTestId("more-filters")).toHaveCount(0);
        await expect(cards(page)).toHaveCount(1);
        await expect(cards(page).first()).toContainText("Cuenta · Categoría");
        await expect(cards(page).first()).toContainText("Visa · Servicios");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await action.click();
        await expect(page).toHaveURL(NEW_URL);
        await expect(modal(page).getByRole("heading", { name: "Nuevo pago recurrente" })).toBeVisible();
    });

    test("el calendario móvil muestra el bloque del mes con su total y filas que abren el detalle", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id);
        await open(page, user, "/pagos-recurrentes");
        await view(page, "calendario").click();
        const block = page.getByTestId("month-block");
        await expect(block).toBeVisible();
        await expect(block.getByTestId("month-total")).toContainText("Total: $");
        await expect(page.getByRole("button", { name: "Mes siguiente" })).toHaveCount(0);
        await block.getByTestId("occurrence-row").first().getByRole("link").click();
        await expect(page).toHaveURL(`/pagos-recurrentes/${payment.id}`);
    });

    test("el detalle móvil trae «Confirmar» en la cabecera y la ficha con sus filas de ocurrencia", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id);
        await open(page, user, `/pagos-recurrentes/${payment.id}`);
        const header = page.getByTestId("header-context");
        await expect(header.getByTestId("header-context-title")).toHaveText("Internet");
        await expect(page.getByText("Configuración del pago")).toBeVisible();
        await expect(page.getByText("Asiento en el banco")).toBeVisible();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await header.getByTestId("header-action").click();
        await expect(page).toHaveURL(confirmUrl(payment.id, `/pagos-recurrentes/${payment.id}`));
    });
});
