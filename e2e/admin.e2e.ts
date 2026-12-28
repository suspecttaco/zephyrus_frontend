import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { isDesktop, mockUnreadCount, navLink, openMoreSheet, signIn } from "./support/access";
import {
    TARGET_ID,
    actAsSystemAdmin,
    backend,
    demoteSession,
    manyUsers,
    mockAdminApi,
    simUser,
    threeAudits,
    threeUsers,
    type AdminBackend,
    type SimUser,
} from "./support/admin";
import { expectTouchTarget } from "./support/geometry";
import { idOf } from "./support/groups";
import { loginViaApi, registerViaApi, type TestUser } from "./support/users";

const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const userRows = (page: Page) => page.getByTestId("user-row");
const auditRows = (page: Page) => page.getByTestId("audit-row");
const rowOf = (page: Page, name: string) => userRows(page).filter({ hasText: name });

interface Session {
    user: TestUser;
    me: SimUser;
    state: AdminBackend;
}

async function adminSession(
    page: Page,
    request: APIRequestContext,
    build: (me: SimUser) => Pick<AdminBackend, "users"> & Partial<Pick<AdminBackend, "audits">> = (me) => ({
        users: threeUsers(me),
    }),
): Promise<Session> {
    const user = await registerViaApi(request);
    const id = await idOf(request, user);
    const me = simUser({
        id,
        email: user.email,
        name: user.name,
        role: "SYSTEM_ADMIN",
        createdAt: "2026-12-10T18:00:00.000Z",
    });
    const built = build(me);
    const state = backend(built.users, built.audits ?? threeAudits(id));
    await actAsSystemAdmin(page);
    await mockAdminApi(page, state);
    await mockUnreadCount(page, 0);
    await signIn(page, user);
    return { user, me, state };
}

const lastRead = (list: URLSearchParams[]) => list.at(-1);

test.describe("R1, R7: sin ser administrador (backend real)", () => {
    test("un miembro que abre /administracion/usuarios recibe el aviso, vuelve al inicio y no pide datos", async ({
        page,
        request,
    }) => {
        const user = await registerViaApi(request);
        await mockUnreadCount(page, 0);
        await signIn(page, user);
        const calls: string[] = [];
        page.on("request", (candidate) => calls.push(candidate.url()));
        await page.goto("/administracion/usuarios");
        await expect(page.getByText("Esta sección es solo para el administrador del sistema.")).toBeVisible();
        await expect(page).toHaveURL(/\/$/);
        expect(
            calls.filter((url) => /\/api\/v1\/(usuarios|bitacora)/.test(url) && !url.endsWith("/preferencias")),
        ).toEqual([]);
    });

    test("el menú de un miembro real no lista «Administración»", async ({ page, request }) => {
        const user = await registerViaApi(request);
        await mockUnreadCount(page, 0);
        await signIn(page, user);
        await expect(await navLink(page, "Inicio")).toBeVisible();
        if (isDesktop(page)) {
            await page.getByRole("button", { name: /^Menú de cuenta de / }).click();
            await expect(
                page
                    .getByRole("dialog", { name: "Menú de cuenta" })
                    .getByRole("link", { name: "Mi perfil y preferencias" }),
            ).toBeVisible();
            await expect(page.getByRole("link", { name: "Administración" })).toHaveCount(0);
        } else {
            const sheet = await openMoreSheet(page);
            await expect(sheet.getByRole("link", { name: "Perfil", exact: true })).toBeVisible();
            await expect(sheet.getByRole("link", { name: "Administración" })).toHaveCount(0);
        }
    });

    test("el servidor real responde 403 a un miembro en /usuarios y /bitacora", async ({ request }) => {
        const user = await registerViaApi(request);
        const headers = { Authorization: `Bearer ${await loginViaApi(request, user)}` };
        expect((await request.get("/api/v1/usuarios", { headers })).status()).toBe(403);
        expect((await request.get("/api/v1/bitacora", { headers })).status()).toBe(403);
    });
});

