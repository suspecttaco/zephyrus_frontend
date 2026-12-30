import { expect, test, type Page } from "@playwright/test";
import { mockUnreadCount, signIn } from "./support/access";
import { accountsApi } from "./support/accounts";
import { seedBalancesScenario } from "./support/balances";
import { categoryIds, expensesApi, mexicoToday, noonMexico } from "./support/expenses";
import { expectTouchTarget } from "./support/geometry";
import { groupsApi, idOf } from "./support/groups";
import { peopleApi } from "./support/people";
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
    await api.addMember(group.id, luis, "MEMBER");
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
        await open(page, ana, `/grupo/${group.id}/ajustes`);
        await page.getByRole("link", { name: "Editar" }).click();
        await expect(modal(page, "Editar grupo")).toBeVisible();
        await page.reload();
        await expect(modal(page, "Editar grupo")).toBeVisible();
        await expect(page).toHaveURL(`/grupo/${group.id}/ajustes(modal:grupo/${group.id}/editar)`);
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
        await expect(page).toHaveURL(`/grupo/${group.id}/ajustes(modal:grupo/${group.id}/editar)`);
        await expect(modal(page, "Editar grupo")).toBeVisible();
        await page.goto(`/grupo/${group.id}/miembros/nuevo`);
        await expect(page).toHaveURL(`/grupo/${group.id}/ajustes(modal:grupo/${group.id}/invitar)`);
        await expect(modal(page, "Invitar al hogar")).toBeVisible();
    });

    test("invitar desde el detalle: el resultado queda en el modal y la lista de pendientes se actualiza por detrás", async ({
        page,
        request,
    }) => {
        const { ana, group } = await home(request, page);
        await open(page, ana, `/grupo/${group.id}/ajustes`);
        await expect(page.getByText("No hay invitaciones pendientes.")).toBeVisible();
        await page.getByTestId("invite-member").click();
        await page.getByRole("button", { name: "Crear invitación" }).click();
        const invite = modal(page, "Invitar al hogar");
        await expect(invite.getByRole("heading", { name: "Invitación lista" })).toBeVisible();
        await invite.getByRole("button", { name: "Listo" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByRole("list", { name: "Invitaciones pendientes" }).getByRole("listitem")).toHaveCount(1);
        await expect(page).toHaveURL(`/grupo/${group.id}/ajustes`);
    });

    test("editar el nombre refresca el detalle por detrás", async ({ page, request }) => {
        const { ana, group } = await home(request, page);
        await open(page, ana, `/grupo/${group.id}/ajustes`);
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
        await api.addMember(group.id, rea, "READER");
        await open(page, rea, `/grupo/${group.id}/editar`);
        const edit = modal(page, "Editar grupo");
        await expect(edit).toContainText("No puedes editar este grupo");
        await expect(edit.getByLabel("Nombre")).toHaveCount(0);
        await page.goto(`/grupo/${group.id}/miembros/nuevo`);
        const add = modal(page, "Invitar al hogar");
        await expect(add).toContainText("Solo el administrador del hogar puede invitar.");
        await expect(add.getByRole("button", { name: "Crear invitación" })).toHaveCount(0);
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
        const label = `Monto de ${luis.name}`;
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
            await api.addMember(group.id, luis);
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
        await api.addMember(group.id, rea, "READER");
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

const leave = (page: Page, title: RegExp) => page.getByRole("alertdialog", { name: title });
const bell = (page: Page) => page.getByTestId("pair-row").first();

async function personal(request: Request, page: Page) {
    const user = await registerViaApi(request, newUser("Ana Gómez"));
    const accounts = await accountsApi(request, user);
    const people = await peopleApi(request, user);
    await mockUnreadCount(page, 0);
    const nomina = await accounts.create({ name: "Nómina", type: "DEBIT" });
    await accounts.move(nomina.id, "INCOME", 1_000_000);
    return { user, accounts, people, nomina };
}

test.describe("liquidación como modal", () => {
    test("«Saldar» abre el pago sobre los saldos, que siguen montados, y Escape sin cambios vuelve sin recargar", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.luis, "/liquidaciones");
        await expect(bell(page)).toBeVisible();
        await page.evaluate(() => {
            (window as unknown as { marca: string }).marca = "viva";
        });
        await page.getByRole("link", { name: "Saldar $25.00" }).evaluate((el) => {
            (el as HTMLElement).focus({ preventScroll: true });
            (el as HTMLElement).click();
        });
        await expect(page).toHaveURL(
            /\/liquidaciones\(modal:liquidacion\/nueva;de=[0-9a-f-]{36};a=[0-9a-f-]{36};monto=2500\)$/,
        );
        const form = modal(page, "Registrar pago");
        await expect(form).toBeVisible();
        await expect(form.getByLabel("Monto")).toBeFocused();
        await expect(form.getByLabel("Monto")).toHaveValue("25.00");
        await expect(form.getByTestId("direct-balance")).toHaveText("Saldo directo: $40.00");
        await expect(bell(page)).toBeAttached();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/liquidaciones");
        expect(await page.evaluate(() => (window as unknown as { marca?: string }).marca)).toBe("viva");
    });

    test("pagar desde el modal actualiza los saldos por detrás con aviso y sin recargar", async ({ page, request }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.luis, "/liquidaciones");
        await page.getByRole("link", { name: "Saldar $25.00" }).click();
        const form = modal(page, "Registrar pago");
        await form.getByRole("button", { name: "Saldar ahora" }).click();
        await page
            .getByRole("dialog", { name: /^¿Saldar/ })
            .getByRole("button", { name: "Saldar", exact: true })
            .click();
        await expect(toast(page, "Pago registrado. Quedan $15.00 por saldar con")).toBeVisible();
        await expect(page.getByTestId("toast-action")).toHaveCount(0);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/liquidaciones");
        await expect(page.getByTestId("pair-row").filter({ hasText: "Debes a" })).toContainText("$15.00");
    });

    test("cerrar con una nota pide confirmación y Atrás la respeta; recargar conserva el modal", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.luis, "/liquidaciones");
        await page.getByRole("link", { name: "Saldar $25.00" }).click();
        const form = modal(page, "Registrar pago");
        await form.getByLabel("Nota (opcional)").fill("Borrador");
        await page.keyboard.press("Escape");
        await expect(leave(page, /^¿Salir sin registrar el pago/)).toBeVisible();
        await leave(page, /^¿Salir sin registrar el pago/)
            .getByRole("button", { name: "Seguir aquí" })
            .click();
        await expect(form.getByLabel("Nota (opcional)")).toHaveValue("Borrador");
        await page.goBack();
        await expect(leave(page, /^¿Salir sin registrar el pago/)).toBeVisible();
        await leave(page, /^¿Salir sin registrar el pago/)
            .getByRole("button", { name: "Seguir aquí" })
            .click();
        await form.getByLabel("Nota (opcional)").fill("");
        await expect(page).toHaveURL(/\/liquidaciones\(modal:liquidacion\/nueva;/);
        await page.reload();
        await expect(modal(page, "Registrar pago")).toBeVisible();
        await expect(page).toHaveURL(/\/liquidaciones\(modal:liquidacion\/nueva;/);
        await modal(page, "Registrar pago")
            .getByRole("button", { name: /^Volver/ })
            .click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/liquidaciones");
    });

    test("el enlace anterior /liquidaciones/nueva abre el modal con el par y el modo conservados", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await open(
            page,
            s.mariana,
            `/liquidaciones/nueva?de=${s.mariana.id}&a=${s.ana.id}&monto=1000&modo=liquidacion`,
        );
        await expect(page).toHaveURL(
            `/liquidaciones(modal:liquidacion/nueva;de=${s.mariana.id};a=${s.ana.id};monto=1000;modo=liquidacion)`,
        );
        const form = modal(page, "Registrar pago");
        await expect(form).toBeVisible();
        await expect(form.getByRole("radio", { name: "Crear liquidación" })).toHaveAttribute("aria-checked", "true");
        await expect(form.getByLabel("Monto")).toHaveValue("10.00");
    });
});

