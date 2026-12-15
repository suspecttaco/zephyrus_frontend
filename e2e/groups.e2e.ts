import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { goToProfile, isDesktop, mockUnreadCount, signIn, signOut } from "./support/access";
import { contrast } from "./support/contrast";
import { expectTouchTarget } from "./support/geometry";
import { groupsApi, idOf } from "./support/groups";
import { newUser, registerViaApi, type TestUser } from "./support/users";

type Request = Parameters<typeof registerViaApi>[0];

async function register(request: Request, name: string): Promise<TestUser & { id: string }> {
    const user = await registerViaApi(request, newUser(name));
    return { ...user, id: await idOf(request, user) };
}

async function start(page: Page, request: Request) {
    const ana = await register(request, "Ana Gómez");
    const api = await groupsApi(request, ana);
    await mockUnreadCount(page, 0);
    return { ana, api };
}

async function open(page: Page, user: TestUser, url: string) {
    await signIn(page, user);
    await page.goto(url);
}

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const switcher = (page: Page) => page.getByRole("combobox", { name: "Hogar activo:" });
const dialog = (page: Page) => page.getByRole("alertdialog");
const suffix = (id: string) => id.slice(-4).toLowerCase();
const anonymous = (id: string) => `Miembro ·${suffix(id)}`;

async function useTheme(page: Page, dark: boolean) {
    await page.addInitScript(
        (theme) => {
            localStorage.setItem("zx.theme", theme);
        },
        dark ? "dark" : "light",
    );
}

test.describe("grupo familiar: lista y alta", () => {
    test("«Grupo familiar» aparece en el menú, abre la lista y queda activo", async ({ page, request }) => {
        const { ana } = await start(page, request);
        await signIn(page, ana);
        if (isDesktop(page)) {
            await page
                .getByRole("navigation", { name: "Navegación principal" })
                .getByRole("link", { name: "Grupo familiar" })
                .click();
        } else {
            await page.getByRole("button", { name: "Abrir menú de navegación" }).click();
            await page
                .getByRole("dialog", { name: "Menú de navegación" })
                .getByRole("link", { name: "Grupo familiar" })
                .click();
        }
        await expect(page).toHaveURL("/grupo");
        await expect(page).toHaveTitle("Grupo familiar · Zephyrus");
        await expect(page.getByRole("heading", { name: "Grupo familiar", level: 1 })).toBeVisible();
        await expect(page.getByText("Todavía no perteneces a ningún grupo")).toBeVisible();
        await expect(switcher(page)).toHaveCount(0);
    });

    test("crear un grupo lo muestra en el detalle, en la lista y en el selector, y lo deja activo", async ({
        page,
        request,
    }) => {
        const { ana } = await start(page, request);
        await open(page, ana, "/grupo");
        await page.getByRole("link", { name: "Nuevo grupo" }).first().click();
        await expect(page).toHaveURL("/grupo/nuevo");
        await page.getByLabel("Nombre").fill("Familia Gómez");
        await page.getByLabel("Descripción").fill("Gastos de la casa");
        await page.getByRole("button", { name: "Crear grupo" }).click();
        await expect(toast(page, "Grupo creado.")).toBeVisible();
        await expect(page).toHaveURL(/\/grupo\/[0-9a-f-]{36}$/);
        await expect(page.getByRole("heading", { name: "Familia Gómez", level: 1 })).toBeVisible();
        await expect(page.getByText("1 miembro", { exact: true })).toBeVisible();
        await expect(page.getByRole("article", { name: "Ana Gómez" })).toContainText("Tú");
        await expect(switcher(page)).toBeVisible();
        await expect(switcher(page).locator("option:checked")).toHaveText("Familia Gómez");
        await page.goto("/grupo");
        const card = page.getByRole("article", { name: "Familia Gómez" });
        await expect(card).toContainText("Activo");
        await expect(card).toContainText("Administrador");
        await expect(card).toContainText("1 miembro");
        await expect(card).toContainText("Gastos de la casa");
    });

    test("un nombre vacío no llama a la API y los nombres repetidos se aceptan", async ({ page, request }) => {
        const { ana, api } = await start(page, request);
        await api.create("Casa");
        await open(page, ana, "/grupo/nuevo");
        const calls: string[] = [];
        page.on("request", (req) => {
            if (req.method() === "POST" && req.url().endsWith("/grupohogares")) {
                calls.push(req.url());
            }
        });
        await page.getByRole("button", { name: "Crear grupo" }).click();
        await expect(page.getByText("Escribe el nombre del grupo.")).toBeVisible();
        expect(calls).toHaveLength(0);
        await page.getByLabel("Nombre").fill("Casa");
        await page.getByRole("button", { name: "Crear grupo" }).click();
        await expect(toast(page, "Grupo creado.")).toBeVisible();
        await page.goto("/grupo");
        await expect(page.getByRole("article", { name: "Casa" })).toHaveCount(2);
    });

    test("la guarda de salida avisa con datos sin enviar", async ({ page, request }) => {
        const { ana } = await start(page, request);
        await open(page, ana, "/grupo/nuevo");
        await page.getByLabel("Nombre").fill("Borrador");
        await page.getByRole("link", { name: "Cancelar" }).click();
        await expect(dialog(page).getByText("¿Descartar los cambios?")).toBeVisible();
        await dialog(page).getByRole("button", { name: "Seguir editando" }).click();
        await expect(page).toHaveURL("/grupo/nuevo");
    });
});