test.describe("R1, R2: marco y menú (administrador simulado)", () => {
    test("el menú lista «Administración» y queda activo en las dos pestañas", async ({ page, request }) => {
        await adminSession(page, request);
        const check = async (link: ReturnType<Page["getByRole"]>) => {
            await expect(link).toHaveAttribute("aria-current", "page");
        };
        await page.goto("/administracion");
        await expect(page).toHaveURL(/\/administracion\/usuarios$/);
        await check(await navLink(page, "Administración"));
        if (isDesktop(page)) {
            await page.keyboard.press("Escape");
            await page.getByRole("tab", { name: "Bitácora" }).click();
            await expect(page).toHaveURL(/\/administracion\/auditoria$/);
            await check(await navLink(page, "Administración"));
        }
    });

    test("título, subtítulo, aviso de privacidad, cuatro pestañas y el foco en el título", async ({
        page,
        request,
    }) => {
        await adminSession(page, request);
        await page.goto("/administracion/usuarios");
        const title = page.getByRole("heading", { name: "Administración", level: 1 });
        await expect(title).toBeVisible();
        await expect(title).toBeFocused();
        await expect(page).toHaveTitle("Usuarios · Administración · Zaldeo");
        await expect(
            page.getByText(
                "Gestión de usuarios, roles globales, soporte de cuentas, bitácora de auditoría y comentarios.",
            ),
        ).toBeVisible();
        await expect(page.getByTestId("privacy-note")).toContainText(
            "El administrador del sistema no ve las cuentas, los movimientos ni los contactos privados de otras personas, ni los hogares de los que no es miembro.",
        );
        await expect(page.getByRole("tab")).toHaveText(["Usuarios", "Bitácora", "Comentarios", "Soporte"]);
        await page.getByRole("tab", { name: "Bitácora" }).click();
        await expect(page).toHaveTitle("Bitácora · Administración · Zaldeo");
        await expect(page.getByRole("tab", { name: "Bitácora" })).toHaveAttribute("aria-selected", "true");
    });
});