test.describe("deuda del hogar como modal", () => {
    test("«Registrar deuda» abre el modal sobre la lista y al guardar la lista se actualiza por detrás", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.luis, "/deudas");
        await page.evaluate(() => {
            (window as unknown as { marca: string }).marca = "viva";
        });
        await page.getByRole("link", { name: "Registrar deuda" }).first().click();
        await expect(page).toHaveURL("/deudas(modal:deuda-hogar/nueva)");
        const form = modal(page, "Registrar deuda");
        await expect(form).toBeVisible();
        await form.getByLabel("¿Quién debe?").selectOption(s.mariana.id);
        await form.getByLabel("Concepto").fill("Cena en casa");
        await form.getByLabel("Monto de la deuda").fill("50.00");
        await form.getByLabel("Monto del gasto").fill("100.00");
        await form.getByLabel("Categoría").selectOption(s.categories["Alimentos"] ?? "");
        await form.getByRole("button", { name: "Registrar deuda" }).click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/deudas");
        await expect(page.getByTestId("debt-link").filter({ hasText: "Cena en casa" })).toBeVisible();
        expect(await page.evaluate(() => (window as unknown as { marca?: string }).marca)).toBe("viva");
    });

    test("con datos escritos pide confirmación y el enlace anterior /deudas/nueva abre el modal", async ({
        page,
        request,
    }) => {
        const s = await seedBalancesScenario(request, page);
        await open(page, s.luis, "/deudas/nueva");
        await expect(page).toHaveURL("/deudas(modal:deuda-hogar/nueva)");
        const form = modal(page, "Registrar deuda");
        await form.getByLabel("Concepto").fill("Borrador");
        await form.getByRole("button", { name: "Cancelar" }).click();
        await expect(leave(page, /^¿Salir sin registrar la deuda/)).toBeVisible();
        await leave(page, /^¿Salir sin registrar la deuda/)
            .getByRole("button", { name: "Salir" })
            .click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/deudas");
    });
});