test.describe("grupo familiar: edición y baja", () => {
    test("editar el nombre y la descripción y borrar un grupo vacío (204)", async ({ page, request }) => {
        const { ana, api } = await start(page, request);
        const group = await api.create("Casa", "Vieja");
        await open(page, ana, `/grupo/${group.id}`);
        await page.getByRole("link", { name: "Editar" }).click();
        await expect(page).toHaveURL(`/grupo/${group.id}/editar`);
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(page.getByText("Cambia al menos un dato.")).toBeVisible();
        await page.getByLabel("Nombre").fill("Hogar");
        await page.getByLabel("Descripción").fill("");
        const patches: unknown[] = [];
        page.on("request", (req) => {
            if (req.method() === "PATCH") {
                patches.push(req.postDataJSON());
            }
        });
        await page.getByRole("button", { name: "Guardar cambios" }).click();
        await expect(toast(page, "Grupo actualizado.")).toBeVisible();
        await expect(page.getByRole("heading", { name: "Hogar", level: 1 })).toBeVisible();
        expect(patches).toEqual([{ name: "Hogar", description: null }]);
        await expect(switcher(page).locator("option:checked")).toHaveText("Hogar");

        await page.getByRole("button", { name: "Eliminar grupo" }).click();
        await expect(dialog(page).getByText("¿Eliminar Hogar?")).toBeVisible();
        await dialog(page).getByRole("button", { name: "Eliminar grupo" }).click();
        await expect(toast(page, "Grupo eliminado.")).toBeVisible();
        await expect(page).toHaveURL("/grupo");
        await expect(page.getByText("Todavía no perteneces a ningún grupo")).toBeVisible();
        await expect(switcher(page)).toHaveCount(0);
        expect(await api.status(group.id)).toBe(404);
    });
});

