import { expect, test, type Page } from "@playwright/test";
import { expectNavCurrent, signIn } from "./support/access";
import { anonymous, register, seedBalancesScenario, type Scenario } from "./support/balances";
import { contrast } from "./support/contrast";
import { controlMin, expectTouchTarget, MOCKUP_CHIP_MIN, TOUCH_TARGET_MIN } from "./support/geometry";
import { shoppingApi, type ShoppingApiSession } from "./support/shopping-lists";
import type { TestUser } from "./support/users";

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const cards = (page: Page) => page.getByTestId("list-card");
const rows = (page: Page) => page.getByTestId("item-row");
const rowOf = (page: Page, name: string) => rows(page).filter({ hasText: name });

async function open(page: Page, user: TestUser, url: string) {
    await signIn(page, user);
    await page.goto(url);
}

async function scenario(page: Page, request: Parameters<typeof shoppingApi>[0]) {
    const s = await seedBalancesScenario(request, page, { withExpenses: false });
    return { ...s, ana$: await shoppingApi(request, s.ana), luis$: await shoppingApi(request, s.luis) };
}

type Seeded = Scenario & { ana$: ShoppingApiSession; luis$: ShoppingApiSession };

async function seedList(s: Seeded, name: string, items: number, bought: number) {
    const list = await s.ana$.createList(s.group.id, name);
    const created = [];
    for (let index = 1; index <= items; index++) {
        created.push(await s.ana$.addItem(list.id, { name: `Producto ${String(index)}` }));
    }
    for (const item of created.slice(0, bought)) {
        const response = await s.luis$.purchase(list.id, item.id, 1000);
        expect(response.status).toBe(200);
    }
    return list;
}

