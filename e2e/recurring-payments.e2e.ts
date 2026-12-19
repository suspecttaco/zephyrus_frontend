import { expect, test, type Page } from "@playwright/test";
import { isDesktop, mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday, dayOfMonth, type AccountsApiSession } from "./support/accounts";
import { contrast } from "./support/contrast";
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
const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
const today = () => civilToday();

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
        if (isDesktop(page)) {
            await page
                .getByRole("navigation", { name: "Navegación principal" })
                .getByRole("link", { name: "Pagos recurrentes" })
                .click();
        } else {
            await page.getByRole("button", { name: "Abrir menú de navegación" }).click();
            await page
                .getByRole("dialog", { name: "Menú de navegación" })
                .getByRole("link", { name: "Pagos recurrentes" })
                .click();
        }
        await expect(page).toHaveURL("/pagos-recurrentes");
        await expect(page).toHaveTitle("Pagos recurrentes · Zephyrus");
        await expect(page.getByRole("heading", { name: "Pagos recurrentes", level: 1 })).toBeVisible();
        await expect(page.getByText("Aún no tienes pagos recurrentes")).toBeVisible();
        await page.locator("zx-empty-state").getByRole("link", { name: "Nuevo pago recurrente" }).click();
        await expect(page).toHaveURL("/pagos-recurrentes/nuevo");
    });

    test("crear un pago desde el formulario lo muestra en la lista con su monto, cuenta y próxima fecha", async ({
        page,
        request,
    }) => {
        const { user } = await setup(page, request);
        await open(page, user, "/pagos-recurrentes/nuevo");
        await page.getByLabel("Nombre").fill("Internet");
        await page.getByLabel("Monto", { exact: true }).fill("599");
        await page.getByLabel("Día de pago").fill("12");
        await page.getByRole("radio", { name: /^Visa/ }).click();
        await page.getByLabel("Categoría").selectOption("UTILITIES");
        await page.getByRole("button", { name: "Crear pago recurrente" }).click();
        await expect(toast(page, "Pago recurrente creado")).toBeVisible();
        await expect(page.getByRole("heading", { name: "Internet", level: 1 })).toBeVisible();
        await expect(page.getByText("El día 12 de cada mes").first()).toBeVisible();
        await page.goto("/pagos-recurrentes");
        await expect(cards(page)).toHaveCount(1);
        await expect(cards(page).first()).toContainText("$599.00");
        await expect(cards(page).first()).toContainText("Visa");
        await expect(cards(page).first()).toContainText("Servicios");
        await expect(cards(page).first()).toContainText("Próximo pago:");
    });

    test("el envío vacío marca los campos y no crea nada", async ({ page, request }) => {
        const { user } = await setup(page, request);
        await open(page, user, "/pagos-recurrentes/nuevo");
        await page.getByRole("button", { name: "Crear pago recurrente" }).click();
        await expect(page.getByText("Escribe el nombre del pago.")).toBeVisible();
        await expect(page.getByText("Elige la cuenta de cargo.")).toBeVisible();
        await expect(page).toHaveURL("/pagos-recurrentes/nuevo");
    });

    test("el selector de frecuencia cambia los campos y el 29 de febrero avisa del 28", async ({ page, request }) => {
        const { user } = await setup(page, request);
        await open(page, user, "/pagos-recurrentes/nuevo");
        await page.getByRole("radio", { name: "Semanal" }).click();
        await expect(page.getByLabel("Día de la semana")).toBeVisible();
        await expect(page.getByLabel("Día de pago")).toHaveCount(0);
        await page.getByRole("radio", { name: "Anual" }).click();
        await page.getByLabel("Mes", { exact: true }).selectOption("2");
        await page.getByLabel("Día de pago").fill("29");
        await expect(page.getByText("En años no bisiestos cae el 28")).toBeVisible();
    });

    test("el alta semanal y la anual se crean desde el formulario y la lista las describe", async ({
        page,
        request,
    }) => {
        const { user } = await setup(page, request);
        await open(page, user, "/pagos-recurrentes/nuevo");
        await page.getByLabel("Nombre").fill("Gimnasio");
        await page.getByLabel("Monto", { exact: true }).fill("450");
        await page.getByRole("radio", { name: "Semanal" }).click();
        await page.getByLabel("Día de la semana").selectOption("3");
        await page.getByRole("radio", { name: /^Visa/ }).click();
        await page.getByRole("button", { name: "Crear pago recurrente" }).click();
        await expect(toast(page, "Pago recurrente creado")).toBeVisible();
        await expect(page.getByText("Cada miércoles").first()).toBeVisible();

        await page.goto("/pagos-recurrentes/nuevo");
        await page.getByLabel("Nombre").fill("Seguro");
        await page.getByLabel("Monto", { exact: true }).fill("12500");
        await page.getByRole("radio", { name: "Anual" }).click();
        await page.getByLabel("Mes", { exact: true }).selectOption("2");
        await page.getByLabel("Día de pago").fill("29");
        await page.getByRole("radio", { name: /^Visa/ }).click();
        await page.getByRole("button", { name: "Crear pago recurrente" }).click();
        await expect(toast(page, "Pago recurrente creado")).toBeVisible();
        await expect(page.getByText("Cada 29 de febrero (el 28 en años no bisiestos)").first()).toBeVisible();
        await page.goto("/pagos-recurrentes");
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
        await page.getByLabel("Nombre").fill("Imposible");
        await page.getByLabel("Monto", { exact: true }).fill("10");
        await page.getByRole("radio", { name: "Anual" }).click();
        await page.getByLabel("Mes", { exact: true }).selectOption("4");
        await page.getByLabel("Día de pago").fill("31");
        await expect(page.getByLabel("Día de pago")).toHaveAttribute("aria-valuemax", "30");
        await page.getByLabel("Día de pago").blur();
        await expect(page.getByLabel("Día de pago")).toHaveValue("30");
    });

    test("con 100 pagos el botón de alta queda inactivo y la API rechaza el 101", async ({ page, request }) => {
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
        expect(extra.body.error?.code).toBe("conflict");
        await open(page, user, "/pagos-recurrentes");
        await expect(page.getByTestId("limit-legend")).toHaveText("Llegaste al máximo de 100 pagos recurrentes");
        await expect(page.getByTestId("new-payment")).toHaveAttribute("aria-disabled", "true");
    });

    test("el pago de otro usuario responde 404 y el detalle dice que no lo encuentra", async ({ page, request }) => {
        const owner = await setup(page, request);
        const payment = await seedInternet(owner.api, owner.visa.id);
        const other = await registerViaApi(request, newUser("Otra Persona"));
        await open(page, other, `/pagos-recurrentes/${payment.id}`);
        await expect(page.getByText("No encontramos este pago")).toBeVisible();
        await expect(page.getByRole("link", { name: "Volver a pagos recurrentes" })).toBeVisible();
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

    test("un lector ve la lista sin acciones de escritura y /nuevo lo devuelve a la lista", async ({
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
        await expect(page).toHaveURL("/pagos-recurrentes");
    });
});

test.describe("pagos recurrentes: confirmar", () => {
    test("el caso real: pago con demora de 4 días que pasa al ciclo siguiente", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id);
        await open(page, user, `/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}&origen=pagos`);
        await expect(page.getByRole("heading", { name: "Confirmar pago", level: 1 })).toBeVisible();
        await expect(page.getByLabel("Monto", { exact: true })).toHaveValue("599.00");
        await expect(page.getByLabel("Fecha en que pagaste")).toHaveValue(today());
        await expect(page.getByLabel("Fecha de asiento")).toHaveValue(civilToday(4));
        await expect(page.getByText("Crédito disponible de Visa después:")).toBeVisible();
        await page.getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(toast(page, "Pago confirmado: Internet, $599.00")).toBeVisible();
        const result = page.getByTestId("confirm-result");
        await expect(result).toBeVisible();
        await expect(page.locator("#confirm-result-title")).toBeFocused();
        await expect(result).toContainText("En proceso");
        await expect(result.getByTestId("cycle-block")).toContainText("Contará en el corte del");
        await expect(result.getByTestId("shift-notice")).toContainText("pasa al ciclo siguiente");
        await expect(result.getByTestId("result-figure")).toHaveText("$19,401.00");
        await result.getByRole("link", { name: "Ver ciclo" }).click();
        await expect(page).toHaveURL(new RegExp(`/cortes/${visa.id}\\?corte=\\d{4}-\\d{2}-\\d{2}$`));
    });

    test("la fecha de asiento se corrige desde el resultado y el aviso de ciclo desaparece", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id);
        await open(page, user, `/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}`);
        await page.getByRole("button", { name: "Confirmar pago", exact: true }).click();
        const result = page.getByTestId("confirm-result");
        await expect(result.getByTestId("shift-notice")).toBeVisible();
        await result.getByRole("button", { name: "Corregir asiento" }).click();
        const fix = result.getByRole("form", { name: "Corregir fecha de asiento" });
        await fix.getByLabel("Fecha de asiento").fill(today());
        await fix.getByRole("button", { name: "Guardar" }).click();
        await expect(toast(page, "Fecha de asiento actualizada")).toBeVisible();
        await expect(result.getByTestId("shift-notice")).toHaveCount(0);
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
        await page.getByLabel("Descripción (opcional)").fill("Recibo");
        await page.getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(page.getByText("Saldo insuficiente en «Cartera». Disponible: $100.00.")).toBeVisible();
        await expect(page.getByText("El monto es mayor que el saldo disponible.")).toBeVisible();
        await expect(page.getByLabel("Descripción (opcional)")).toHaveValue("Recibo");
        await page.getByLabel("Monto", { exact: true }).fill("80");
        await page.getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(page.getByTestId("confirm-result")).toBeVisible();
        await expect(page.getByTestId("confirm-result")).toContainText("$80.00");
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
        await page.getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(
            page.getByText(/Excede el límite de crédito de «Chica»\. Crédito disponible: \$500\.00\./),
        ).toBeVisible();
        await expect(page.getByText("El monto es mayor que el crédito disponible.")).toBeVisible();
    });

    test("confirmar dos veces la misma ocurrencia da un conflicto y la lista se actualiza", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id, { processingDays: 0 });
        await open(page, user, `/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}`);
        await expect(page.getByLabel("Monto", { exact: true })).toBeVisible();
        const first = await api.confirmRecurring(payment.id, {
            occurrenceDate: today(),
            postedDate: today(),
        });
        expect(first.status).toBe(201);
        await page.getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(page.getByText("Esa ocurrencia ya no se puede confirmar. Actualizamos la lista.")).toBeVisible();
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
        await expect(page).toHaveURL("/pagos-recurrentes");
    });
});

