import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi, civilToday, dayOfMonth } from "./support/accounts";
import { newUser, registerViaApi } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

const modal = (page: Page) => page.getByRole("dialog");
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const isMobile = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;
const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
const today = () => civilToday();
const newAction = (page: Page) =>
    (page.viewportSize()?.width ?? 0) < 768
        ? page.getByTestId("header-context").getByTestId("header-action")
        : page.getByTestId("new-payment");

async function seed(page: Page, request: Request, count = 1) {
    const user = await registerViaApi(request, newUser());
    const api = await accountsApi(request, user);
    await mockUnreadCount(page, 0);
    const visa = await api.create({
        name: "Visa",
        type: "CREDIT",
        creditLimitInCents: 2_000_000,
        cutOffDay: dayOfMonth(civilToday(1)),
        paymentDueDays: 20,
    });
    const payments = [];
    for (let index = 0; index < count; index += 1) {
        payments.push(
            await api.createRecurring({
                name: index === 0 ? "Internet" : `Pago ${String(index)}`,
                amountInCents: 59_900,
                accountId: visa.id,
                payDay: dayOfMonth(today()),
                category: "UTILITIES",
                processingDays: 4,
            }),
        );
    }
    await signIn(page, user);
    return { api, visa, payment: payments[0] };
}

test.describe("pagos recurrentes como modal: orígenes", () => {
    test("desde Inicio: «Registrar > Pago recurrente» abre el modal sobre el tablero, que sigue montado, y «Cancelar» vuelve a «/»", async ({
        page,
        request,
    }) => {
        await seed(page, request);
        await page.goto("/");
        await page.evaluate(() => {
            (window as unknown as { marca: string }).marca = "viva";
        });
        await page.getByTestId("register-menu").filter({ visible: true }).click();
        await page.getByRole("link", { name: "Pago recurrente", exact: true }).click();
        await expect(page).toHaveURL("/(modal:pago-recurrente/nuevo)");
        await expect(page.getByRole("dialog", { name: "Nuevo pago recurrente" })).toBeVisible();
        await expect(page.locator("zx-dashboard-accounts")).toBeAttached();
        await modal(page).getByRole("button", { name: "Cancelar" }).click();
        await expect(modal(page)).toHaveCount(0);
        await expect(page).toHaveURL("/");
        expect(await page.evaluate(() => (window as unknown as { marca?: string }).marca)).toBe("viva");
    });

    test("desde la lista: «Editar» abre el modal con los datos y al guardar la tarjeta se actualiza sin salir de la página", async ({
        page,
        request,
    }) => {
        const { payment } = await seed(page, request);
        await page.goto("/pagos-recurrentes");
        await page
            .locator("zx-recurring-card")
            .first()
            .getByRole("link", { name: /^Editar/ })
            .click();
        await expect(page).toHaveURL(`/pagos-recurrentes(modal:pago-recurrente/${payment.id}/editar)`);
        await expect(modal(page).getByLabel("Nombre", { exact: true })).toHaveValue("Internet");
        await modal(page).getByLabel("Nombre", { exact: true }).fill("Internet fibra");
        await modal(page).getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Cambios guardados")).toBeVisible();
        await expect(page).toHaveURL("/pagos-recurrentes");
        await expect(page.locator("zx-recurring-card").first()).toContainText("Internet fibra");
    });

    test("desde el calendario y desde el detalle: «Confirmar» abre el modal y confirmar actualiza el origen", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name === "mobile", "Los enlaces del calendario móvil abren el detalle");
        const { payment } = await seed(page, request);
        await page.goto("/pagos-recurrentes?vista=calendario");
        await page
            .locator("[data-testid='occurrence-row']")
            .first()
            .getByRole("link", { name: /^Confirmar/ })
            .click();
        await expect(page).toHaveURL(
            /\/pagos-recurrentes\(modal:pago-recurrente\/[\w-]+\/confirmar;ocurrencia=[\d-]+\)\?vista=calendario$/,
        );
        await modal(page).getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(toast(page, /Pago de Internet confirmado/)).toBeVisible();
        await expect(modal(page)).toHaveCount(0);

        await page.goto(`/pagos-recurrentes/${payment.id}`);
        await page
            .getByRole("link", { name: /^Editar/ })
            .first()
            .click();
        await expect(page).toHaveURL(`/pagos-recurrentes/${payment.id}(modal:pago-recurrente/${payment.id}/editar)`);
        await page.keyboard.press("Escape");
        await expect(modal(page)).toHaveCount(0);
    });

    test("el enlace de la agenda de Inicio confirma sin salir del tablero y deja el aviso con el ciclo", async ({
        page,
        request,
    }) => {
        const { payment } = await seed(page, request);
        await page.goto("/");
        const row = page.locator("zx-dashboard-agenda").getByRole("listitem").filter({ hasText: "Internet" }).first();
        await row.getByRole("link", { name: /^Confirmar/ }).click();
        await expect(page).toHaveURL(
            new RegExp(`/\\(modal:pago-recurrente/${payment.id}/confirmar;ocurrencia=\\d{4}-\\d{2}-\\d{2}\\)$`),
        );
        await modal(page).getByRole("button", { name: "Confirmar pago", exact: true }).click();
        await expect(toast(page, /Pasa al ciclo siguiente: cuenta en el corte del/)).toBeVisible();
        await expect(page).toHaveURL("/");
    });

    test("los enlaces antiguos con ocurrencia se convierten en el modal sobre su origen", async ({ page, request }) => {
        const { payment } = await seed(page, request);
        await page.goto(`/pagos-recurrentes/${payment.id}/confirmar?ocurrencia=${today()}&origen=detalle`);
        await expect(page).toHaveURL(
            `/pagos-recurrentes/${payment.id}(modal:pago-recurrente/${payment.id}/confirmar;ocurrencia=${today()})`,
        );
        await expect(modal(page).getByRole("heading", { name: "Confirmar pago" })).toBeVisible();
    });

    test("recargar con el modal abierto lo conserva y «Atrás» lo cierra", async ({ page, request }) => {
        const { payment } = await seed(page, request);
        await page.goto("/pagos-recurrentes");
        await newAction(page).click();
        await expect(modal(page)).toBeVisible();
        await page.reload();
        await expect(modal(page).getByRole("heading", { name: "Nuevo pago recurrente" })).toBeVisible();
        await page.goBack();
        await expect(modal(page)).toHaveCount(0);
        expect(payment.id).toBeTruthy();
    });
});