test.describe("contacto como modal", () => {
    test("«Agregar contacto» abre el alta sobre la lista y al guardar la lista se actualiza por detrás", async ({
        page,
        request,
    }) => {
        const { user } = await personal(request, page);
        await open(page, user, "/contactos");
        await page.evaluate(() => {
            (window as unknown as { marca: string }).marca = "viva";
        });
        await page.getByTestId("add-person").click();
        await expect(page).toHaveURL("/contactos(modal:contacto/nuevo)");
        const form = modal(page, "Agregar contacto");
        await expect(form).toBeVisible();
        await expect(form.getByLabel("Nombre")).toBeFocused();
        await form.getByLabel("Nombre").fill("Sofía Ramírez");
        await form.getByTestId("submit").click();
        await expect(toast(page, "Contacto agregado.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/contactos");
        await expect(page.getByTestId("person-item")).toHaveCount(1);
        expect(await page.evaluate(() => (window as unknown as { marca?: string }).marca)).toBe("viva");
    });

    test("editar desde el detalle refresca el contacto por detrás y con deudas abiertas el correo queda bloqueado", async ({
        page,
        request,
    }) => {
        const { user, people, nomina } = await personal(request, page);
        const sofia = await people.createPerson("Sofía Ramírez", "sofia@example.com");
        await people.createDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 10_000,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 10_000, description: "Cena" },
        });
        await open(page, user, `/contactos/${sofia.id}`);
        await page.getByTestId("edit-person").click();
        await expect(page).toHaveURL(`/contactos/${sofia.id}(modal:contacto/${sofia.id}/editar)`);
        const form = modal(page, "Editar contacto");
        await expect(form.getByLabel("Correo electrónico (opcional)")).toBeDisabled();
        await form.getByLabel("Nombre").fill("Sofía R.");
        await form.getByTestId("submit").click();
        await expect(toast(page, "Cambios guardados.")).toBeVisible();
        await expect(page.getByRole("heading", { name: "Sofía R.", level: 1 })).toBeVisible();
    });

    test("cerrar con datos pide confirmación y los enlaces anteriores abren el modal con su consulta", async ({
        page,
        request,
    }) => {
        const { user, people } = await personal(request, page);
        const sofia = await people.createPerson("Sofía Ramírez");
        await open(page, user, "/contactos/nueva");
        await expect(page).toHaveURL("/contactos(modal:contacto/nuevo)");
        await modal(page, "Agregar contacto").getByLabel("Nombre").fill("Borrador");
        await page.keyboard.press("Escape");
        await expect(leave(page, /^¿Salir sin guardar/)).toBeVisible();
        await leave(page, /^¿Salir sin guardar/)
            .getByRole("button", { name: "Salir" })
            .click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await page.goto(`/contactos/${sofia.id}/editar`);
        await expect(page).toHaveURL(`/contactos/${sofia.id}(modal:contacto/${sofia.id}/editar)`);
        await expect(modal(page, "Editar contacto")).toBeVisible();
        await page.reload();
        await expect(modal(page, "Editar contacto")).toBeVisible();
    });
});