test.describe("índice de listas", () => {
    test("tres listas con su avance, estado y gastado; el menú queda activo", async ({ page, request }) => {
        const s = (await scenario(page, request)) as Seeded;
        await seedList(s, "Vacía", 0, 0);
        const middle = await seedList(s, "En curso", 5, 2);
        await seedList(s, "Terminada", 5, 5);
        await open(page, s.mariana, "/listas");
        await expect(page.getByRole("heading", { name: "Listas compartidas", level: 1 })).toBeVisible();
        await expect(page).toHaveTitle("Listas compartidas · Zephyrus");
        await expect(cards(page)).toHaveCount(3);
        const byName = (name: string) => cards(page).filter({ hasText: name });
        await expect(byName("Vacía").getByTestId("progress")).toHaveText("Sin productos aún");
        await expect(byName("En curso").getByTestId("progress")).toHaveText("2 de 5 comprados");
        await expect(byName("Terminada").getByTestId("progress")).toHaveText("5 de 5 comprados");
        await expect(byName("En curso").getByTestId("spent")).toHaveText("Gastado $20.00");
        await expect(byName("Vacía").getByTestId("spent")).toHaveText("Gastado $0.00");
        await expect(byName("En curso").getByTestId("status")).toContainText("Abierta");
        await expect(byName("En curso")).toHaveAttribute("href", `/listas/${middle.id}`);
        await expect(byName("En curso").getByTestId("created")).toContainText(`Creada por ${anonymous(s.ana.id)}`);
        await expectNavCurrent(page, "Listas compartidas");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("un hogar sin listas ofrece «Crear la primera» al miembro", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.luis, "/listas");
        await expect(page.getByText("Este hogar aún no tiene listas.")).toBeVisible();
        await expect(page.getByRole("button", { name: "Crear la primera" })).toBeVisible();
    });

    test("el lector no ve «Crear la primera» ni «Nueva lista» y lee la nota de solo lectura", async ({
        page,
        request,
    }) => {
        const s = await scenario(page, request);
        await open(page, s.rea, "/listas");
        await expect(page.getByText("Este hogar aún no tiene listas.")).toBeVisible();
        await expect(page.getByRole("button", { name: "Crear la primera" })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Nueva lista" })).toHaveCount(0);
        await expect(page.getByTestId("role-note")).toContainText("Solo lectura");
    });

    test("el filtro por estado va a la URL", async ({ page, request }) => {
        const s = (await scenario(page, request)) as Seeded;
        await seedList(s, "Abierta", 1, 0);
        await open(page, s.ana, "/listas");
        await page.getByRole("button", { name: "Compradas", exact: true }).click();
        await expect(page).toHaveURL(/estado=PURCHASED/);
        await expect(page.getByText("Ninguna lista coincide con este filtro.")).toBeVisible();
        await page.getByRole("button", { name: "Ver todas" }).click();
        await expect(cards(page)).toHaveCount(1);
    });
});

test.describe("volver al grupo", () => {
    test("en escritorio el vínculo de las listas lleva al panel del hogar activo", async ({ page, request }) => {
        test.skip(test.info().project.name === "mobile", "En móvil el regreso es la flecha de la cabecera");
        const s = await scenario(page, request);
        await open(page, s.ana, "/listas");
        const back = page.getByTestId("back-to-group");
        await expect(back).toHaveAttribute("href", `/grupo/${s.group.id}`);
        await expect(back).toHaveText(/Volver al grupo/);
        await back.click();
        await expect(page).toHaveURL(`/grupo/${s.group.id}`);
    });

    test("en móvil la flecha de la cabecera dice «Volver a hogar» y regresa al panel", async ({ page, request }) => {
        test.skip(test.info().project.name !== "mobile", "La flecha de la cabecera solo existe en móvil");
        const s = await scenario(page, request);
        await open(page, s.ana, "/listas");
        await expect(page.getByTestId("back-to-group")).toBeHidden();
        const arrow = page.getByRole("link", { name: "Volver a hogar" });
        await expect(arrow).toHaveAttribute("href", `/grupo/${s.group.id}`);
        await arrow.click();
        await expect(page).toHaveURL(`/grupo/${s.group.id}`);
    });

    test("el detalle regresa a las listas: vínculo en escritorio y flecha en móvil", async ({ page, request }) => {
        const s = (await scenario(page, request)) as Seeded;
        const list = await seedList(s, "Regreso", 1, 0);
        await open(page, s.ana, `/listas/${list.id}`);
        const mobile = test.info().project.name === "mobile";
        const back = mobile
            ? page.getByRole("link", { name: "Volver a las listas" }).first()
            : page.getByTestId("back");
        await expect(back).toHaveAttribute("href", "/listas");
        await back.click();
        await expect(page).toHaveURL("/listas");
    });
});

test.describe("alta de lista y de productos", () => {
    test("el miembro crea «Súper», agrega productos y compra uno con su precio", async ({ page, request }) => {
        const s = await scenario(page, request);
        await open(page, s.luis, "/listas");
        await page.getByRole("button", { name: "Crear la primera" }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toContainText("Una lista no se puede renombrar ni eliminar después.");
        await dialog.getByLabel("Nombre").fill("Súper");
        await dialog.getByRole("button", { name: "Crear", exact: true }).click();
        await expect(page).toHaveURL(/\/listas\/[0-9a-f-]{36}$/);
        await expect(page.getByRole("heading", { name: "Súper", level: 1 })).toBeVisible();
        await expect(page.getByText("Lista creada.")).toBeVisible();
        await expect(page.getByLabel("Producto", { exact: true })).toBeFocused();
        await expect(page.getByText("Esta lista está vacía.")).toBeVisible();

        const form = page.getByTestId("item-form");
        await form.getByLabel("Producto", { exact: true }).fill("Leche");
        await form.getByRole("button", { name: "Aumentar cantidad" }).click();
        await form.getByLabel("Precio estimado").fill("30.00");
        await form.getByRole("button", { name: "Agregar" }).click();
        await expect(rowOf(page, "Leche")).toBeVisible();
        await expect(rowOf(page, "Leche").getByTestId("item-quantity")).toHaveText("× 2");
        await expect(rowOf(page, "Leche").getByTestId("item-estimate")).toHaveText("Estimado $30.00");
        await expect(page.getByTestId("item-added-note")).toHaveText("Producto agregado.");
        await form.getByLabel("Producto", { exact: true }).fill("Pan");
        await form.getByRole("button", { name: "Agregar" }).click();
        await expect(rowOf(page, "Pan")).toBeVisible();
        await expect(rowOf(page, "Pan").getByTestId("item-quantity")).toHaveCount(0);
        await expect(rowOf(page, "Pan").getByTestId("item-estimate")).toHaveCount(0);
        await expect(page.getByTestId("progress")).toHaveText("0 de 2 comprados");

        let buyBody: unknown = null;
        await page.route("**/api/v1/listas-compras/*/items/*/comprar", (route) => {
            buyBody = route.request().postDataJSON();
            return route.continue();
        });
        await rowOf(page, "Pan").getByTestId("item-buy").click();
        const buy = page.getByRole("dialog");
        await expect(buy).toContainText("La compra es definitiva: no se puede deshacer ni editar.");
        await expect(buy).toContainText("Esto solo anota lo que se gastó");
        await buy.getByLabel("Total pagado").fill("45.50");
        await buy.getByRole("button", { name: "Registrar compra" }).click();
        await expect(rowOf(page, "Pan").getByTestId("item-definitive")).toHaveText("Compra definitiva");
        expect(buyBody).toEqual({ priceInCents: 4550 });
        await expect(page.getByTestId("spent")).toHaveText("Gastado $45.50");
        await expect(page.getByTestId("progress")).toHaveText("1 de 2 comprados");
        await expect(page.getByTestId("purchase-announce")).toHaveText("Compra registrada: Pan, $45.50.");
        const check = rowOf(page, "Pan").locator("input[type='checkbox']");
        await expect(check).toBeChecked();
        await expect(check).toBeDisabled();
        await expect(rowOf(page, "Pan").getByTestId("item-name")).toHaveCSS("text-decoration-line", "line-through");
        await expect(rowOf(page, "Pan").getByTestId("item-buy")).toHaveCount(0);
    });

    test("comprar algo ya comprado desde otra sesión muestra el 409 y recarga la fila", async ({ page, request }) => {
        const s = (await scenario(page, request)) as Seeded;
        const list = await s.ana$.createList(s.group.id, "Doble");
        const item = await s.ana$.addItem(list.id, { name: "Arroz" });
        await open(page, s.luis, `/listas/${list.id}`);
        await expect(rowOf(page, "Arroz")).toBeVisible();
        expect((await s.ana$.purchase(list.id, item.id, 2500)).status).toBe(200);
        await rowOf(page, "Arroz").getByTestId("item-buy").click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("Total pagado").fill("20");
        await dialog.getByRole("button", { name: "Registrar compra" }).click();
        await expect(page.getByTestId("notice")).toContainText(
            "Ese producto ya estaba comprado o la lista ya no está abierta.",
        );
        await expect(rowOf(page, "Arroz").getByTestId("item-definitive")).toBeVisible();
        await expect(page.getByTestId("spent")).toHaveText("Gastado $25.00");
    });

    test("otra persona agrega un producto: no aparece solo y «Actualizar» lo trae", async ({ page, request }) => {
        const s = (await scenario(page, request)) as Seeded;
        const list = await s.ana$.createList(s.group.id, "Fresca");
        await s.ana$.addItem(list.id, { name: "Uno" });
        await open(page, s.luis, `/listas/${list.id}`);
        await expect(rows(page)).toHaveCount(1);
        await s.ana$.addItem(list.id, { name: "Dos" });
        await page.waitForTimeout(500);
        await expect(rows(page)).toHaveCount(1);
        await page.getByTestId("refresh").click();
        await expect(rows(page)).toHaveCount(2);
        await expect(page.getByTestId("updated-at")).toContainText("Actualizado a las");
    });

    test("más de 50 productos paginan y el filtro «Pendientes» va a la URL", async ({ page, request }) => {
        test.setTimeout(120_000);
        const s = (await scenario(page, request)) as Seeded;
        const list = await seedList(s, "Larga", 52, 1);
        await open(page, s.ana, `/listas/${list.id}`);
        await expect(rows(page)).toHaveCount(50);
        await page.getByTestId("pager-next").click();
        await expect(page).toHaveURL(/pagina=2/);
        await expect(rows(page)).toHaveCount(2);
        await page.goto(`/listas/${list.id}`);
        await page.getByRole("tab", { name: "Comprados" }).click();
        await expect(page).toHaveURL(/ver=comprados/);
        await expect(rows(page)).toHaveCount(1);
        await page.getByRole("tab", { name: "Pendientes" }).click();
        await expect(page).toHaveURL(/ver=pendientes/);
        await expect(rows(page)).toHaveCount(50);
    });
});

test.describe("roles y acceso", () => {
    test("el lector ve todo sin acciones y la API le responde 403", async ({ page, request }) => {
        const s = (await scenario(page, request)) as Seeded;
        const list = await seedList(s, "Solo ver", 2, 1);
        await open(page, s.rea, `/listas/${list.id}`);
        await expect(rows(page)).toHaveCount(2);
        await expect(page.getByTestId("item-form")).toHaveCount(0);
        await expect(page.getByTestId("item-buy")).toHaveCount(0);
        await expect(page.getByTestId("role-note")).toContainText(
            "Solo lectura: tu rol en este hogar no permite agregar ni marcar productos.",
        );
        const reader = await shoppingApi(request, s.rea);
        expect((await reader.tryAddItem(list.id, { name: "X" })).status).toBe(403);
        expect((await reader.tryCreateList({ groupId: s.group.id, name: "X" })).status).toBe(403);
        expect((await reader.getList(list.id)).status).toBe(200);
    });

    test("una persona ajena no ve la lista: 403 en pantalla y por API", async ({ page, request }) => {
        const s = (await scenario(page, request)) as Seeded;
        const list = await s.ana$.createList(s.group.id, "Privada");
        const stranger = await register(request, "Persona Ajena");
        await open(page, stranger, `/listas/${list.id}`);
        await expect(page.getByTestId("access-lost")).toContainText("No tienes acceso a esta lista.");
        const outsider = await shoppingApi(request, stranger);
        expect((await outsider.getList(list.id)).status).toBe(403);
    });

    test("el detalle dice lo que el servidor no permite y no ofrece editar ni borrar", async ({ page, request }) => {
        const s = (await scenario(page, request)) as Seeded;
        const list = await seedList(s, "Límites", 2, 1);
        await open(page, s.ana, `/listas/${list.id}`);
        await expect(page.getByTestId("limits-note")).toHaveText(
            "Las listas y los productos no se editan ni se eliminan, y una compra no se deshace.",
        );
        for (const name of [/Editar/, /Eliminar/, /Cerrar/, /Cancelar lista/, /Desmarcar/]) {
            await expect(page.getByRole("button", { name })).toHaveCount(0);
        }
    });
});

test.describe("movimiento, accesibilidad y responsive", () => {
    test("con movimiento reducido no quedan animaciones largas", async ({ page, request }) => {
        const s = (await scenario(page, request)) as Seeded;
        const list = await seedList(s, "Quieta", 2, 1);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await open(page, s.ana, "/listas");
        await expect(cards(page)).toHaveCount(1);
        await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
        await page.goto(`/listas/${list.id}`);
        await expect(rows(page)).toHaveCount(2);
        await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
        const longest = await page.evaluate(() =>
            Math.max(
                0,
                ...[...document.querySelectorAll("main *")].map((node) => {
                    const style = getComputedStyle(node);
                    return Math.max(
                        ...style.transitionDuration
                            .split(",")
                            .map((value) => parseFloat(value) * (value.includes("ms") ? 1 : 1000)),
                    );
                }),
            ),
        );
        expect(longest).toBeLessThanOrEqual(100);
    });

    test("sin movimiento reducido las tarjetas y los ítems entran con animación y la barra con transform", async ({
        page,
        request,
    }) => {
        const s = (await scenario(page, request)) as Seeded;
        const list = await seedList(s, "Viva", 2, 1);
        await open(page, s.ana, "/listas");
        await expect(cards(page)).toHaveCount(1);
        await expect(page.locator("li.zx-item-in").first()).toBeVisible();
        expect(
            await page
                .locator("li.zx-item-in")
                .first()
                .evaluate((node) => getComputedStyle(node).animationName),
        ).not.toBe("none");
        expect(
            await page
                .locator("zx-progress-bar > div")
                .first()
                .evaluate((node) => getComputedStyle(node).animationName),
        ).not.toBe("none");
        await page.goto(`/listas/${list.id}`);
        await expect(rows(page)).toHaveCount(2);
        expect(
            await page
                .locator("li.zx-item-in")
                .first()
                .evaluate((node) => getComputedStyle(node).animationName),
        ).not.toBe("none");
    });

    for (const scheme of ["light", "dark"] as const) {
        test(`sin desbordes, objetivos táctiles, contraste AA y semántica en tema ${scheme}`, async ({
            page,
            request,
        }, info) => {
            const mobile = info.project.name === "mobile";
            await page.addInitScript((value) => {
                localStorage.setItem("zx.theme", value);
            }, scheme);
            const s = (await scenario(page, request)) as Seeded;
            const longName = "L".repeat(120);
            const list = await s.ana$.createList(s.group.id, longName);
            await s.ana$.addItem(list.id, { name: "P".repeat(120), quantity: 3, estimatedPriceInCents: 1500 });
            const bought = await s.ana$.addItem(list.id, { name: "Pan" });
            await s.luis$.purchase(list.id, bought.id, 4550);
            await open(page, s.ana, "/listas");
            await expect(cards(page)).toHaveCount(1);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await expectTouchTarget(cards(page).first(), { axis: "height" });
            await expectTouchTarget(page.getByRole("button", { name: "Nueva lista" }), {
                axis: "height",
                minimum: controlMin(info.project.name),
            });
            await expectTouchTarget(page.getByRole("button", { name: "Todas", exact: true }), {
                axis: "height",
                minimum: mobile ? TOUCH_TARGET_MIN : MOCKUP_CHIP_MIN,
            });
            await cards(page).first().click();
            await expect(rows(page)).toHaveCount(2);
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            await expect(page.locator("h1")).toHaveCount(1);
            await expectTouchTarget(page.getByTestId("item-buy"), {
                axis: "height",
                minimum: controlMin(info.project.name),
            });
            await expectTouchTarget(page.getByTestId("item-check").first(), { axis: "both" });
            await expect(page.getByLabel("Marcar comprado: " + "P".repeat(120))).toHaveCount(2);
            const pairs = await page.evaluate(() => {
                const background = getComputedStyle(document.body).backgroundColor;
                return [
                    "h1",
                    "[data-testid='progress']",
                    "[data-testid='spent']",
                    "[data-testid='limits-note']",
                    "[data-testid='item-name']",
                ].map((selector) => {
                    const node = document.querySelector(selector);
                    return { selector, fg: node ? getComputedStyle(node).color : "", bg: background };
                });
            });
            for (const { selector, fg, bg } of pairs) {
                expect(contrast(fg, bg), selector).toBeGreaterThanOrEqual(4.5);
            }
        });
    }

    for (const [label, size] of [
        ["móvil", { width: 360, height: 800 }],
        ["escritorio", { width: 1280, height: 800 }],
    ] as const) {
        for (const scheme of ["light", "dark"] as const) {
            test(`las listas y su detalle no desbordan con textos de 200 caracteres en ${label}, tema ${scheme === "dark" ? "oscuro" : "claro"}`, async ({
                page,
                request,
            }) => {
                await page.setViewportSize(size);
                await page.addInitScript((value) => {
                    localStorage.setItem("zx.theme", value);
                }, scheme);
                const s = (await scenario(page, request)) as Seeded;
                const list = await s.ana$.createList(s.group.id, "L".repeat(120));
                await s.ana$.addItem(list.id, { name: "P".repeat(120), quantity: 3, estimatedPriceInCents: 1500 });
                const bought = await s.ana$.addItem(list.id, { name: "Q".repeat(120) });
                await s.luis$.purchase(list.id, bought.id, 4550);
                await open(page, s.ana, "/listas");
                await expect(cards(page)).toHaveCount(1);
                expect(await overflow(page)).toBeLessThanOrEqual(0);
                await cards(page).first().click();
                await expect(rows(page)).toHaveCount(2);
                expect(await overflow(page)).toBeLessThanOrEqual(0);
                await page.getByLabel("Producto", { exact: true }).fill("Z".repeat(200));
                expect(await overflow(page)).toBeLessThanOrEqual(0);
            });
        }
    }

    test("las pestañas de productos se activan con el teclado y llevan el filtro a la URL", async ({
        page,
        request,
    }) => {
        const s = (await scenario(page, request)) as Seeded;
        const list = await seedList(s, "Teclado", 2, 1);
        await open(page, s.ana, `/listas/${list.id}`);
        const all = page.getByRole("tab", { name: "Todos" });
        await expect(all).toHaveAttribute("aria-selected", "true");
        await all.focus();
        await page.keyboard.press("ArrowRight");
        await expect(page.getByRole("tab", { name: "Pendientes" })).toBeFocused();
        await expect(page).toHaveURL(/ver=pendientes/);
        await expect(rows(page)).toHaveCount(1);
        await page.keyboard.press("End");
        await expect(page.getByRole("tab", { name: "Comprados" })).toBeFocused();
        await expect(page).toHaveURL(/ver=comprados/);
    });

    test("el diálogo de compra atrapa el foco y lo devuelve al control de origen", async ({ page, request }) => {
        const s = (await scenario(page, request)) as Seeded;
        const list = await s.ana$.createList(s.group.id, "Foco");
        await s.ana$.addItem(list.id, { name: "Té" });
        await open(page, s.ana, `/listas/${list.id}`);
        const origin = page.getByTestId("item-buy");
        await origin.focus();
        await origin.click();
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByLabel("Total pagado")).toBeFocused();
        for (let i = 0; i < 6; i++) {
            await page.keyboard.press("Tab");
            expect(await page.evaluate(() => !!document.activeElement?.closest("[role='dialog']"))).toBe(true);
        }
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(origin).toBeFocused();
    });
});