test.describe("pagos recurrentes como modal: comportamiento", () => {
    test("Escape y el velo cierran sin preguntar si no hay cambios; con datos escritos preguntan y respetan «Seguir editando»", async ({
        page,
        request,
    }) => {
        await seed(page, request);
        await page.goto("/pagos-recurrentes(modal:pago-recurrente/nuevo)");
        await expect(modal(page)).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(modal(page)).toHaveCount(0);
        await expect(page).toHaveURL("/pagos-recurrentes");

        await page.goto("/pagos-recurrentes(modal:pago-recurrente/nuevo)");
        await page.mouse.click(4, 4);
        await expect(modal(page)).toHaveCount(0);

        await page.goto("/pagos-recurrentes(modal:pago-recurrente/nuevo)");
        await modal(page).getByLabel("Nombre", { exact: true }).fill("Renta");
        await page.keyboard.press("Escape");
        const confirm = page.getByRole("alertdialog", { name: "¿Descartar los cambios?" });
        await expect(confirm).toBeVisible();
        await confirm.getByRole("button", { name: "Seguir editando" }).click();
        await expect(modal(page).getByLabel("Nombre", { exact: true })).toHaveValue("Renta");
        await modal(page).getByRole("button", { name: "Cancelar" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Descartar" }).click();
        await expect(page).toHaveURL("/pagos-recurrentes");
    });

    test("el foco queda atrapado en el modal", async ({ page, request }) => {
        await seed(page, request);
        await page.goto("/pagos-recurrentes(modal:pago-recurrente/nuevo)");
        await expect(modal(page)).toBeVisible();
        for (let index = 0; index < 40; index += 1) {
            await page.keyboard.press("Tab");
            const inside = await page.evaluate(() => document.activeElement?.closest("[role='dialog']") !== null);
            expect(inside).toBe(true);
        }
    });

    test("abrir y cerrar el modal no mueve el fondo", async ({ page, request }) => {
        await seed(page, request, 25);
        await page.goto("/pagos-recurrentes");
        await expect(page.locator("zx-recurring-card").first()).toBeVisible();
        await page.evaluate(() => {
            window.scrollTo(0, Math.floor((document.documentElement.scrollHeight - window.innerHeight) / 2));
        });
        await page.waitForTimeout(200);
        const before = await scrollY(page);
        expect(before).toBeGreaterThan(100);
        await page
            .locator("zx-recurring-card")
            .first()
            .getByRole("link", { name: /^Editar/ })
            .evaluate((el) => {
                (el as HTMLElement).click();
            });
        await expect(modal(page)).toBeVisible();
        await page.waitForTimeout(400);
        const during = await page.evaluate(
            () => window.scrollY || -parseFloat(document.documentElement.style.top || "0"),
        );
        expect(Math.abs(during - before)).toBeLessThanOrEqual(1);
        await page.keyboard.press("Escape");
        await expect(modal(page)).toHaveCount(0);
        await page.waitForTimeout(400);
        expect(Math.abs((await scrollY(page)) - before)).toBeLessThanOrEqual(1);
    });

    test("un lector no abre el modal de alta", async ({ page, request }) => {
        await seed(page, request);
        await page.route("**/api/v1/auth/me", async (route) => {
            const response = await route.fetch();
            const body = (await response.json()) as Record<string, unknown>;
            await route.fulfill({ response, json: { ...body, role: "READER" } });
        });
        await page.goto("/pagos-recurrentes(modal:pago-recurrente/nuevo)");
        await expect(page).toHaveURL("/cuentas");
    });
});

test.describe("pagos recurrentes como modal: hoja en móvil", () => {
    for (const width of [360, 412, 768]) {
        test(`a ${String(width)} px el formulario y la confirmación caben, no desbordan y la hoja no pasa del 92 %`, async ({
            page,
            request,
        }) => {
            await page.setViewportSize({ width, height: 800 });
            const { payment } = await seed(page, request);
            const limit = 800 * 0.92 + 1;
            for (const url of [
                "/pagos-recurrentes(modal:pago-recurrente/nuevo)",
                `/pagos-recurrentes(modal:pago-recurrente/${payment.id}/confirmar;ocurrencia=${today()})`,
            ]) {
                await page.goto(url);
                await expect(modal(page)).toBeVisible();
                await page.waitForTimeout(600);
                const box = await modal(page).boundingBox();
                expect(box).not.toBeNull();
                if (width < 640) {
                    expect(box?.height ?? 0).toBeLessThanOrEqual(limit);
                    expect(Math.abs((box?.y ?? 0) + (box?.height ?? 0) - 800)).toBeLessThanOrEqual(1);
                } else {
                    expect(box?.width ?? 0).toBeLessThanOrEqual(width);
                }
                expect(
                    await page.evaluate(
                        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
                    ),
                ).toBeLessThanOrEqual(0);
                await expect(modal(page).getByRole("button", { name: "Cancelar" })).toBeVisible();
            }
        });
    }

    test("en escritorio el modal es una tarjeta centrada con el subtítulo del diseño", async ({ page, request }) => {
        test.skip(isMobile(page), "El modal centrado solo existe desde 640 px");
        await seed(page, request);
        await page.goto("/pagos-recurrentes(modal:pago-recurrente/nuevo)");
        await expect(modal(page)).toContainText("Define cada cuánto se paga y a qué cuenta se carga.");
        await expect(modal(page).getByPlaceholder("Ej. Internet o Renta")).toBeVisible();
    });
});
