import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { categoryIds, expensesApi, mexicoToday, noonMexico } from "./support/expenses";
import { expectTouchTarget } from "./support/geometry";
import { groupsApi, idOf } from "./support/groups";
import { newUser, registerViaApi, type TestUser } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];
type Person = TestUser & { id: string };

async function register(request: Request, name: string): Promise<Person> {
    const user = await registerViaApi(request, newUser(name));
    return { ...user, id: await idOf(request, user) };
}

async function home(request: Request, page: Page) {
    const ana = await register(request, "Ana Gómez");
    const luis = await register(request, "Luis Pérez");
    const api = await groupsApi(request, ana);
    const group = await api.create("Familia Gómez");
    await api.addMember(group.id, luis.id, "MEMBER");
    const categories = await categoryIds(request, ana);
    await mockUnreadCount(page, 0);
    return { ana, luis, api, group, categories, expenses: await expensesApi(request, ana) };
}

async function open(page: Page, user: TestUser, url: string) {
    await signIn(page, user);
    await page.goto(url);
}

const modal = (page: Page, name: string) => page.getByRole("dialog", { name });
const discard = (page: Page) => page.getByRole("alertdialog", { name: /^¿Descartar/ });
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const isMobile = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;
const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const rows = (page: Page) => page.getByRole("list", { name: "Lista de gastos del grupo" }).getByRole("listitem");

async function useTheme(page: Page, dark: boolean) {
    await page.addInitScript(
        (theme) => {
            localStorage.setItem("zx.theme", theme);
        },
        dark ? "dark" : "light",
    );
}

async function fillExpense(page: Page, description: string, amount: string) {
    await page.getByLabel("Descripción", { exact: true }).fill(description);
    await page.getByLabel("Monto total").fill(amount);
    await page.getByRole("dialog").getByLabel("Categoría", { exact: true }).selectOption({ label: "Alimentos" });
}