test.describe("deuda personal como modal", () => {
    test("«Registrar deuda» abre el modal sobre la lista de deudas y al guardar la lista se actualiza por detrás", async ({
        page,
        request,
    }) => {
        const { user, people } = await personal(request, page);
        await people.createPerson("Sofía Ramírez");
        await open(page, user, "/contactos/deudas");
        await page.getByTestId("empty-register-debt").or(page.getByTestId("register-debt")).first().click();
        await expect(page).toHaveURL("/contactos/deudas(modal:deuda-personal/nueva)");
        const form = modal(page, "Registrar deuda");
        await expect(form).toBeVisible();
        await form.getByLabel("Contacto", { exact: true }).selectOption({ label: "Sofía Ramírez" });
        await form.getByLabel("Concepto").fill("Cena de cumpleaños");
        await form.getByLabel("Monto de la deuda").fill("500");
        await form.getByRole("radio", { name: /Nómina/ }).click();
        await form.getByTestId("submit").click();
        await expect(toast(page, "Deuda registrada.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/contactos/deudas");
        await expect(page.getByTestId("debt-link").filter({ hasText: "Cena de cumpleaños" })).toBeVisible();
    });

    test("«¿No está en la lista? Agrégalo» pasa al alta del contacto y vuelve con él elegido", async ({
        page,
        request,
    }) => {
        const { user } = await personal(request, page);
        await open(page, user, "/contactos/deudas(modal:deuda-personal/nueva)");
        await modal(page, "Registrar deuda").getByTestId("add-person-link").click();
        await expect(page).toHaveURL("/contactos/deudas(modal:contacto/nuevo;volver=deuda)");
        const contact = modal(page, "Agregar contacto");
        await contact.getByLabel("Nombre").fill("Nueva Persona");
        await contact.getByTestId("submit").click();
        await expect(page).toHaveURL(/\/contactos\/deudas\(modal:deuda-personal\/nueva;persona=[0-9a-f-]{36}\)$/);
        await expect(modal(page, "Registrar deuda").getByLabel("Contacto", { exact: true })).toHaveText(
            /Nueva Persona/,
        );
    });

    test("desde la fila de un egreso abre el modal con el movimiento elegido sobre la cuenta", async ({
        page,
        request,
    }) => {
        const { user, people, accounts, nomina } = await personal(request, page);
        await people.createPerson("Sofía Ramírez");
        await accounts.addMovement(nomina.id, {
            type: "EXPENSE",
            amountInCents: 90_000,
            description: "Cena en el centro",
        });
        await open(page, user, `/cuentas/${nomina.id}`);
        await page
            .locator("zx-account-movement-row")
            .filter({ hasText: "Cena en el centro" })
            .getByTestId("register-debt")
            .click();
        await expect(page).toHaveURL(
            new RegExp(
                `/cuentas/${nomina.id}\\(modal:deuda-personal/nueva;origen=movimiento;movimiento=[0-9a-f-]{36};cuenta=${nomina.id}\\)$`,
            ),
        );
        await expect(modal(page, "Registrar deuda").getByTestId("chosen-movement")).toContainText("Cena en el centro");
    });

    test("el enlace anterior /contactos/deudas/nueva abre el modal con su consulta y recargar lo conserva", async ({
        page,
        request,
    }) => {
        const { user, people } = await personal(request, page);
        const sofia = await people.createPerson("Sofía Ramírez");
        await open(page, user, `/contactos/deudas/nueva?persona=${sofia.id}&origen=prestamo`);
        await expect(page).toHaveURL(
            `/contactos/deudas(modal:deuda-personal/nueva;persona=${sofia.id};origen=prestamo)`,
        );
        const form = modal(page, "Registrar deuda");
        await expect(form.getByLabel("Contacto", { exact: true })).toHaveValue(sofia.id);
        await expect(form.getByTestId("origin-prestamo")).toHaveAttribute("aria-checked", "true");
        await page.reload();
        await expect(modal(page, "Registrar deuda")).toBeVisible();
    });
});

test.describe("modales del hogar (ronda G): encadenado, foco y velo", () => {
    test("desde un modal de movimiento «Regístralo como deuda» lo sustituye por el de deuda con el foco en el primer campo", async ({
        page,
        request,
    }, info) => {
        test.skip(info.project.name === "mobile", "El mockup móvil del movimiento no trae la línea de deuda");
        const { user } = await personal(request, page);
        await open(page, user, "/movimientos/nuevo");
        await expect(modal(page, "Nuevo movimiento")).toBeVisible();
        await page.getByTestId("register-debt-link").click();
        await expect(page).toHaveURL("/movimientos(modal:deuda-personal/nueva;origen=gasto)");
        await expect(page.getByRole("dialog")).toHaveCount(1);
        const debt = modal(page, "Registrar deuda");
        await expect(debt).toBeVisible();
        await expect(debt.getByLabel("Contacto", { exact: true })).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("desde la fila de un egreso el modal de deuda abre con el foco limpio y Escape sin escribir no pide descartar", async ({
        page,
        request,
    }) => {
        const { user, people, accounts, nomina } = await personal(request, page);
        await people.createPerson("Sofía Ramírez");
        await accounts.addMovement(nomina.id, {
            type: "EXPENSE",
            amountInCents: 90_000,
            description: "Cena en el centro",
        });
        await open(page, user, `/cuentas/${nomina.id}`);
        await page
            .locator("zx-account-movement-row")
            .filter({ hasText: "Cena en el centro" })
            .getByTestId("register-debt")
            .click();
        const debt = modal(page, "Registrar deuda");
        await expect(debt).toBeVisible();
        await expect(debt.getByLabel("Contacto", { exact: true })).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("alertdialog")).toHaveCount(0);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/cuentas/${nomina.id}`);
    });

    test("al cerrar con Escape o con el velo el foco vuelve al disparador y el fondo se libera", async ({
        page,
        request,
    }) => {
        const { user, people } = await personal(request, page);
        await people.createPerson("Sofía Ramírez");
        await open(page, user, "/contactos");
        const trigger = page.getByTestId("add-person");
        await expect(trigger).toBeVisible();
        for (const close of ["Escape", "velo"]) {
            await trigger.evaluate((el) => {
                (el as HTMLElement).focus({ preventScroll: true });
            });
            await page.keyboard.press("Enter");
            await expect(modal(page, "Agregar contacto")).toBeVisible();
            await expect(page.locator("body > zx-root")).toHaveAttribute("aria-hidden", "true");
            if (close === "Escape") {
                await page.keyboard.press("Escape");
            } else {
                await page.mouse.click(4, 4);
            }
            await expect(page.getByRole("dialog")).toHaveCount(0);
            await expect(page).toHaveURL("/contactos");
            await expect(page.locator("body > zx-root")).not.toHaveAttribute("aria-hidden", "true");
            await expect(trigger).toBeFocused();
        }
    });
});

test.describe("modales del hogar (liquidación, deuda y contacto): hoja móvil y textos largos", () => {
    test("en móvil el formulario es una hoja inferior de alto adaptado y en escritorio un diálogo centrado", async ({
        page,
        request,
    }) => {
        const { user } = await personal(request, page);
        await open(page, user, "/contactos(modal:contacto/nuevo)");
        const dialog = modal(page, "Agregar contacto");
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
            expect(box.width).toBeLessThanOrEqual(32 * 16 + 1);
            expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(10);
        }
    });

    for (const dark of [false, true]) {
        test(`un nombre de 100 y un concepto de 200 caracteres no desbordan los modales de contacto y deuda en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            const { user, people } = await personal(request, page);
            const sofia = await people.createPerson("N".repeat(100));
            await useTheme(page, dark);
            await open(page, user, `/contactos/${sofia.id}/editar`);
            const edit = modal(page, "Editar contacto");
            await expect(edit.getByLabel("Nombre")).toHaveValue("N".repeat(100));
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            expect(await edit.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
            await page.goto(`/contactos/deudas/nueva?persona=${sofia.id}`);
            const debt = modal(page, "Registrar deuda");
            await expect(debt).toBeVisible();
            await debt.getByLabel("Concepto").fill("C".repeat(200));
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            expect(await debt.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
        });
    }
});

test.describe("modales del hogar: medidas", () => {
    // Medida x 1,05 con tres miembros; el tope del marco (100dvh - 2rem; 92 % en móvil) no se rebasa: a 412 px el gasto lo toca y su tope es el del marco.
    const CAPS: Partial<Record<string, Partial<Record<number, number>>>> = {
        "grupo-nuevo": { 412: 522, 768: 465, 1280: 465 },
        "grupo-editar": { 412: 522, 768: 465, 1280: 465 },
        "invitacion-nueva": { 412: 445, 768: 387, 1280: 387 },
        "gasto-iguales": { 412: 842, 768: 732, 1280: 732 },
        "gasto-personalizada": { 412: 842, 768: 778, 1280: 768 },
        "gasto-editar": { 412: 842, 768: 753, 1280: 753 },
    };

    test("MEDIDA alto de los modales a 412, 768 y 1280 px (con topes)", async ({ page, request }) => {
        test.setTimeout(240_000);
        const { ana, luis, group, categories, expenses, api } = await home(request, page);
        const rea = await register(request, "Rea Díaz");
        await api.addMember(group.id, rea, "MEMBER");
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
            ["grupo-editar", `/grupo/${group.id}/ajustes(modal:grupo/${group.id}/editar)`],
            ["invitacion-nueva", `/grupo/${group.id}/ajustes(modal:grupo/${group.id}/invitar)`],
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

// Medida x 1,05, nunca por encima del tope del marco (92 % en móvil; 100dvh - 2rem en escritorio).
const CAPS_G: Partial<Record<string, Partial<Record<number, number>>>> = {
    liquidacion: { 412: 654, 768: 597, 1280: 597 },
    "deuda-hogar": { 412: 842, 768: 832, 1280: 768 },
    "contacto-nuevo": { 412: 462, 768: 410, 1280: 410 },
    "contacto-editar": { 412: 487, 768: 450, 1280: 450 },
    "deuda-personal-gasto": { 412: 842, 768: 883, 1280: 768 },
    "deuda-personal-prestamo": { 412: 842, 768: 883, 1280: 768 },
    "deuda-personal-movimiento": { 412: 842, 768: 883, 1280: 768 },
};

test.describe("modales del hogar (ronda G): medidas", () => {
    test("MEDIDA alto de liquidación y deuda del hogar a 412, 768 y 1280 px (con topes)", async ({ page, request }) => {
        test.setTimeout(240_000);
        const s = await seedBalancesScenario(request, page);
        await signIn(page, s.luis);
        const urls = [
            ["liquidacion", `/liquidaciones(modal:liquidacion/nueva;de=${s.luis.id};a=${s.ana.id};monto=2500)`],
            ["deuda-hogar", "/deudas(modal:deuda-hogar/nueva)"],
        ] as const;
        const report: string[] = [];
        for (const width of [412, 768, 1280]) {
            await page.setViewportSize({ width, height: width === 1280 ? 800 : 915 });
            for (const [name, url] of urls) {
                await page.goto(url);
                const dialog = page.getByRole("dialog");
                await expect(dialog).toBeVisible();
                await page.waitForTimeout(700);
                const height = Math.round((await dialog.boundingBox())?.height ?? 0);
                report.push(`${name}@${String(width)}=${String(height)}`);
                const cap = CAPS_G[name]?.[width];
                if (cap !== undefined) {
                    expect(height, `${name} a ${String(width)} px`).toBeLessThanOrEqual(cap);
                }
            }
        }
        console.log(`MEDIDAS ${report.join(" | ")}`);
    });

    test("MEDIDA alto de contacto y deuda personal a 412, 768 y 1280 px (con topes)", async ({ page, request }) => {
        test.setTimeout(240_000);
        const { user, people, accounts, nomina } = await personal(request, page);
        const sofia = await people.createPerson("Sofía Ramírez", "sofia@example.com");
        await people.createPerson("Luis Prieto");
        await people.createPerson("Tía Marta", "marta@example.com");
        await accounts.create({ name: "Efectivo", type: "CASH" });
        await people.createDebt({
            contactId: sofia.id,
            concept: "Cena",
            amountInCents: 10_000,
            source: { type: "NEW_EXPENSE", accountId: nomina.id, spentInCents: 10_000, description: "Cena" },
        });
        await signIn(page, user);
        const urls = [
            ["contacto-nuevo", "/contactos(modal:contacto/nuevo)"],
            ["contacto-editar", `/contactos/${sofia.id}(modal:contacto/${sofia.id}/editar)`],
            ["deuda-personal-gasto", "/contactos/deudas(modal:deuda-personal/nueva)"],
            ["deuda-personal-prestamo", "/contactos/deudas(modal:deuda-personal/nueva;origen=prestamo)"],
            ["deuda-personal-movimiento", "/contactos/deudas(modal:deuda-personal/nueva;origen=movimiento)"],
        ] as const;
        const report: string[] = [];
        for (const width of [412, 768, 1280]) {
            await page.setViewportSize({ width, height: width === 1280 ? 800 : 915 });
            for (const [name, url] of urls) {
                await page.goto(url);
                const dialog = page.getByRole("dialog");
                await expect(dialog).toBeVisible();
                await page.waitForTimeout(700);
                const height = Math.round((await dialog.boundingBox())?.height ?? 0);
                report.push(`${name}@${String(width)}=${String(height)}`);
                const cap = CAPS_G[name]?.[width];
                if (cap !== undefined) {
                    expect(height, `${name} a ${String(width)} px`).toBeLessThanOrEqual(cap);
                }
            }
        }
        console.log(`MEDIDAS ${report.join(" | ")}`);
    });
});