test.describe("pagos recurrentes: detalle, edición y baja", () => {
    test("editar cambia el nombre y el monto sin tocar lo ya confirmado", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id, { processingDays: 0 });
        const confirmed = await api.confirmRecurring(payment.id, { occurrenceDate: today(), postedDate: today() });
        expect(confirmed.status).toBe(201);
        await open(page, user, `/pagos-recurrentes/${payment.id}/editar`);
        await expect(page.getByLabel("Nombre")).toHaveValue("Internet");
        await page.getByLabel("Nombre").fill("Internet fibra");
        await page.getByLabel("Monto", { exact: true }).fill("699");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Cambios guardados")).toBeVisible();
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
        await expect(page).toHaveURL(
            new RegExp(`/pagos-recurrentes/${payment.id}/confirmar\\?ocurrencia=\\d{4}-\\d{2}-\\d{2}&origen=detalle$`),
        );
    });
});

test.describe("pagos recurrentes: calendario y vencidos aviso", () => {
    test("un pago vencido avisa en la lista y el aviso lleva al calendario del mes con pendientes", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        const past = civilToday(-3);
        await api.createRecurring({
            name: "Gimnasio",
            amountInCents: 45_000,
            accountId: visa.id,
            payDay: dayOfMonth(past),
            startDate: past,
        });
        await open(page, user, "/pagos-recurrentes");
        const notice = page.locator("zx-overdue-notice");
        await expect(notice).toContainText("Tienes 1 pago vencido");
        await notice.getByRole("link", { name: "Ver vencidos" }).click();
        await expect(page).toHaveURL(/vista=calendario/);
        await expect(page).toHaveURL(/estado=pendientes/);
        await expect(tab(page, "Calendario")).toHaveAttribute("aria-selected", "true");
        await expect(page.locator("zx-occurrence-list [data-testid='occurrence-row']")).toHaveCount(1);
        await expect(page.getByText("Vencido", { exact: true })).toBeVisible();
    });

    test("el calendario navega de mes, vuelve con «Este mes» y no pasa de 12 meses", async ({ page, request }) => {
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
        await expect(page.getByTestId("month-limit")).toContainText("12 meses adelante");
    });

    test("cambiar de pestaña nunca deja dos contenidos a la vez", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        await seedInternet(api, visa.id);
        await open(page, user, "/pagos-recurrentes");
        await expect(cards(page)).toHaveCount(1);
        await tab(page, "Calendario").click();
        await expect(page.locator("#recurring-panel-pagos")).toBeHidden();
        await expect(page.locator("#recurring-panel-calendario")).toBeVisible();
        await tab(page, "Pagos").click();
        await expect(page.locator("#recurring-panel-calendario")).toBeHidden();
        await expect(cards(page)).toHaveCount(1);
    });
});