test.describe("grupo y miembros como modales", () => {
    test("«Nuevo grupo» abre el alta sobre la lista, que sigue montada, y Escape sin cambios vuelve sin recargar", async ({
        page,
        request,
    }) => {
        const { ana, api } = await home(request, page);
        await api.create("Casa de playa");
        await open(page, ana, "/grupo");
        await expect(page.getByRole("article", { name: "Casa de playa" })).toBeVisible();
        await page.evaluate(() => {
            (window as unknown as { marca: string }).marca = "viva";
        });
        await page.getByRole("link", { name: "Nuevo grupo" }).first().click();
        await expect(page).toHaveURL("/grupo(modal:grupo/nuevo)");
        await expect(modal(page, "Nuevo grupo")).toBeVisible();
        await expect(page.getByLabel("Nombre")).toBeFocused();
        await expect(page.getByRole("article", { name: "Casa de playa", includeHidden: true })).toBeAttached();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/grupo");
        expect(await page.evaluate(() => (window as unknown as { marca?: string }).marca)).toBe("viva");
    });

    test("crear desde la lista actualiza la lista por detrás sin esqueleto", async ({ page, request }) => {
        const { ana } = await home(request, page);
        await open(page, ana, "/grupo");
        await page.getByRole("link", { name: "Nuevo grupo" }).first().click();
        await page.getByLabel("Nombre").fill("Casa de playa");
        await page.getByRole("button", { name: "Crear grupo" }).click();
        await expect(toast(page, "Grupo creado.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/grupo");
        await expect(page.getByRole("article", { name: "Casa de playa" })).toBeVisible();
    });

    test("cerrar con datos escritos pide confirmación y Atrás con cambios respeta «Seguir editando»", async ({
        page,
        request,
    }) => {
        const { ana } = await home(request, page);
        await open(page, ana, "/grupo");
        await page.getByRole("link", { name: "Nuevo grupo" }).first().click();
        await page.getByLabel("Nombre").fill("Borrador");
        await page.keyboard.press("Escape");
        await expect(discard(page)).toBeVisible();
        await discard(page).getByRole("button", { name: "Seguir editando" }).click();
        await expect(modal(page, "Nuevo grupo")).toBeVisible();
        await expect(page.getByLabel("Nombre")).toHaveValue("Borrador");
        await page.goBack();
        await expect(discard(page)).toBeVisible();
        await discard(page).getByRole("button", { name: "Seguir editando" }).click();
        await expect(page).toHaveURL("/grupo(modal:grupo/nuevo)");
        await page.getByRole("button", { name: "Cancelar" }).click();
        await discard(page).getByRole("button", { name: "Descartar" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/grupo");
    });

    test("recargar con el modal abierto lo conserva sobre su origen y un enlace directo abre sobre Inicio", async ({
        page,
        request,
    }) => {
        const { ana, group } = await home(request, page);
        await open(page, ana, `/grupo/${group.id}`);
        await page.getByRole("link", { name: "Editar" }).click();
        await expect(modal(page, "Editar grupo")).toBeVisible();
        await page.reload();
        await expect(modal(page, "Editar grupo")).toBeVisible();
        await expect(page).toHaveURL(`/grupo/${group.id}(modal:grupo/${group.id}/editar)`);
        await expect(
            page.getByRole("heading", { name: "Familia Gómez", level: 1, includeHidden: true }),
        ).toBeAttached();
        await page.goto("/(modal:grupo/nuevo)");
        await expect(modal(page, "Nuevo grupo")).toBeVisible();
        await page.getByRole("button", { name: "Cancelar" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/");
    });

    test("los enlaces anteriores abren los modales sobre su vista", async ({ page, request }) => {
        const { ana, group } = await home(request, page);
        await open(page, ana, "/grupo/nuevo");
        await expect(page).toHaveURL("/grupo(modal:grupo/nuevo)");
        await expect(modal(page, "Nuevo grupo")).toBeVisible();
        await page.goto(`/grupo/${group.id}/editar`);
        await expect(page).toHaveURL(`/grupo/${group.id}(modal:grupo/${group.id}/editar)`);
        await expect(modal(page, "Editar grupo")).toBeVisible();
        await page.goto(`/grupo/${group.id}/miembros/nuevo`);
        await expect(page).toHaveURL(`/grupo/${group.id}(modal:grupo/${group.id}/miembros/nuevo)`);
        await expect(modal(page, "Agregar miembro")).toBeVisible();
    });

    test("agregar un miembro desde el detalle: el modal se cierra y la lista de miembros se actualiza por detrás", async ({
        page,
        request,
    }) => {
        const { ana, group } = await home(request, page);
        const rea = await register(request, "Rea Díaz");
        await open(page, ana, `/grupo/${group.id}`);
        await expect(page.getByText("2 miembros", { exact: true })).toBeVisible();
        await page.getByRole("link", { name: "Agregar miembro" }).click();
        await expect(modal(page, "Agregar miembro")).toBeVisible();
        await page.getByLabel("Identificador de la persona").fill(rea.id);
        await page.getByRole("button", { name: "Agregar", exact: true }).click();
        await expect(toast(page, "La persona se agregó al grupo.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByText("3 miembros", { exact: true })).toBeVisible();
        await expect(page).toHaveURL(`/grupo/${group.id}`);
    });

    test("editar el nombre refresca el detalle por detrás", async ({ page, request }) => {
        const { ana, group } = await home(request, page);
        await open(page, ana, `/grupo/${group.id}`);
        await page.getByRole("link", { name: "Editar" }).click();
        await page.getByLabel("Nombre").fill("Hogar Gómez");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Grupo actualizado.")).toBeVisible();
        await expect(page.getByRole("heading", { name: "Hogar Gómez", level: 1 })).toBeVisible();
    });

    test("en móvil el formulario es una hoja inferior de alto adaptado y en escritorio un diálogo centrado de a lo más 36 rem", async ({
        page,
        request,
    }) => {
        const { ana } = await home(request, page);
        await open(page, ana, "/(modal:grupo/nuevo)");
        const dialog = modal(page, "Nuevo grupo");
        await expect(dialog).toBeVisible();
        await page.waitForTimeout(600);
        const box = await dialog.boundingBox();
        const viewport = page.viewportSize();
        expect(box).not.toBeNull();
        if (!box || !viewport) {
            return;
        }
        if (isMobile(page)) {
            expect(Math.abs(box.width - viewport.width)).toBeLessThanOrEqual(1);
            expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThanOrEqual(1);
            expect(box.height).toBeLessThan(viewport.height * 0.92 + 1);
        } else {
            expect(box.width).toBeLessThanOrEqual(36 * 16 + 1);
            expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(10);
        }
        await expectTouchTarget(page.getByRole("button", { name: "Crear grupo" }), { axis: "height" });
    });

    test("un lector del grupo ve el aviso de que no puede editar ni agregar, sin formulario", async ({
        page,
        request,
    }) => {
        const { group, api } = await home(request, page);
        const rea = await register(request, "Rea Díaz");
        await api.addMember(group.id, rea.id, "READER");
        await open(page, rea, `/grupo/${group.id}/editar`);
        const edit = modal(page, "Editar grupo");
        await expect(edit).toContainText("No puedes editar este grupo");
        await expect(edit.getByLabel("Nombre")).toHaveCount(0);
        await page.goto(`/grupo/${group.id}/miembros/nuevo`);
        const add = modal(page, "Agregar miembro");
        await expect(add).toContainText("No puedes agregar miembros");
        await expect(add.getByLabel("Identificador de la persona")).toHaveCount(0);
    });

    for (const dark of [false, true]) {
        test(`un nombre de 200 caracteres no desborda el modal de grupo en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            const { ana, api } = await home(request, page);
            const group = await api.create("N".repeat(200), "d".repeat(200));
            await useTheme(page, dark);
            await open(page, ana, `/grupo/${group.id}/editar`);
            await expect(modal(page, "Editar grupo")).toBeVisible();
            await expect(page.getByLabel("Nombre")).toHaveValue("N".repeat(200));
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const dialogOverflow = await modal(page, "Editar grupo").evaluate((el) => el.scrollWidth - el.clientWidth);
            expect(dialogOverflow).toBeLessThanOrEqual(0);
        });
    }
});

test.describe("gasto compartido como modal", () => {
    test("«Agregar gasto» abre el alta sobre la lista y al guardar la lista se actualiza por detrás", async ({
        page,
        request,
    }) => {
        const { ana } = await home(request, page);
        await open(page, ana, "/gastos-grupo");
        await page.evaluate(() => {
            (window as unknown as { marca: string }).marca = "viva";
        });
        await page.getByRole("link", { name: "Agregar gasto" }).first().click();
        await expect(page).toHaveURL("/gastos-grupo(modal:gasto-grupo/nuevo)");
        await expect(modal(page, "Registrar gasto compartido")).toBeVisible();
        await expect(page.getByLabel("Descripción", { exact: true })).toBeFocused();
        await fillExpense(page, "Despensa", "100.00");
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(toast(page, "Gasto registrado.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/gastos-grupo");
        await expect(rows(page).filter({ hasText: "Despensa" })).toBeVisible();
        expect(await page.evaluate(() => (window as unknown as { marca?: string }).marca)).toBe("viva");
    });

    test("«Registrar > Gasto del grupo» abre el modal sobre la vista actual", async ({ page, request }) => {
        const { ana } = await home(request, page);
        await open(page, ana, "/cuentas");
        await page.getByTestId("register-menu").filter({ visible: true }).click();
        await page.getByRole("link", { name: "Gasto del grupo", exact: true }).click();
        await expect(page).toHaveURL("/cuentas(modal:gasto-grupo/nuevo)");
        await expect(modal(page, "Registrar gasto compartido")).toBeVisible();
    });

    test("desde el detalle, «Editar» abre el modal sobre el gasto y al guardar el detalle se refresca por detrás", async ({
        page,
        request,
    }) => {
        const { ana, luis, group, categories, expenses } = await home(request, page);
        const expense = await expenses.create({
            groupId: group.id,
            categoryId: categories["Alimentos"] ?? "",
            description: "Despensa",
            amountInCents: 60_000,
            participants: [ana.id, luis.id],
            date: noonMexico(mexicoToday()),
        });
        await open(page, ana, `/gastos-grupo/${expense.id}`);
        await page.getByRole("link", { name: "Editar", exact: true }).click();
        await expect(page).toHaveURL(`/gastos-grupo/${expense.id}(modal:gasto-grupo/${expense.id}/editar)`);
        await expect(modal(page, "Editar gasto compartido")).toBeVisible();
        await page.getByLabel("Descripción", { exact: true }).fill("Despensa de diciembre");
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Gasto actualizado.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Despensa de diciembre", level: 1 })).toBeVisible();
    });

    test("«Partes iguales» y «Personalizada» se alternan con el teclado y la suma incorrecta no envía", async ({
        page,
        request,
    }) => {
        const { ana, luis } = await home(request, page);
        await open(page, ana, "/gastos-grupo(modal:gasto-grupo/nuevo)");
        await fillExpense(page, "Cena", "100.00");
        await page.getByRole("radio", { name: "Partes iguales" }).focus();
        await page.keyboard.press("ArrowRight");
        await expect(page.getByRole("radio", { name: "Personalizada" })).toHaveAttribute("aria-checked", "true");
        const label = `Monto de Miembro ·${luis.id.slice(-4).toLowerCase()}`;
        await page.getByLabel(label).fill("70.00");
        await expect(page.getByTestId("split-error")).toContainText("La división debe sumar $100.00");
        let posts = 0;
        page.on("request", (req) => {
            if (req.method() === "POST" && req.url().endsWith("/gastos/repartir")) {
                posts += 1;
            }
        });
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        expect(posts).toBe(0);
        await page.keyboard.press("Escape");
        await expect(discard(page)).toBeVisible();
        await discard(page).getByRole("button", { name: "Descartar" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("cerrar con datos pide confirmación, Atrás la respeta y recargar conserva el modal", async ({
        page,
        request,
    }) => {
        const { ana } = await home(request, page);
        await open(page, ana, "/gastos-grupo");
        await page.getByRole("link", { name: "Agregar gasto" }).first().click();
        await page.getByLabel("Descripción", { exact: true }).fill("Borrador");
        await page.goBack();
        await expect(discard(page)).toBeVisible();
        await discard(page).getByRole("button", { name: "Seguir editando" }).click();
        await expect(page.getByLabel("Descripción", { exact: true })).toHaveValue("Borrador");
        await page.getByRole("button", { name: "Cancelar" }).click();
        await discard(page).getByRole("button", { name: "Descartar" }).click();
        await expect(page).toHaveURL("/gastos-grupo");
        await page.getByRole("link", { name: "Agregar gasto" }).first().click();
        await page.reload();
        await expect(modal(page, "Registrar gasto compartido")).toBeVisible();
        await expect(page).toHaveURL("/gastos-grupo(modal:gasto-grupo/nuevo)");
    });

    test("los enlaces anteriores /gastos-grupo/nuevo y /gastos-grupo/:id/editar abren los modales", async ({
        page,
        request,
    }) => {
        const { ana, luis, group, categories, expenses } = await home(request, page);
        const expense = await expenses.create({
            groupId: group.id,
            categoryId: categories["Alimentos"] ?? "",
            description: "Despensa",
            amountInCents: 60_000,
            participants: [ana.id, luis.id],
        });
        await open(page, ana, "/gastos-grupo/nuevo?mes=2020-01");
        await expect(page).toHaveURL("/gastos-grupo(modal:gasto-grupo/nuevo)?mes=2020-01");
        await expect(modal(page, "Registrar gasto compartido")).toBeVisible();
        await page.goto(`/gastos-grupo/${expense.id}/editar`);
        await expect(page).toHaveURL(`/gastos-grupo/${expense.id}(modal:gasto-grupo/${expense.id}/editar)`);
        await expect(modal(page, "Editar gasto compartido")).toBeVisible();
    });

    test("registrar un gasto actualiza Balances por detrás sin recargar", async ({ page, request }) => {
        const { ana } = await home(request, page);
        await open(page, ana, "/balances");
        if (isMobile(page)) {
            await page.goto("/balances(modal:gasto-grupo/nuevo)");
        } else {
            await page.getByTestId("register-menu").filter({ visible: true }).click();
            await page.getByRole("link", { name: "Gasto del grupo", exact: true }).click();
        }
        await fillExpense(page, "Despensa", "90.00");
        await page.getByRole("button", { name: "Guardar gasto del grupo" }).click();
        await expect(toast(page, "Gasto registrado.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/balances");
        await expect(page.getByTestId("summary-total")).toHaveText("$90.00");
    });

    for (const dark of [false, true]) {
        test(`un nombre y una descripción de 200 caracteres no desbordan el modal de gasto en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            const ana = await register(request, "A".repeat(60));
            const luis = await register(request, "L".repeat(60));
            const api = await groupsApi(request, ana);
            const group = await api.create("H".repeat(120));
            await api.addMember(group.id, luis.id);
            await mockUnreadCount(page, 0);
            await useTheme(page, dark);
            await open(page, ana, "/gastos-grupo(modal:gasto-grupo/nuevo)");
            await expect(modal(page, "Registrar gasto compartido")).toBeVisible();
            await page.getByLabel("Descripción", { exact: true }).fill("D".repeat(200));
            await page.getByLabel("Monto total").fill("100.00");
            await page.getByRole("radio", { name: "Personalizada" }).click();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const dialogOverflow = await modal(page, "Registrar gasto compartido").evaluate(
                (el) => el.scrollWidth - el.clientWidth,
            );
            expect(dialogOverflow).toBeLessThanOrEqual(0);
        });
    }

    test("una lectora que abre el alta por la URL del modal ve el aviso de solo lectura dentro del marco", async ({
        page,
        request,
    }) => {
        const { group, api } = await home(request, page);
        const rea = await register(request, "Rea Díaz");
        await api.addMember(group.id, rea.id, "READER");
        await open(page, rea, "/gastos-grupo(modal:gasto-grupo/nuevo)");
        await expect(page).toHaveURL("/gastos-grupo(modal:gasto-grupo/nuevo)");
        const blocked = modal(page, "Registrar gasto compartido");
        await expect(blocked).toContainText("No puedes registrar gastos");
        await expect(blocked).toContainText("Tu rol en este hogar es de solo lectura");
        await expect(blocked.getByLabel("Descripción", { exact: true })).toHaveCount(0);
        await blocked.getByRole("button", { name: "Cerrar" }).first().click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("con el modal abierto el fondo no se mueve", async ({ page, request }) => {
        const { ana, group, categories, expenses } = await home(request, page);
        for (let index = 0; index < 14; index += 1) {
            await expenses.create({
                groupId: group.id,
                categoryId: categories["Alimentos"] ?? "",
                description: `Gasto ${String(index + 1).padStart(2, "0")}`,
                amountInCents: 1000,
                participants: [ana.id],
            });
        }
        await open(page, ana, "/gastos-grupo");
        await expect(rows(page).first()).toBeVisible();
        await page.evaluate(() => {
            window.scrollTo(0, Math.floor((document.documentElement.scrollHeight - window.innerHeight) / 2));
        });
        await page.waitForTimeout(200);
        const before = await page.evaluate(() => Math.round(window.scrollY));
        expect(before).toBeGreaterThan(100);
        await page
            .getByRole("link", { name: "Agregar gasto" })
            .first()
            .evaluate((el) => {
                (el as HTMLElement).click();
            });
        await expect(modal(page, "Registrar gasto compartido")).toBeVisible();
        await page.waitForTimeout(400);
        const during = await page.evaluate(
            () => window.scrollY || -parseFloat(document.documentElement.style.top || "0"),
        );
        expect(Math.abs(during - before)).toBeLessThanOrEqual(1);
    });

    test("al cerrar con Escape o con el velo el foco vuelve al disparador", async ({ page, request }) => {
        const { ana } = await home(request, page);
        await open(page, ana, "/gastos-grupo");
        const trigger = page.getByRole("link", { name: "Agregar gasto" }).first();
        await expect(trigger).toBeVisible();
        for (const close of ["Escape", "velo"]) {
            await trigger.focus();
            await page.keyboard.press("Enter");
            await expect(modal(page, "Registrar gasto compartido")).toBeVisible();
            if (close === "Escape") {
                await page.keyboard.press("Escape");
            } else {
                await page.mouse.click(4, 4);
            }
            await expect(page.getByRole("dialog")).toHaveCount(0);
            await expect(page).toHaveURL("/gastos-grupo");
            await expect(trigger).toBeFocused();
        }
    });
});

test.describe("modales del hogar: medidas", () => {
    // Medida x 1,05 con tres miembros; el tope del marco (100dvh - 2rem; 92 % en móvil) no se rebasa.
    const CAPS: Partial<Record<string, Partial<Record<number, number>>>> = {
        "grupo-nuevo": { 412: 522, 768: 465, 1280: 465 },
        "grupo-editar": { 412: 522, 768: 465, 1280: 465 },
        "miembro-nuevo": { 412: 447, 768: 410, 1280: 410 },
        "gasto-iguales": { 768: 732, 1280: 732 },
        "gasto-personalizada": { 768: 778, 1280: 768 },
        "gasto-editar": { 768: 753, 1280: 753 },
    };

    test("MEDIDA alto de los modales a 412, 768 y 1280 px (topes solo en grupo y miembro)", async ({
        page,
        request,
    }) => {
        test.setTimeout(240_000);
        const { ana, luis, group, categories, expenses, api } = await home(request, page);
        const rea = await register(request, "Rea Díaz");
        await api.addMember(group.id, rea.id, "MEMBER");
        const expense = await expenses.create({
            groupId: group.id,
            categoryId: categories["Alimentos"] ?? "",
            description: "Despensa",
            amountInCents: 60_000,
            participants: [ana.id, luis.id, rea.id],
        });
        await signIn(page, ana);
        const urls = [
            ["grupo-nuevo", "/grupo(modal:grupo/nuevo)"],
            ["grupo-editar", `/grupo/${group.id}(modal:grupo/${group.id}/editar)`],
            ["miembro-nuevo", `/grupo/${group.id}(modal:grupo/${group.id}/miembros/nuevo)`],
            ["gasto-iguales", "/gastos-grupo(modal:gasto-grupo/nuevo)"],
            ["gasto-personalizada", "/gastos-grupo(modal:gasto-grupo/nuevo)"],
            ["gasto-editar", `/gastos-grupo/${expense.id}(modal:gasto-grupo/${expense.id}/editar)`],
        ] as const;
        const report: string[] = [];
        for (const width of [412, 768, 1280]) {
            await page.setViewportSize({ width, height: width === 1280 ? 800 : 915 });
            for (const [name, url] of urls) {
                await page.goto(url);
                const dialog = page.getByRole("dialog");
                await expect(dialog).toBeVisible();
                if (name === "gasto-personalizada") {
                    await dialog.getByRole("radio", { name: "Personalizada" }).click();
                }
                await page.waitForTimeout(700);
                const height = Math.round((await dialog.boundingBox())?.height ?? 0);
                report.push(`${name}@${String(width)}=${String(height)}`);
                const cap = CAPS[name]?.[width];
                if (cap !== undefined) {
                    expect(height, `${name} a ${String(width)} px`).toBeLessThanOrEqual(cap);
                }
            }
        }
        console.log(`MEDIDAS ${report.join(" | ")}`);
    });
});
