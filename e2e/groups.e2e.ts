import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { goToNav, goToProfile, isDesktop, mockUnreadCount, openMoreSheet, signIn, signOut } from "./support/access";
import { contrast } from "./support/contrast";
import { controlMin, expectTouchTarget } from "./support/geometry";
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
const selectors = (page: Page) => page.getByRole("combobox", { name: "Hogar activo:" });
const dialog = (page: Page) => page.getByRole("alertdialog");
const modal = (page: Page, name: string) => page.getByRole("dialog", { name });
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
        await goToNav(page, "Grupo familiar");
        await expect(page).toHaveURL("/grupo");
        await expect(page).toHaveTitle("Grupo familiar · Zephyrus");
        await expect(page.getByRole("heading", { name: "Grupo familiar", level: 1 })).toBeVisible();
        await expect(page.getByText("Todavía no perteneces a ningún grupo")).toBeVisible();
        await expect(selectors(page)).toHaveCount(0);
    });

    test("crear un grupo lo muestra en el detalle y en la lista y lo deja como hogar activo", async ({
        page,
        request,
    }) => {
        const { ana } = await start(page, request);
        await open(page, ana, "/grupo");
        await page.getByRole("link", { name: "Nuevo grupo" }).first().click();
        await expect(page).toHaveURL("/grupo(modal:grupo/nuevo)");
        await expect(modal(page, "Nuevo grupo")).toBeVisible();
        await page.getByLabel("Nombre").fill("Familia Gómez");
        await page.getByLabel("Descripción").fill("Gastos de la casa");
        await page.getByRole("button", { name: "Crear grupo" }).click();
        await expect(toast(page, "Grupo creado.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL("/grupo");
        const card = page.getByRole("article", { name: "Familia Gómez" });
        await expect(card).toContainText("Activo");
        await expect(card).toContainText("Administrador");
        await expect(card).toContainText("· 1 miembro");
        await expect(card).not.toContainText("Gastos de la casa");
        await card.getByRole("link", { name: /^Ver detalle/ }).click();
        await expect(page).toHaveURL(/\/grupo\/[0-9a-f-]{36}$/);
        await expect(page.getByRole("heading", { name: "Familia Gómez", level: 1 })).toBeVisible();
        await expect(page.getByText("1 miembro", { exact: true })).toBeVisible();
        await expect(page.getByRole("article", { name: "Ana Gómez" })).toContainText("Tú");
        await expect(page.getByTestId("group-header")).toContainText("Activo");
    });

    test("un nombre vacío no llama a la API y los nombres repetidos se aceptan", async ({ page, request }) => {
        const { ana, api } = await start(page, request);
        await api.create("Casa");
        await open(page, ana, "/grupo");
        await page.getByRole("link", { name: "Nuevo grupo" }).first().click();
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
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByRole("article", { name: "Casa" })).toHaveCount(2);
    });

    test("la guarda de salida avisa con datos sin enviar", async ({ page, request }) => {
        const { ana } = await start(page, request);
        await open(page, ana, "/grupo/nuevo");
        await expect(page).toHaveURL("/grupo(modal:grupo/nuevo)");
        await page.getByLabel("Nombre").fill("Borrador");
        await page.getByRole("button", { name: "Cancelar" }).click();
        await expect(dialog(page).getByText("¿Descartar los cambios?")).toBeVisible();
        await dialog(page).getByRole("button", { name: "Seguir editando" }).click();
        await expect(page).toHaveURL("/grupo(modal:grupo/nuevo)");
        await expect(page.getByLabel("Nombre")).toHaveValue("Borrador");
    });
});