test.describe("pagos recurrentes: enlaces desde el tablero y los cortes", () => {
    test("el tablero ofrece «Confirmar» en la alerta (sin repetirlo en la fila) y lleva a la confirmación con origen inicio, y «Cancelar» vuelve al inicio", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id);
        await signIn(page, user);
        const row = page.locator("zx-dashboard-upcoming").getByRole("listitem").filter({ hasText: "Internet" }).first();
        await expect(row).toBeVisible();
        await expect(row.getByRole("link", { name: /^Confirmar/ })).toHaveCount(0);
        const alert = page.locator("zx-dashboard-alerts zx-alert").filter({ hasText: "Internet" }).first();
        await alert.getByRole("link", { name: /^Confirmar/ }).click();
        await expect(page).toHaveURL(
            new RegExp(`/pagos-recurrentes/${payment.id}/confirmar\\?ocurrencia=\\d{4}-\\d{2}-\\d{2}&origen=inicio$`),
        );
        await page.getByRole("link", { name: "Cancelar" }).click();
        await expect(page).toHaveURL("/");
    });

    test("la alerta del tablero para un pago próximo lleva a «Confirmar» con la ocurrencia", async ({
        page,
        request,
    }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id);
        await signIn(page, user);
        const alert = page.locator("zx-dashboard-alerts zx-alert").filter({ hasText: "Internet" }).first();
        await expect(alert).toBeVisible();
        await alert.getByRole("link", { name: /^Confirmar/ }).click();
        await expect(page).toHaveURL(
            new RegExp(`/pagos-recurrentes/${payment.id}/confirmar\\?ocurrencia=\\d{4}-\\d{2}-\\d{2}&origen=inicio$`),
        );
    });

    test("el ciclo de la tarjeta enlaza el pago recurrente proyectado con «Ver pago»", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        const payment = await seedInternet(api, visa.id, { processingDays: 0 });
        await open(page, user, `/cortes/${visa.id}`);
        await page
            .locator("zx-cycle-projected")
            .getByRole("link", { name: /^Ver pago/ })
            .first()
            .click();
        await expect(page).toHaveURL(`/pagos-recurrentes/${payment.id}`);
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
            const badge = card.locator("zx-badge").first();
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
                tab(page, "Calendario"),
            ]) {
                await expect.poll(async () => (await control.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.99);
            }

            await page.goto("/pagos-recurrentes/nuevo");
            await expect(page.getByLabel("Nombre")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await expect
                .poll(
                    async () =>
                        (await page.getByRole("button", { name: "Crear pago recurrente" }).boundingBox())?.height ?? 0,
                )
                .toBeGreaterThanOrEqual(43.99);

            await page.goto(`/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}`);
            await expect(page.getByLabel("Monto", { exact: true })).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const preview = page.getByTestId("preview-panel").locator("section");
            const previewSurface = await preview.evaluate((el) => getComputedStyle(el).backgroundColor);
            const previewColor = await page.getByTestId("preview-after").evaluate((el) => getComputedStyle(el).color);
            expect(contrast(previewColor, previewSurface)).toBeGreaterThanOrEqual(4.5);
            await page.getByRole("button", { name: "Confirmar pago", exact: true }).click();
            await expect(page.getByTestId("confirm-result")).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
        });
    }

    test("con movimiento reducido las filas no se trasladan y la lista sigue operable", async ({ page, request }) => {
        const { user, api, visa } = await setup(page, request);
        await seedInternet(api, visa.id);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await open(page, user, "/pagos-recurrentes");
        await expect(cards(page)).toHaveCount(1);
        const item = page.locator("zx-recurring-list-page ul > li").first();
        expect(await item.evaluate((el) => getComputedStyle(el).transform)).toBe("none");
        await tab(page, "Calendario").click();
        await expect(page.getByTestId("month-title")).toBeVisible();
    });

    test("el foco queda en un lugar útil: el primer campo inválido del alta", async ({ page, request }) => {
        const { user } = await setup(page, request);
        await open(page, user, "/pagos-recurrentes/nuevo");
        await page.getByRole("button", { name: "Crear pago recurrente" }).click();
        await expect(page.getByLabel("Nombre")).toBeFocused();
    });
});
