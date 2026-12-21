import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectNavCurrent, goToAccounts, mockUnreadCount, signIn } from "./support/access";
import { accountsApi } from "./support/accounts";
import { newUser, registerViaApi } from "./support/users";
import { expectTouchTarget } from "./support/geometry";

type Request = Parameters<typeof registerViaApi>[0];

async function start(page: Page, request: Request) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    return { user, api };
}

async function open(page: Page, user: Awaited<ReturnType<typeof start>>["user"], url = "/cuentas") {
    await signIn(page, user);
    if (url !== "/") {
        await page.goto(url);
    }
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const toast = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });

function channel(color: string): [number, number, number] {
    const match = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(color);
    if (!match) {
        throw new Error(`Color no reconocido: ${color}`);
    }
    return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function luminance(color: string): number {
    const [r, g, b] = channel(color).map((value) => {
        const unit = value / 255;
        return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
    return (light + 0.05) / (dark + 0.05);
}

test.describe("cuentas", () => {
    test("el destino «Cuentas» aparece, abre la lista con su título y queda activo", async ({ page, request }) => {
        const { user } = await start(page, request);
        await signIn(page, user);
        await goToAccounts(page);
        await expect(page).toHaveTitle("Cuentas · Zephyrus");
        await expect(page.getByRole("heading", { name: "Mis cuentas privadas", level: 1 })).toBeVisible();
        await expect(
            page.getByText("Tus cuentas personales nunca aparecen en las vistas compartidas del grupo."),
        ).toBeVisible();
        await expectNavCurrent(page, "Cuentas");
    });

    test("sin cuentas muestra el estado vacío con «Nueva cuenta»", async ({ page, request }) => {
        const { user } = await start(page, request);
        await open(page, user);
        await expect(page.getByText("Todavía no tienes cuentas")).toBeVisible();
        await page.getByRole("main").getByRole("link", { name: "Nueva cuenta" }).last().click();
        await expect(page).toHaveURL("/cuentas(modal:cuenta/nueva)");
        await expect(page.getByRole("dialog", { name: "Agregar nueva cuenta" })).toBeVisible();
        await expect(page).toHaveTitle("Cuentas · Zephyrus");
    });

    test("alta de débito, efectivo y crédito: aparecen en la lista por tipo y con sus importes", async ({
        page,
        request,
    }) => {
        const { user } = await start(page, request);
        await open(page, user, "/cuentas(modal:cuenta/nueva)");
        const bodies: unknown[] = [];
        page.on("request", (req) => {
            if (req.method() === "POST" && req.url().endsWith("/api/v1/accounts")) {
                bodies.push(req.postDataJSON());
            }
        });

        await page.getByLabel("Nombre de la cuenta").fill("Nómina");
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(toast(page, "Cuenta creada.")).toBeVisible();
        await expect(page).toHaveURL("/cuentas");

        await page.goto("/cuentas(modal:cuenta/nueva)");
        await page.getByRole("radio", { name: "Efectivo" }).click();
        await page.getByLabel("Nombre de la cuenta").fill("Cartera");
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(page).toHaveURL("/cuentas");

        await page.goto("/cuentas(modal:cuenta/nueva)");
        await page.getByRole("radio", { name: "Crédito" }).click();
        await page.getByLabel("Nombre de la cuenta").fill("Tarjeta Oro");
        await page.getByLabel("Límite de crédito").fill("40,000");
        await page.getByLabel("Día de corte").fill("18");
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(page).toHaveURL("/cuentas");

        expect(bodies).toEqual([
            { name: "Nómina", type: "DEBIT" },
            { name: "Cartera", type: "CASH" },
            {
                name: "Tarjeta Oro",
                type: "CREDIT",
                creditLimitInCents: 4_000_000,
                cutOffDay: 18,
                cutOffDayPurchaseCycle: "NEXT",
            },
        ]);
        const cards = page.getByRole("article");
        await expect(cards.getByRole("heading", { level: 3 })).toHaveText(["Tarjeta Oro", "Nómina", "Cartera"]);
        await expect(cards.filter({ hasText: "Nómina" })).toContainText("$0.00");
        await expect(cards.filter({ hasText: "Nómina" })).toContainText("Saldo disponible");
        const credit = cards.filter({ hasText: "Tarjeta Oro" });
        await expect(credit).toContainText("Deuda cargada");
        await expect(credit).toContainText("Uso del límite (0 %)");
        await expect(credit).toContainText("$40,000.00");
        await expect(credit).toContainText("Corte día 18 · Disponible $40,000.00");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("la validación del cliente no llama a la API y enfoca el primer campo inválido", async ({ page, request }) => {
        const { user } = await start(page, request);
        await open(page, user, "/cuentas(modal:cuenta/nueva)");
        let posts = 0;
        page.on("request", (req) => {
            if (req.method() === "POST" && req.url().endsWith("/api/v1/accounts")) {
                posts += 1;
            }
        });
        await page.getByLabel("Nombre de la cuenta").fill("   ");
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(page.getByText("Escribe el nombre de la cuenta.")).toBeVisible();
        await expect(page.getByLabel("Nombre de la cuenta")).toBeFocused();

        await page.getByLabel("Nombre de la cuenta").fill("Oro");
        await page.getByRole("radio", { name: "Crédito" }).click();
        await page.getByLabel("Límite de crédito").fill("0");
        await page.getByLabel("Día de corte").fill("32");
        await page.getByRole("button", { name: "Crear cuenta" }).click();
        await expect(page.getByText("Escribe un límite de crédito mayor que cero.")).toBeVisible();
        await expect(page.getByText("El día de corte debe ser un número entero del 1 al 31.")).toBeVisible();
        await expect(page.getByLabel("Límite de crédito")).toBeFocused();
        await expect(page.getByRole("radio", { name: "Entra al ciclo que cierra" })).toBeDisabled();
        expect(posts).toBe(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("editar nombre y límite desde la lista y verlos en la lista y en el detalle", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const card = await api.create({
            name: "Tarjeta Oro",
            type: "CREDIT",
            creditLimitInCents: 4_000_000,
            cutOffDay: 18,
            paymentDueDays: 20,
        });
        await open(page, user);
        await page.getByRole("link", { name: "Editar Tarjeta Oro" }).click();
        await expect(page).toHaveURL(`/cuentas(modal:cuenta/${card.id}/editar)`);
        await expect(page.getByRole("dialog", { name: "Editar cuenta" })).toBeVisible();
        await expect(page).toHaveTitle("Cuentas · Zephyrus");
        await expect(page.getByLabel("Nombre de la cuenta")).toHaveValue("Tarjeta Oro");
        await expect(page.getByLabel("Límite de crédito")).toHaveValue("40000.00");
        await expect(page.getByText("El tipo no se puede cambiar")).toBeVisible();
        await expect(page.getByRole("radio", { name: "Débito" })).toBeDisabled();
        await expect(page.getByRole("button", { name: "Guardar cambios" })).toHaveAttribute("aria-disabled", "true");

        const bodies: unknown[] = [];
        page.on("request", (req) => {
            if (req.method() === "PUT") {
                bodies.push(req.postDataJSON());
            }
        });
        await page.getByLabel("Nombre de la cuenta").fill("Oro Plus");
        await page.getByLabel("Límite de crédito").fill("50,000");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Cuenta actualizada.")).toBeVisible();
        await expect(page).toHaveURL("/cuentas");
        expect(bodies).toEqual([{ name: "Oro Plus", creditLimitInCents: 5_000_000 }]);
        const updated = page.getByRole("article").filter({ hasText: "Oro Plus" });
        await expect(updated).toContainText("$50,000.00");

        await updated.getByRole("link", { name: /Ver detalle/ }).click();
        await expect(page).toHaveURL(`/cuentas/${card.id}`);
        await expect(page.getByRole("heading", { name: "Oro Plus", level: 1 })).toBeVisible();
        await expect(page.getByText("Límite total de $50,000.00").filter({ visible: true })).toHaveCount(1);
    });

    test("salir de la edición con cambios pide confirmación", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const card = await api.create({ name: "Nómina", type: "DEBIT" });
        await open(page, user, `/cuentas/${card.id}(modal:cuenta/${card.id}/editar)`);
        await page.getByLabel("Nombre de la cuenta").fill("Otro nombre");
        await page.getByRole("button", { name: "Cancelar" }).click();
        const dialog = page.getByRole("alertdialog", { name: "¿Descartar los cambios?" });
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: "Seguir editando" }).click();
        await expect(page).toHaveURL(`/cuentas/${card.id}(modal:cuenta/${card.id}/editar)`);
        await page.getByRole("button", { name: "Cancelar" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Descartar" }).click();
        await expect(page).toHaveURL(`/cuentas/${card.id}`);
    });

    test("el límite por debajo de la deuda se rechaza en el campo con el texto del 409", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const card = await api.create({ name: "Oro", type: "CREDIT", creditLimitInCents: 1_000_000, cutOffDay: 18 });
        await api.move(card.id, "EXPENSE", 500_000);
        await open(page, user, `/cuentas/${card.id}(modal:cuenta/${card.id}/editar)`);
        await page.getByLabel("Límite de crédito").fill("100");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(
            page.getByText("El límite no puede ser menor que la deuda usada más las compras a meses reservadas."),
        ).toBeVisible();
        await expect(page.getByLabel("Límite de crédito")).toHaveValue("100");
        await expect(page.getByLabel("Límite de crédito")).toHaveAttribute("aria-invalid", "true");
    });

    test("detalle de crédito: cifras, corte y pestañas", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const card = await api.create({
            name: "Tarjeta Oro",
            type: "CREDIT",
            creditLimitInCents: 10_000_000,
            cutOffDay: 18,
            paymentDueDays: 20,
        });
        await api.move(card.id, "EXPENSE", 2_500_000);
        await open(page, user, `/cuentas/${card.id}`);
        await expect(page).toHaveTitle("Detalle de cuenta · Zephyrus");
        await expect(page.getByRole("heading", { name: "Tarjeta Oro", level: 1 })).toBeVisible();
        await expect(page.getByTestId("debt-card")).toContainText("Deuda cargada");
        await expect(page.getByTestId("charged-debt")).toHaveText("$25,000.00");
        await expect(page.getByTestId("available-card")).toContainText("Crédito disponible");
        await expect(page.getByTestId("available-card")).toContainText("$75,000.00");
        await expect(page.getByTestId("available-card")).toContainText("$100,000.00");
        if ((page.viewportSize()?.width ?? 0) >= 768) {
            await expect(page.getByText("Próximo corte:")).toBeVisible();
            await expect(page.getByTestId("payment-limit")).toBeVisible();
        } else {
            await expect(page.getByTestId("payment-limit")).toBeHidden();
        }
        await expect(page.getByRole("tab", { name: "Compras a plazos (0)" })).toBeVisible();
        await expect(page.getByRole("link", { name: "Volver a cuentas" })).toHaveAttribute("href", "/cuentas");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("detalle de débito: solo «Saldo disponible»", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const card = await api.create({ name: "Nómina", type: "DEBIT" });
        await api.move(card.id, "INCOME", 1_845_000);
        await open(page, user, `/cuentas/${card.id}`);
        const balance = page.getByTestId("balance-card");
        await expect(balance).toContainText("Saldo disponible");
        await expect(balance).toContainText("$18,450.00");
        await expect(page.getByTestId("owed-card")).toHaveCount(0);
        await expect(page.getByText("Próximas parcialidades")).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Nómina", level: 1 })).toHaveCount(1);
    });

    test("baja correcta desde la lista: confirma, avisa y retira la tarjeta", async ({ page, request }, info) => {
        test.skip(
            info.project.name === "mobile",
            "En móvil las filas de débito y efectivo solo traen «Detalle» (cuentas_m_vil); la baja se hace desde el detalle",
        );
        const { user, api } = await start(page, request);
        await api.create({ name: "Vieja", type: "DEBIT" });
        await api.create({ name: "Nueva", type: "CASH" });
        await open(page, user);
        await page.getByRole("button", { name: "Eliminar Vieja" }).click();
        const dialog = page.getByRole("alertdialog", { name: '¿Eliminar "Vieja"?' });
        await expect(dialog).toContainText(
            "Solo se pueden eliminar cuentas sin movimientos, sin compras a meses ni pagos recurrentes y con saldo en cero. Esta acción no se puede deshacer.",
        );
        await dialog.getByRole("button", { name: "Cancelar" }).click();
        await expect(page.getByRole("heading", { name: "Vieja", level: 3 })).toBeVisible();
        await expect(page.getByRole("button", { name: "Eliminar Vieja" })).toBeFocused();

        await page.getByRole("button", { name: "Eliminar Vieja" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar cuenta" }).click();
        await expect(toast(page, "Cuenta eliminada.")).toBeVisible();
        await expect(page.getByRole("heading", { name: "Vieja", level: 3 })).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Nueva", level: 3 })).toBeVisible();
    });

    test("baja rechazada por saldo: aviso literal y la tarjeta sigue", async ({ page, request }, info) => {
        test.skip(
            info.project.name === "mobile",
            "En móvil las filas de débito y efectivo solo traen «Detalle» (cuentas_m_vil); la baja se hace desde el detalle",
        );
        const { user, api } = await start(page, request);
        const card = await api.create({ name: "Con saldo", type: "DEBIT" });
        await api.move(card.id, "INCOME", 10_000);
        await open(page, user);
        await page.getByRole("button", { name: "Eliminar Con saldo" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar cuenta" }).click();
        await expect(
            page.getByRole("alert").filter({
                hasText:
                    "No se puede eliminar «Con saldo»: tiene movimientos, compras a meses, pagos recurrentes o saldo distinto de cero.",
            }),
        ).toBeVisible();
        await expect(page.getByRole("heading", { name: "Con saldo", level: 3 })).toBeVisible();
    });

    test("baja desde el detalle vuelve a la lista con el aviso", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        const card = await api.create({ name: "Temporal", type: "CASH" });
        await open(page, user, `/cuentas/${card.id}`);
        await page.getByRole("button", { name: "Eliminar" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Eliminar cuenta" }).click();
        await expect(page).toHaveURL("/cuentas");
        await expect(toast(page, "Cuenta eliminada.")).toBeVisible();
        await expect(page.getByText("Todavía no tienes cuentas")).toBeVisible();
    });

    test("un id que no existe muestra el error sin «Reintentar»", async ({ page, request }) => {
        const { user } = await start(page, request);
        await open(page, user, `/cuentas/${randomUUID()}`);
        await expect(page.getByText("No encontramos lo que buscas.", { exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: "Reintentar" })).toHaveCount(0);
        await expect(page.getByRole("link", { name: "Volver a cuentas" }).last()).toHaveAttribute("href", "/cuentas");
        await page.goto(`/cuentas/${randomUUID()}/editar`);
        await expect(
            page.getByRole("dialog").getByText("No encontramos lo que buscas.", { exact: true }),
        ).toBeVisible();
        await expect(page.getByLabel("Nombre de la cuenta")).toHaveCount(0);
    });

    test("un 500 simulado en la lista se recupera con «Reintentar»", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        await api.create({ name: "Nómina", type: "DEBIT" });
        await signIn(page, user);
        let failures = 1;
        await page.route("**/api/v1/accounts", async (route) => {
            if (route.request().method() === "GET" && failures > 0) {
                failures -= 1;
                await route.fulfill({
                    status: 500,
                    json: { error: { code: "internal_server_error", message: "x" } },
                });
                return;
            }
            await route.fallback();
        });
        await page.goto("/cuentas");
        await expect(page.getByText("Algo salió mal de nuestro lado. Inténtalo más tarde.")).toBeVisible();
        await page.getByRole("button", { name: "Reintentar" }).click();
        await expect(page.getByRole("heading", { name: "Nómina", level: 3 })).toBeVisible();
    });

    test("un lector no ve acciones de escritura y /cuentas/nueva lo devuelve a la lista", async ({ page, request }) => {
        const { user, api } = await start(page, request);
        await api.create({ name: "Nómina", type: "DEBIT" });
        await signIn(page, user);
        await page.route("**/api/v1/auth/me", async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as Record<string, unknown>;
            await route.fulfill({ response, json: { ...body, role: "READER" } });
        });
        await page.goto("/cuentas");
        await expect(page.getByRole("heading", { name: "Nómina", level: 3 })).toBeVisible();
        await expect(page.getByRole("link", { name: "Nueva cuenta" })).toHaveCount(0);
        await expect(page.getByRole("link", { name: "Editar Nómina" })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Eliminar Nómina" })).toHaveCount(0);
        await page.goto("/cuentas/nueva");
        await expect(page).toHaveURL("/cuentas");
    });

    for (const dark of [false, true]) {
        test(`sin desbordamiento y con contraste legible en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            const { user, api } = await start(page, request);
            await api.create({ name: "Nómina con un nombre bastante largo para probar el ajuste", type: "DEBIT" });
            const card = await api.create({
                name: "Tarjeta Oro",
                type: "CREDIT",
                creditLimitInCents: 4_000_000,
                cutOffDay: 18,
            });
            await api.move(card.id, "EXPENSE", 1_230_000);
            await page.addInitScript(
                (theme) => {
                    localStorage.setItem("zx.theme", theme);
                },
                dark ? "dark" : "light",
            );
            await open(page, user);
            await expect(page.getByRole("heading", { name: "Tarjeta Oro", level: 3 })).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);

            const bar = page.getByRole("progressbar", { name: "Uso del límite" });
            await expect(bar).toHaveAttribute("aria-valuenow", "31");
            const colors = await bar.evaluate((element) => ({
                track: getComputedStyle(element).backgroundColor,
                fill: getComputedStyle(element.children[0]).backgroundColor,
            }));
            expect(contrast(colors.fill, colors.track)).toBeGreaterThanOrEqual(3);

            const pill = await page
                .getByTestId("type-section-CREDIT")
                .locator("span.rounded-full")
                .first()
                .evaluate((element) => ({
                    color: getComputedStyle(element).color,
                    background: getComputedStyle(element).backgroundColor,
                }));
            expect(contrast(pill.color, pill.background)).toBeGreaterThanOrEqual(4.5);

            await page.goto("/cuentas(modal:cuenta/nueva)");
            await page.getByRole("radio", { name: "Crédito" }).click();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const field = page.getByLabel("Límite de crédito");
            expect(await field.evaluate((element) => getComputedStyle(element).paddingLeft)).toBe("32px");
            await page.goto(`/cuentas/${card.id}`);
            await expect(page.getByRole("heading", { name: "Tarjeta Oro", level: 1 })).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
        });
    }

    test("objetivos táctiles de la lista (iconos de 44 px en móvil y 36 px desde 768, como el mockup) y del formulario", async ({
        page,
        request,
    }, info) => {
        const { user, api } = await start(page, request);
        await api.create({ name: "Nómina", type: "DEBIT" });
        await open(page, user);
        for (const name of ["Editar Nómina", "Eliminar Nómina"]) {
            if (info.project.name === "mobile") {
                await expect(page.getByLabel(name)).toHaveCount(0);
            } else {
                await expectTouchTarget(page.getByLabel(name), { axis: "height", minimum: 36 });
            }
        }
        await page.goto("/cuentas(modal:cuenta/nueva)");
        for (const radio of ["Débito", "Crédito", "Efectivo"]) {
            await expectTouchTarget(page.getByRole("radio", { name: radio }), { axis: "height" });
        }
        await expectTouchTarget(page.getByLabel("Nombre de la cuenta"), { axis: "height" });
    });
});