test.describe("grupo familiar: edición y baja", () => {
    test("editar el nombre y la descripción y borrar un grupo vacío (204)", async ({ page, request }) => {
        const { ana, api } = await start(page, request);
        const group = await api.create("Casa", "Vieja");
        await open(page, ana, `/grupo/${group.id}`);
        await page.getByRole("link", { name: "Editar" }).click();
        await expect(page).toHaveURL(`/grupo/${group.id}(modal:grupo/${group.id}/editar)`);
        await expect(modal(page, "Editar grupo")).toBeVisible();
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
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByRole("heading", { name: "Hogar", level: 1 })).toBeVisible();
        expect(patches).toEqual([{ name: "Hogar", description: null }]);

        await page.getByRole("button", { name: "Eliminar grupo" }).click();
        await expect(dialog(page).getByText("¿Eliminar Hogar?")).toBeVisible();
        await dialog(page).getByRole("button", { name: "Eliminar grupo" }).click();
        await expect(toast(page, "Grupo eliminado.")).toBeVisible();
        await expect(page).toHaveURL("/grupo");
        await expect(page.getByText("Todavía no perteneces a ningún grupo")).toBeVisible();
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
        await expect(modal(page, "Agregar miembro")).toBeVisible();
        await page.getByLabel("Identificador de la persona").fill(luis.id);
        await expect(page.getByLabel("Rol", { exact: true })).toHaveValue("MEMBER");
        await page.getByRole("button", { name: "Agregar", exact: true }).click();
        await expect(toast(page, "La persona se agregó al grupo.")).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);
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

    test("un miembro abandona el grupo y este desaparece de su lista", async ({ page, request }) => {
        const { api } = await start(page, request);
        const luis = await register(request, "Luis Pérez");
        const group = await api.create("Familia Gómez");
        await api.addMember(group.id, luis.id);
        await open(page, luis, `/grupo/${group.id}`);
        await expect(page.getByRole("button", { name: /^Quitar/ })).toHaveCount(0);
        await page.getByRole("button", { name: "Abandonar grupo" }).click();
        await expect(dialog(page).getByText("¿Abandonar Familia Gómez?")).toBeVisible();
        await dialog(page).getByRole("button", { name: "Abandonar grupo" }).click();
        await expect(toast(page, "Saliste del grupo.")).toBeVisible();
        await expect(page).toHaveURL("/grupo");
        await expect(page.getByText("Todavía no perteneces a ningún grupo")).toBeVisible();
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
        await expect(page).toHaveURL(`/grupo/${group.id}(modal:grupo/${group.id}/editar)`);
        const blocked = modal(page, "Editar grupo");
        await expect(blocked).toContainText("No puedes editar este grupo");
        await expect(blocked).toContainText("Solo el administrador del grupo puede editarlo.");
        await expect(blocked.getByLabel("Nombre")).toHaveCount(0);
        await blocked.getByRole("button", { name: "Cerrar" }).first().click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page).toHaveURL(`/grupo/${group.id}`);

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
    const groupCard = (page: Page, name: string) => page.getByRole("article", { name, exact: true });

    test("«Ver detalle» cambia el hogar activo con aviso, persiste tras recargar y ya no hay «Hacer activo»", async ({
        page,
        request,
    }) => {
        const { ana, api } = await start(page, request);
        await api.create("Alfa");
        const second = await api.create("Beta");
        await open(page, ana, "/grupo");
        await expect(groupCard(page, "Alfa")).toContainText("Activo");
        await expect(groupCard(page, "Beta")).not.toContainText("Activo");
        await expect(page.getByRole("button", { name: /Hacer activo/ })).toHaveCount(0);
        await groupCard(page, "Beta")
            .getByRole("link", { name: /^Ver detalle/ })
            .click();
        await expect(page).toHaveURL(`/grupo/${second.id}`);
        await expect(toast(page, "Hogar activo: Beta")).toBeVisible();
        await expect(page.getByTestId("group-header")).toContainText("Activo");
        await page.goto("/grupo");
        await expect(groupCard(page, "Beta")).toContainText("Activo");
        await expect(groupCard(page, "Alfa")).not.toContainText("Activo");
        await page.reload();
        await expect(groupCard(page, "Beta")).toContainText("Activo");
    });

    test("«Ver detalle» del grupo que ya es el activo no avisa", async ({ page, request }) => {
        const { ana, api } = await start(page, request);
        await api.create("Alfa");
        await open(page, ana, "/grupo");
        await groupCard(page, "Alfa")
            .getByRole("link", { name: /^Ver detalle/ })
            .click();
        await expect(page.getByRole("heading", { name: "Alfa", level: 1 })).toBeVisible();
        await expect(toast(page, /Hogar activo/)).toHaveCount(0);
    });

    test("abrir un enlace de sección del detalle activa ese hogar y avisa", async ({ page, request }) => {
        const { ana, api } = await start(page, request);
        await api.create("Alfa");
        const second = await api.create("Beta");
        await open(page, ana, `/grupo/${second.id}`);
        await expect(page.getByTestId("group-header")).not.toContainText("Activo");
        await page.getByRole("link", { name: "Ver gastos del grupo", exact: true }).click();
        await expect(page).toHaveURL("/gastos-grupo");
        await expect(toast(page, "Hogar activo: Beta")).toBeVisible();
        await expect(page.getByTestId("expenses-kicker")).toHaveText("Hogar · Beta");
    });

    test("ninguna vista del hogar queda sin hogar activo aunque no se abra ningún grupo", async ({ page, request }) => {
        const { ana, api } = await start(page, request);
        await api.create("Alfa");
        await api.create("Beta");
        await signIn(page, ana);
        await page.goto("/gastos-grupo");
        await expect(page.getByTestId("expenses-kicker")).toHaveText("Hogar · Alfa");
        await expect(page.getByText("Todavía no tienes un hogar")).toHaveCount(0);
        await page.goto("/balances");
        await expect(page.getByTestId("help")).toContainText("Alfa");
        await page.goto("/liquidaciones");
        await expect(page.getByTestId("settlements-kicker")).toHaveText("Hogar · Alfa");
    });

    test("en la cabecera de escritorio y en la hoja «Más» ya no hay selector de hogar", async ({ page, request }) => {
        const { ana, api } = await start(page, request);
        await api.create("Alfa");
        await api.create("Beta");
        await open(page, ana, "/grupo");
        await expect(page.getByRole("article", { name: "Alfa" })).toBeVisible();
        await expect(selectors(page)).toHaveCount(0);
        await expect(page.locator("header").getByRole("combobox")).toHaveCount(0);
        if (!isDesktop(page)) {
            const sheet = await openMoreSheet(page);
            await expect(sheet.getByRole("combobox")).toHaveCount(0);
            await expect(sheet.locator("label", { hasText: "Hogar activo:" })).toHaveCount(0);
            await page.keyboard.press("Escape");
        }
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});

test.describe("grupo familiar: móvil y escritorio", () => {
    test("la cabecera calca el mockup: «Nuevo grupo» en la tarjeta de escritorio y en la barra del shell en móvil", async ({
        page,
        request,
    }) => {
        const { ana, api } = await start(page, request);
        await api.create("Alfa");
        await open(page, ana, "/grupo");
        const create = page.getByRole("link", { name: "Nuevo grupo" });
        await expect(create).toHaveCount(1);
        if (isDesktop(page)) {
            await expect(page.getByTestId("groups-opening").getByTestId("new-group")).toBeVisible();
            await expect(page.getByRole("region", { name: "Secciones del hogar" })).toBeHidden();
        } else {
            await expect(page.getByTestId("header-action")).toHaveText(/Nuevo grupo/);
            await expect(page.getByTestId("header-context-title")).toHaveText("Hogar");
            const chips = page.getByRole("region", { name: "Secciones del hogar" }).getByRole("link");
            await expect(chips).toHaveText([/Gastos del grupo$/, /Balances$/, /Liquidaciones$/]);
            for (const chip of await chips.all()) {
                await expectTouchTarget(chip, { axis: "height" });
            }
        }
        await expect(page.getByRole("heading", { name: "Grupo familiar", level: 1 })).toBeVisible();
    });

    test("el detalle en móvil trae «Miembro» en la barra del shell y los enlaces de sección bajo la tarjeta", async ({
        page,
        request,
    }) => {
        test.skip(isDesktop(page), "solo móvil");
        const { ana, api } = await start(page, request);
        const group = await api.create("Alfa");
        await open(page, ana, `/grupo/${group.id}`);
        await expect(page.getByTestId("header-context-title")).toHaveText("Alfa");
        await expect(page.getByTestId("header-action")).toHaveText(/Miembro/);
        await page.getByTestId("header-action").click();
        await expect(page).toHaveURL(`/grupo/${group.id}(modal:grupo/${group.id}/miembros/nuevo)`);
        await expect(modal(page, "Agregar miembro")).toBeVisible();
        await page.goBack();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        const card = page.getByTestId("group-header");
        const sections = page.getByRole("region", { name: "Secciones del grupo" });
        await expect(sections).toBeVisible();
        const cardBox = await card.boundingBox();
        const sectionsBox = await sections.boundingBox();
        expect((sectionsBox?.y ?? 0) >= (cardBox?.y ?? 0) + (cardBox?.height ?? 0)).toBe(true);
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
                .locator("zx-group-chip")
                .first()
                .evaluate((el) => ({
                    color: getComputedStyle(el).color,
                    background: getComputedStyle(el).backgroundColor,
                }));
            expect(contrast(pill.color, pill.background)).toBeGreaterThanOrEqual(4.5);
            await expectTouchTarget(card.getByRole("link", { name: /^Ver detalle/ }), {
                axis: "height",
                minimum: controlMin(test.info().project.name),
            });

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
                .locator("span.text-title-md")
                .first()
                .evaluate((el) => getComputedStyle(el).color);
            expect(contrast(rowName, rowSurface)).toBeGreaterThanOrEqual(4.5);

            for (const url of ["/grupo/nuevo", `/grupo/${group.id}/editar`, `/grupo/${group.id}/miembros/nuevo`]) {
                await page.goto(url);
                await expect(page.getByRole("dialog")).toBeVisible();
                expect(await overflow(page)).toBeLessThanOrEqual(0);
            }
        });
    }
});