test.describe("grupo familiar: miembros", () => {
    test("agregar a Luis con el identificador del perfil, cambiar su rol y quitarlo", async ({
        page,
        request,
        context,
    }) => {
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        const { ana, api } = await start(page, request);
        const luis = await register(request, "Luis Pérez");
        const group = await api.create("Familia Gómez");

        await signIn(page, luis);
        await goToProfile(page);
        const identifier = page.getByTestId("profile-identifier");
        await expect(identifier.locator("code")).toHaveText(luis.id);
        await identifier.getByRole("button", { name: "Copiar" }).click();
        await expect(toast(page, "Identificador copiado.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(luis.id);
        await signOut(page, luis);
        await signIn(page, ana);

        await page.goto(`/grupo/${group.id}`);
        await page.getByRole("link", { name: "Agregar miembro" }).click();
        await page.getByLabel("Identificador de la persona").fill(luis.id);
        await expect(page.getByLabel("Rol", { exact: true })).toHaveValue("MEMBER");
        await page.getByRole("button", { name: "Agregar", exact: true }).click();
        await expect(toast(page, "La persona se agregó al grupo.")).toBeVisible();
        await expect(page).toHaveURL(`/grupo/${group.id}`);
        await expect(page.getByText("2 miembros", { exact: true })).toBeVisible();
        const row = page.getByRole("article", { name: anonymous(luis.id) });
        await expect(row).toBeVisible();

        await row.getByLabel(`Rol de ${anonymous(luis.id)}`).selectOption("READER");
        await expect(toast(page, `Ahora ${anonymous(luis.id)} es Lector.`)).toBeVisible();
        expect((await api.members(group.id)).find((member) => member.userId === luis.id)?.role).toBe("READER");

        await page.getByRole("button", { name: `Quitar a ${anonymous(luis.id)}` }).click();
        await expect(dialog(page).getByText(`¿Quitar a ${anonymous(luis.id)}?`)).toBeVisible();
        await dialog(page).getByRole("button", { name: "Quitar", exact: true }).click();
        await expect(toast(page, `${anonymous(luis.id)} salió del grupo.`)).toBeVisible();
        await expect(row).toHaveCount(0);
        await expect(page.getByText("1 miembro", { exact: true })).toBeVisible();
    });

    test("con movimiento reducido la fila quitada no queda retenida", async ({ page, request }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        const { ana, api } = await start(page, request);
        const luis = await register(request, "Luis Pérez");
        const group = await api.create("Familia Gómez");
        await api.addMember(group.id, luis.id);
        await open(page, ana, `/grupo/${group.id}`);
        await page.getByRole("button", { name: `Quitar a ${anonymous(luis.id)}` }).click();
        await dialog(page).getByRole("button", { name: "Quitar", exact: true }).click();
        await expect(page.getByRole("article", { name: anonymous(luis.id) })).toHaveCount(0);
        await expect(page.locator(".zx-item-out")).toHaveCount(0);
    });

    test("un 422 y un 409 se explican en el campo; también por API", async ({ page, request }) => {
        const { ana, api } = await start(page, request);
        const luis = await register(request, "Luis Pérez");
        const group = await api.create("Familia Gómez");
        await api.addMember(group.id, luis.id);
        expect((await api.tryAddMember(group.id, { userId: luis.id })).status).toBe(409);
        expect((await api.tryAddMember(group.id, { userId: randomUUID() })).status).toBe(422);

        await open(page, ana, `/grupo/${group.id}/miembros/nuevo`);
        await page.getByLabel("Identificador de la persona").fill(randomUUID());
        await page.getByRole("button", { name: "Agregar", exact: true }).click();
        await expect(page.getByText("No existe ninguna persona con ese identificador.")).toBeVisible();
        await page.getByLabel("Identificador de la persona").fill(luis.id);
        await page.getByRole("button", { name: "Agregar", exact: true }).click();
        await expect(page.getByText("Esa persona ya pertenece al grupo.")).toBeVisible();
        await page.getByLabel("Identificador de la persona").fill("abc");
        await page.getByRole("button", { name: "Agregar", exact: true }).click();
        await expect(
            page.getByText("Escribe el identificador completo, como aparece en el perfil de la persona."),
        ).toBeVisible();
    });

    test("el único administrador no tiene «Quitar» ni «Abandonar» y su selector solo ofrece «Administrador»", async ({
        page,
        request,
    }) => {
        const { ana, api } = await start(page, request);
        const luis = await register(request, "Luis Pérez");
        const group = await api.create("Familia Gómez");
        await api.addMember(group.id, luis.id);
        await open(page, ana, `/grupo/${group.id}`);
        await expect(page.getByRole("button", { name: "Abandonar grupo" })).toHaveCount(0);
        await expect(page.getByText("Nombra a otro administrador antes de salir, o elimina el grupo.")).toBeVisible();
        await expect(page.getByRole("button", { name: "Quitar a Ana Gómez" })).toHaveCount(0);
        await expect(page.getByRole("button", { name: `Quitar a ${anonymous(luis.id)}` })).toBeVisible();
        const own = page.getByRole("article", { name: "Ana Gómez" });
        await expect(own.locator("option")).toHaveText(["Administrador"]);
        await expect(own).toContainText("Nombra a otro administrador antes de cambiar este rol.");
    });

    test("un miembro abandona el grupo y este desaparece de su lista y de su selector", async ({ page, request }) => {
        const { api } = await start(page, request);
        const luis = await register(request, "Luis Pérez");
        const group = await api.create("Familia Gómez");
        await api.addMember(group.id, luis.id);
        await open(page, luis, `/grupo/${group.id}`);
        await expect(switcher(page)).toBeVisible();
        await expect(page.getByRole("button", { name: /^Quitar/ })).toHaveCount(0);
        await page.getByRole("button", { name: "Abandonar grupo" }).click();
        await expect(dialog(page).getByText("¿Abandonar Familia Gómez?")).toBeVisible();
        await dialog(page).getByRole("button", { name: "Abandonar grupo" }).click();
        await expect(toast(page, "Saliste del grupo.")).toBeVisible();
        await expect(page).toHaveURL("/grupo");
        await expect(page.getByText("Todavía no perteneces a ningún grupo")).toBeVisible();
        await expect(switcher(page)).toHaveCount(0);
        expect(await api.members(group.id)).toHaveLength(1);
    });
});

test.describe("grupo familiar: lector y autorización", () => {
    test("un lector no ve acciones de escritura, la URL directa lo devuelve al detalle y la API responde 403", async ({
        page,
        request,
    }) => {
        const { api } = await start(page, request);
        const luis = await register(request, "Luis Pérez");
        const group = await api.create("Familia Gómez");
        await api.addMember(group.id, luis.id, "READER");
        await open(page, luis, `/grupo/${group.id}`);
        await expect(page.getByRole("heading", { name: "Familia Gómez", level: 1 })).toBeVisible();
        await expect(page.getByRole("article")).toHaveCount(2);
        for (const name of ["Editar", "Agregar miembro", "Eliminar grupo"]) {
            await expect(page.getByRole("link", { name })).toHaveCount(0);
            await expect(page.getByRole("button", { name })).toHaveCount(0);
        }
        await expect(page.getByRole("combobox", { name: /^Rol de/ })).toHaveCount(0);
        await expect(page.getByRole("button", { name: /^Quitar/ })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Abandonar grupo" })).toBeVisible();

        await page.goto(`/grupo/${group.id}/editar`);
        await expect(page).toHaveURL(`/grupo/${group.id}`);
        await expect(toast(page, "Solo el administrador del grupo puede editarlo.")).toBeVisible();

        const luisApi = await groupsApi(request, luis);
        const patch = await luisApi.tryUpdate(group.id, { name: "Otro" });
        expect(patch.status).toBe(403);
        expect((await luisApi.tryAddMember(group.id, { userId: randomUUID() })).status).toBe(403);
    });

    test("un grupo ajeno, inexistente o con id mal formado muestra el mismo estado", async ({ page, request }) => {
        const { api } = await start(page, request);
        const luis = await register(request, "Luis Pérez");
        const group = await api.create("Familia Gómez");
        await mockUnreadCount(page, 0);
        await open(page, luis, `/grupo/${group.id}`);
        for (const id of [group.id, randomUUID(), "abc"]) {
            await page.goto(`/grupo/${id}`);
            await expect(page.getByText("No encontramos este grupo")).toBeVisible();
            await expect(page.getByRole("heading", { name: "Familia Gómez" })).toHaveCount(0);
        }
    });
});

test.describe("grupo familiar: hogar activo", () => {
    test("persiste tras recargar y cada usuario guarda el suyo", async ({ page, request }) => {
        const { ana, api } = await start(page, request);
        const first = await api.create("Alfa");
        const second = await api.create("Beta");
        await open(page, ana, "/grupo");
        await expect(switcher(page).locator("option:checked")).toHaveText("Alfa");
        await switcher(page).selectOption(second.id);
        await expect(switcher(page).locator("option:checked")).toHaveText("Beta");
        await page.reload();
        await expect(switcher(page).locator("option:checked")).toHaveText("Beta");
        await expect(page.getByRole("article", { name: "Beta" })).toContainText("Activo");
        await expect(page.getByRole("article", { name: "Alfa" })).not.toContainText("Activo");
        await page
            .getByRole("article", { name: "Alfa" })
            .getByRole("button", { name: /^Hacer activo/ })
            .click();
        await expect(switcher(page).locator("option:checked")).toHaveText("Alfa");
        expect(first.id).not.toBe(second.id);
    });

    test("en móvil el selector recibe el toque y no tapa el menú ni la campana a 360 px", async ({ page, request }) => {
        test.skip(isDesktop(page), "solo móvil");
        const { ana, api } = await start(page, request);
        await api.create("Alfa");
        const second = await api.create("Beta");
        await page.setViewportSize({ width: 360, height: 740 });
        await open(page, ana, "/grupo");
        const control = switcher(page);
        await expect(control).toBeVisible();
        const box = await control.boundingBox();
        expect(box).not.toBeNull();
        const hit = await page.evaluate(
            ({ x, y }) => {
                const element = document.elementFromPoint(x, y);
                return element?.tagName ?? null;
            },
            { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 },
        );
        expect(hit).toBe("SELECT");
        await expectTouchTarget(control, { axis: "height" });
        const menu = await page.getByRole("button", { name: "Abrir menú de navegación" }).boundingBox();
        const bell = await page.getByRole("button", { name: /^Notificaciones/ }).boundingBox();
        expect((menu?.x ?? 0) + (menu?.width ?? 0)).toBeLessThanOrEqual(box?.x ?? 0);
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(bell?.x ?? 0);
        await control.selectOption(second.id);
        await expect(control.locator("option:checked")).toHaveText("Beta");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("en escritorio muestra la etiqueta «Hogar activo:» junto al selector", async ({ page, request }) => {
        test.skip(!isDesktop(page), "solo escritorio");
        const { ana, api } = await start(page, request);
        await api.create("Alfa");
        await open(page, ana, "/grupo");
        await expect(page.locator("label", { hasText: "Hogar activo:" })).toBeVisible();
        await expectTouchTarget(switcher(page), { axis: "height" });
    });
});

test.describe("grupo familiar: aspecto", () => {
    for (const dark of [false, true]) {
        test(`la lista, el detalle y los formularios no desbordan y cumplen 44 px y contraste en tema ${dark ? "oscuro" : "claro"}`, async ({
            page,
            request,
        }) => {
            const { ana, api } = await start(page, request);
            const luis = await register(request, "Luis Pérez");
            const long = "N".repeat(200);
            const group = await api.create(long, "Gastos de la casa");
            await api.addMember(group.id, luis.id, "READER");
            await useTheme(page, dark);
            await open(page, ana, "/grupo");
            const card = page.getByRole("article").first();
            await expect(card).toContainText("Administrador");
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            const surface = await card.evaluate((el) => getComputedStyle(el).backgroundColor);
            const name = await card.locator("h2").evaluate((el) => getComputedStyle(el).color);
            expect(contrast(name, surface)).toBeGreaterThanOrEqual(4.5);
            const pill = await card
                .locator("zx-badge")
                .first()
                .evaluate((el) => ({
                    color: getComputedStyle(el).color,
                    background: getComputedStyle(el).backgroundColor,
                }));
            expect(contrast(pill.color, pill.background)).toBeGreaterThanOrEqual(4.5);
            await expectTouchTarget(card.getByRole("link", { name: /^Ver detalle/ }), { axis: "height" });

            await page.goto(`/grupo/${group.id}`);
            await expect(page.getByRole("article", { name: "Ana Gómez" })).toBeVisible();
            expect(await overflow(page)).toBeLessThanOrEqual(0);
            for (const control of [
                page.getByRole("link", { name: "Editar" }),
                page.getByRole("link", { name: "Agregar miembro" }),
                page.getByRole("button", { name: "Eliminar grupo" }),
                page.getByRole("button", { name: `Quitar a ${anonymous(luis.id)}` }),
                page.getByRole("combobox", { name: `Rol de ${anonymous(luis.id)}` }),
            ]) {
                await expectTouchTarget(control, { axis: "height" });
            }
            const rowSurface = await page
                .getByRole("article", { name: "Ana Gómez" })
                .evaluate((el) => getComputedStyle(el).backgroundColor);
            const rowName = await page
                .getByRole("article", { name: "Ana Gómez" })
                .locator("p")
                .first()
                .evaluate((el) => getComputedStyle(el).color);
            expect(contrast(rowName, rowSurface)).toBeGreaterThanOrEqual(4.5);

            for (const url of ["/grupo/nuevo", `/grupo/${group.id}/editar`, `/grupo/${group.id}/miembros/nuevo`]) {
                await page.goto(url);
                await expect(page.getByRole("button").last()).toBeVisible();
                expect(await overflow(page)).toBeLessThanOrEqual(0);
            }
        });
    }
});