test.describe("R3, R4: usuarios", () => {
    test("45 usuarios: tres páginas, «Tú» en la propia fila y el orden por nombre reinicia la página", async ({
        page,
        request,
    }) => {
        const { state } = await adminSession(page, request, (me) => ({ users: manyUsers(me, 45) }));
        await page.goto("/administracion/usuarios");
        await expect(userRows(page)).toHaveCount(20);
        await expect(page.getByTestId("users-total")).toHaveText("45 usuarios");
        await expect(page.getByTestId("self-badge")).toHaveCount(1);
        await expect(userRows(page).first()).toContainText("Administrador del sistema");
        if (isDesktop(page)) {
            await expect(page.getByTestId("users-table")).toBeVisible();
            await expect(page.getByRole("columnheader")).toHaveText(["Nombre", "Correo", "Rol", "Alta", "Acciones"]);
        } else {
            await expect(page.getByTestId("users-cards")).toBeVisible();
        }
        await page.getByRole("button", { name: "Siguiente" }).click();
        await expect(page).toHaveURL(/pagina=2/);
        await expect(userRows(page)).toHaveCount(20);
        await expect.poll(() => lastRead(state.reads.users)?.get("page")).toBe("2");
        await page.getByRole("radio", { name: "Nombre" }).click();
        await expect(page).toHaveURL(/orden=nombre/);
        await expect(page).not.toHaveURL(/pagina=/);
        await expect.poll(() => lastRead(state.reads.users)?.get("sortBy")).toBe("name");
        expect(lastRead(state.reads.users)?.get("order")).toBe("asc");
        expect(lastRead(state.reads.users)?.get("page")).toBe("1");
        await expect(page.getByTestId("search-note")).toHaveText(
            "Usa el orden y las páginas para encontrar a una persona.",
        );
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
});

test.describe("R5, R6: cambio de rol", () => {
    test("promover a una persona pide confirmar, envía un solo PATCH y actualiza la fila", async ({
        page,
        request,
    }) => {
        const { state } = await adminSession(page, request);
        await page.goto("/administracion/usuarios");
        await page.getByRole("button", { name: "Cambiar rol de Luis Prueba" }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toContainText("luis@example.com");
        const save = dialog.getByRole("button", { name: "Guardar rol" });
        await expect(save).toBeDisabled();
        await dialog.getByLabel("Nuevo rol").selectOption("SYSTEM_ADMIN");
        await expect(dialog.getByTestId("role-warning")).toContainText(
            "Podrá ver la bitácora, cambiar roles y gestionar categorías. No entrará en hogares de los que no sea miembro.",
        );
        await expect(save).toBeDisabled();
        await dialog.getByText(/Entiendo que Luis Prueba tendrá/).click();
        await expect(save).toBeEnabled();
        await save.click();
        await expect(dialog).toHaveCount(0);
        expect(state.patches).toEqual([{ id: TARGET_ID, body: { role: "SYSTEM_ADMIN" } }]);
        await expect(rowOf(page, "Luis Prueba")).toContainText("Administrador del sistema");
        await expect(page.getByText("Luis Prueba ahora es Administrador del sistema.")).toBeVisible();
        await expect(page.getByRole("button", { name: "Cambiar rol de Luis Prueba" })).toBeFocused();
    });

    test("un 409 muestra el texto con el diálogo abierto y un 404 avisa, cierra y recarga", async ({
        page,
        request,
    }) => {
        const { state } = await adminSession(page, request);
        await page.goto("/administracion/usuarios");
        state.patchStatus[TARGET_ID] = 409;
        await page.getByRole("button", { name: "Cambiar rol de Luis Prueba" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("Nuevo rol").selectOption("READER");
        await dialog.getByRole("button", { name: "Guardar rol" }).click();
        await expect(dialog.getByTestId("role-error")).toContainText(
            "No se pudo cambiar el rol. No puedes cambiar el tuyo, degradar al último administrador del sistema ni pasar a Lector a quien es el único administrador de un hogar: antes debe nombrarse a otra persona en ese hogar.",
        );
        state.patchStatus[TARGET_ID] = 404;
        const reads = state.reads.users.length;
        await dialog.getByRole("button", { name: "Guardar rol" }).click();
        await expect(page.getByText("Esa persona ya no existe.")).toBeVisible();
        await expect(dialog).toHaveCount(0);
        await expect.poll(() => state.reads.users.length).toBeGreaterThan(reads);
    });

    test("la fila propia tiene «Cambiar rol» deshabilitado con su leyenda", async ({ page, request }) => {
        const { me } = await adminSession(page, request);
        await page.goto("/administracion/usuarios");
        const button = page.getByRole("button", { name: `Cambiar rol de ${me.name}` });
        await expect(button).toBeDisabled();
        await expect(rowOf(page, me.name)).toContainText("No puedes cambiar tu propio rol.");
    });
});

test.describe("R7: degradación a mitad de sesión", () => {
    test("un 403 con el rol ya degradado avisa, vuelve al inicio y retira el ítem del menú", async ({
        page,
        request,
    }) => {
        const { state } = await adminSession(page, request);
        await page.goto("/administracion/usuarios");
        await expect(userRows(page)).toHaveCount(3);
        await demoteSession(page, state);
        await page.getByRole("button", { name: "Actualizar" }).click();
        await expect(page.getByText("Tu rol cambió y ya no tienes acceso a esta sección.")).toBeVisible();
        await expect(page).toHaveURL(/\/$/);
        if (isDesktop(page)) {
            await page.getByRole("button", { name: /^Menú de cuenta de / }).click();
            await expect(page.getByRole("link", { name: "Administración" })).toHaveCount(0);
        }
    });
});

test.describe("R8, R11, R12: bitácora", () => {
    test("tres entradas del contrato real: frases, quién, resultado con texto, IP y orden", async ({
        page,
        request,
    }) => {
        const { state, me } = await adminSession(page, request);
        await page.goto("/administracion/auditoria");
        await expect(auditRows(page)).toHaveCount(3);
        await expect(auditRows(page).nth(0)).toContainText("Cambió el rol de un usuario");
        await expect(auditRows(page).nth(0)).toContainText(me.name);
        await expect(auditRows(page).nth(0)).toContainText("Correcto");
        await expect(auditRows(page).nth(0)).toContainText(`${me.name} · Usuario`);
        await expect(auditRows(page).nth(1)).toContainText("Acceso denegado");
        await expect(auditRows(page).nth(1)).toContainText("Denegado");
        await expect(auditRows(page).nth(2)).toContainText("Inicio de sesión fallido");
        await expect(auditRows(page).nth(2)).toContainText("Sin identificar");
        expect(lastRead(state.reads.audit)?.get("sortBy")).toBe("sequence");
        expect(lastRead(state.reads.audit)?.get("order")).toBe("desc");
        await page.getByTestId("order-toggle").click();
        await expect(page).toHaveURL(/orden=antiguas/);
        await expect(auditRows(page).nth(0)).toContainText("Inicio de sesión fallido");
        expect(lastRead(state.reads.audit)?.get("order")).toBe("asc");
    });

    test("la fila enfocada con teclado dibuja un contorno visible", async ({ page, request }) => {
        await adminSession(page, request);
        await page.goto("/administracion/auditoria");
        await expect(auditRows(page)).toHaveCount(3);
        const row = auditRows(page).nth(0);
        await expect(row).toHaveCSS("outline-style", "none");
        await page.keyboard.press("Tab");
        await row.getByTestId("open-detail").focus();
        await expect(row).toHaveCSS("outline-style", "solid");
        await expect(row).toHaveCSS("outline-width", "2px");
    });

    test("una acción desconocida se muestra con su código entre comillas", async ({ page, request }) => {
        await adminSession(page, request, (me) => ({
            users: threeUsers(me),
            audits: [
                { ...threeAudits(me.id)[0], action: "nueva.accion", entity: "galaxia", before: null, after: null },
            ],
        }));
        await page.goto("/administracion/auditoria");
        await expect(auditRows(page)).toHaveCount(1);
        await expect(auditRows(page)).toContainText("«nueva.accion»");
    });

    test("un 500 y un 429 muestran el texto del catálogo con «Reintentar» y se recuperan", async ({
        page,
        request,
    }) => {
        const { state } = await adminSession(page, request);
        state.failAudit = 500;
        await page.goto("/administracion/auditoria");
        await expect(page.getByText("Algo salió mal de nuestro lado. Inténtalo más tarde.")).toBeVisible();
        await expect(page.getByText("backend text in english")).toHaveCount(0);
        state.failAudit = 429;
        await page.getByRole("button", { name: "Reintentar" }).click();
        await expect(page.getByText(/Demasiados intentos/)).toBeVisible();
        state.failAudit = null;
        await page.getByRole("button", { name: "Reintentar" }).click();
        await expect(auditRows(page)).toHaveCount(3);
    });
});

test.describe("R9: filtros de la bitácora", () => {
    test("persona, acción, resultado y periodo personalizado llegan a la URL y a la petición", async ({
        page,
        request,
    }) => {
        const { state, me } = await adminSession(page, request);
        await page.goto("/administracion/auditoria");
        await expect(auditRows(page)).toHaveCount(3);

        await page.getByLabel("Persona").selectOption(me.id);
        await expect(page).toHaveURL(new RegExp(`actor=${me.id}`));
        await expect(auditRows(page)).toHaveCount(1);
        expect(lastRead(state.reads.audit)?.get("actor")).toBe(me.id);
        await page.getByLabel("Persona").selectOption("");

        await page.getByLabel("Acción").selectOption("user.role_changed");
        await expect(page).toHaveURL(/accion=user\.role_changed/);
        await expect(auditRows(page)).toHaveCount(1);
        expect(lastRead(state.reads.audit)?.get("accion")).toBe("user.role_changed");
        await page.getByLabel("Acción").selectOption("");

        await page.getByRole("group", { name: "Resultado" }).getByRole("button", { name: "Denegado" }).click();
        await expect(page).toHaveURL(/resultado=denied/);
        await expect(auditRows(page)).toHaveCount(1);
        await expect(auditRows(page)).toContainText("Acceso denegado");
        expect(lastRead(state.reads.audit)?.get("resultado")).toBe("denied");
        expect(lastRead(state.reads.audit)?.has("actor")).toBe(false);

        await page.getByRole("button", { name: "Quitar filtros" }).first().click();
        await expect(page).toHaveURL(/\/administracion\/auditoria$/);
        await expect(auditRows(page)).toHaveCount(3);

        await page.getByRole("group", { name: "Periodo" }).getByRole("button", { name: "Personalizado" }).click();
        await page.getByLabel("Desde").fill("2026-12-13");
        await page.getByLabel("Hasta").fill("2026-12-13");
        await expect(page).toHaveURL(/periodo=rango&desde=2026-12-13&hasta=2026-12-13/);
        await expect(auditRows(page)).toHaveCount(1);
        expect(lastRead(state.reads.audit)?.get("from")).toBe("2026-12-13T00:00:00-06:00");
        expect(lastRead(state.reads.audit)?.get("to")).toBe("2026-12-14T00:00:00-06:00");

        const reads = state.reads.audit.length;
        await page.getByLabel("Desde").fill("2026-12-20");
        await expect(page.getByText("“Desde” debe ser anterior a “Hasta”.")).toBeVisible();
        await page.waitForTimeout(300);
        expect(state.reads.audit.length).toBe(reads);
    });
});

test.describe("R10: detalle", () => {
    test("muestra los estados antes y después con «Cambió», copia el registro y filtra por él", async ({
        page,
        request,
        context,
    }) => {
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        const { state } = await adminSession(page, request);
        await page.goto("/administracion/auditoria");
        const open = auditRows(page)
            .nth(0)
            .getByRole("button", { name: /Ver detalle de la entrada/ });
        await open.click();
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByRole("heading", { name: "Detalle de la entrada" })).toBeVisible();
        await expect(dialog.getByTestId("detail-action")).toContainText("user.role_changed");
        await expect(dialog.getByTestId("diff-before")).toContainText("MEMBER");
        await expect(dialog.getByTestId("diff-after")).toContainText("HOUSEHOLD_ADMIN");
        await expect(dialog.getByTestId("changed-mark")).toHaveCount(2);

        await dialog
            .getByTestId("detail-record")
            .getByRole("button", { name: /^Copiar/ })
            .click();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(TARGET_ID);

        await dialog.getByRole("button", { name: "Ver entradas de este registro" }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page).toHaveURL(new RegExp(`entidadId=${TARGET_ID}`));
        await expect(page.getByTestId("entity-id-tag")).toBeVisible();
        expect(lastRead(state.reads.audit)?.get("entidadId")).toBe(TARGET_ID);
        await page.getByTestId("remove-entity-id").click();
        await expect(page.getByTestId("entity-id-tag")).toHaveCount(0);
    });

    test("Escape cierra el detalle y devuelve el foco a la entrada; nada se guarda en el navegador", async ({
        page,
        request,
    }) => {
        await adminSession(page, request);
        await page.goto("/administracion/auditoria");
        const open = auditRows(page)
            .nth(1)
            .getByRole("button", { name: /Ver detalle de la entrada/ });
        await open.focus();
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByTestId("detail-reason")).toHaveText("Rol insuficiente");
        await expect(dialog.getByTestId("detail-resource")).toHaveText("PATCH /api/v1/usuarios/:id/rol");
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(open).toBeFocused();
        const stored = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
        expect(stored).not.toContain("role_changed");
        expect(stored).not.toContain("189.203.10.4");
    });
});

const height = (locator: Locator) =>
    expect.poll(() => locator.evaluate((el) => Math.round(el.getBoundingClientRect().height)));

test.describe("R15: móvil, escritorio, tema y movimiento", () => {
    test("cabecera del mockup y medidas por ancho", async ({ page, request }) => {
        await adminSession(page, request);
        await page.goto("/administracion/usuarios");
        await expect(userRows(page)).toHaveCount(3);
        const mobile = !isDesktop(page);
        const title = page.getByRole("heading", { name: "Administración", level: 1 });
        await expect(title).toHaveCSS("font-size", "28px");
        const width = (testId: string) =>
            page.getByTestId(testId).evaluate((el) => Math.round(el.getBoundingClientRect().width));
        const tabsWidth = await width("section-tabs");
        await expect
            .poll(() => page.getByRole("tabpanel").evaluate((el) => Math.round(el.getBoundingClientRect().width)))
            .toBe(tabsWidth);
        await expect(page.getByTestId("privacy-note")).toHaveCSS("border-radius", "16px");
        await height(page.getByRole("tab", { name: "Bitácora" })).toBe(mobile ? 44 : 36);
        await height(page.getByTestId("refresh")).toBe(mobile ? 44 : 40);
        await height(page.getByTestId("sort-direction")).toBe(mobile ? 44 : 40);
        await height(page.getByTestId("change-role").nth(1)).toBe(mobile ? 44 : 36);
        await page.getByRole("tab", { name: "Bitácora" }).click();
        await expect(auditRows(page)).toHaveCount(3);
        await height(page.getByTestId("order-toggle")).toBe(mobile ? 44 : 40);
        await height(page.getByRole("button", { name: "Personalizado" })).toBe(mobile ? 44 : 40);
        await height(page.getByLabel("Persona")).toBe(mobile ? 44 : 42);
        await expect(page.getByTestId("entry-icon").first()).toHaveCSS("width", "36px");
    });

    test("sin desbordamiento, con objetivos de 44 px en móvil y los dos temas", async ({ page, request }) => {
        await adminSession(page, request, (me) => ({ users: manyUsers(me, 25) }));
        await page.goto("/administracion/usuarios");
        await expect(userRows(page)).toHaveCount(20);
        if (!isDesktop(page)) {
            await expectTouchTarget(page.getByTestId("pager-next"), { axis: "height" });
        }
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.evaluate(() => {
            document.documentElement.dataset["theme"] = "dark";
        });
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.getByRole("tab", { name: "Bitácora" }).click();
        await expect(auditRows(page)).toHaveCount(3);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        if (!isDesktop(page)) {
            await expectTouchTarget(auditRows(page).first().getByRole("button"), { axis: "height" });
        }
        await auditRows(page).first().getByRole("button").click();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.keyboard.press("Escape");
        await page.evaluate(() => {
            document.documentElement.dataset["theme"] = "light";
        });
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("nombre y correo de 200 caracteres a 360 px no desbordan la página", async ({ page, request }) => {
        await adminSession(page, request, (me) => ({
            users: [me, simUser({ name: "N".repeat(200), email: `${"c".repeat(188)}@example.com` })],
        }));
        await page.setViewportSize({ width: 360, height: 780 });
        await page.goto("/administracion/usuarios");
        await expect(userRows(page)).toHaveCount(2);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("un nombre de 200 caracteres en la Bitácora a 360 px no desborda la página", async ({ page, request }) => {
        await adminSession(page, request, (me) => ({
            users: [me, simUser({ id: TARGET_ID, name: "N".repeat(200), email: "largo@example.com" })],
        }));
        await page.setViewportSize({ width: 360, height: 780 });
        await page.goto("/administracion/auditoria");
        await expect(auditRows(page).filter({ hasText: "N".repeat(200) })).not.toHaveCount(0);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("con movimiento reducido el cambio de pestaña es un fundido", async ({ page, request }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await adminSession(page, request);
        await page.goto("/administracion/usuarios");
        await expect(userRows(page)).toHaveCount(3);
        await page.getByRole("tab", { name: "Bitácora" }).click();
        await expect(auditRows(page)).toHaveCount(3);
        expect(await page.locator("main > div").evaluate((el) => getComputedStyle(el).animationName)).toBe(
            "zx-fade-in",
        );
    });
});

test("sin sesión, /administracion lleva a /acceso", async ({ page }) => {
    await page.goto("/administracion/usuarios");
    await expect(page).toHaveURL(/\/acceso/);
});
