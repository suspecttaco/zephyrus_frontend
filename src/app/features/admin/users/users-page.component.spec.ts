import { spacedText } from "@app/testing/dom";
import {
    allByTestId,
    answer,
    byTestId,
    failure,
    ME_URL,
    must,
    press,
    requests,
    resetBody,
    settle,
    setup,
    sleep,
    toastMessages,
    USERS_URL,
    type Env,
} from "../admin-testing";
import { MEMBER_ID, manyUsers, READER_ID, threeRoles, user, userPage } from "./users-fixtures";

const ROLE_URL = `${USERS_URL}/${MEMBER_ID}/rol`;

afterEach(() => {
    resetBody();
});

const rows = (env: Env) => allByTestId(env.root, "user-row");
const text = (element: Element | null | undefined) => (element ? spacedText(element) : "");

async function loaded(options: Parameters<typeof setup>[0] = {}, page = userPage(threeRoles())) {
    const env = await setup(options);
    await answer(env, USERS_URL, page);
    return env;
}

async function openRoleDialog(env: Env, name = "Luis Prueba"): Promise<HTMLElement> {
    const button = must(
        [...env.root.querySelectorAll<HTMLButtonElement>("[data-testid='change-role']")].find(
            (candidate) => candidate.getAttribute("aria-label") === `Cambiar rol de ${name}`,
        ),
    );
    button.focus();
    button.click();
    await settle(env.fixture);
    return must(document.querySelector<HTMLElement>("zx-role-dialog"));
}

async function choose(env: Env, dialog: HTMLElement, role: string): Promise<void> {
    const select = must(dialog.querySelector("select"));
    select.value = role;
    select.dispatchEvent(new Event("change"));
    await settle(env.fixture);
}

async function confirm(env: Env, dialog: HTMLElement): Promise<void> {
    const box = must(dialog.querySelector<HTMLInputElement>("input[type='checkbox']"));
    box.checked = true;
    box.dispatchEvent(new Event("change"));
    await settle(env.fixture);
}

const save = (dialog: HTMLElement) => must(byTestId(dialog, "role-save")) as HTMLButtonElement;

describe("UsersPageComponent: lista (R3)", () => {
    it("pide la página 1 con 20 por página, createdAt descendente, y muestra el esqueleto mientras carga", async () => {
        const env = await setup();
        expect(env.root.querySelector("zx-skeleton[aria-busy='true']")).not.toBeNull();
        const [request] = requests(env, USERS_URL);
        expect(request.request.params.get("page")).toBe("1");
        expect(request.request.params.get("limit")).toBe("20");
        expect(request.request.params.get("sortBy")).toBe("createdAt");
        expect(request.request.params.get("order")).toBe("desc");
        request.flush(userPage(threeRoles()));
        await settle(env.fixture);
        expect(env.root.querySelector("zx-skeleton")).toBeNull();
    });

    it("en móvil lista tarjetas con nombre, correo, rol con texto e icono y fecha de alta", async () => {
        const env = await loaded();
        expect(env.root.querySelector("table")).toBeNull();
        expect(rows(env)).toHaveLength(3);
        const first = text(rows(env)[0]);
        expect(first).toContain("Ana Administradora");
        expect(first).toContain("ana@example.com");
        expect(first).toContain("Administrador del sistema");
        expect(first).toContain("Alta: 10 dic 2026");
        expect(text(rows(env)[1])).toContain("Miembro");
        expect(text(rows(env)[2])).toContain("Lector");
        expect(text(byTestId(env.root, "users-total"))).toBe("3 usuarios");
    });

    it("en escritorio es una tabla semántica con encabezados y la fila propia dice «Tú»", async () => {
        const env = await loaded({ desktop: true });
        const heads = [...env.root.querySelectorAll("thead th")];
        expect(heads.map((head) => head.textContent.trim())).toEqual(["Nombre", "Correo", "Rol", "Alta", "Acciones"]);
        expect(heads.every((head) => head.getAttribute("scope") === "col")).toBe(true);
        expect(env.root.querySelectorAll("tbody tr")).toHaveLength(3);
        expect(env.root.querySelectorAll("tbody th[scope='row']")).toHaveLength(3);
        const own = rows(env)[0];
        expect(text(byTestId(own, "self-badge"))).toBe("Tú");
        expect(allByTestId(env.root, "self-badge")).toHaveLength(1);
    });

    it("calca la tabla del mockup: iniciales, correo monoespaciado, píldora de rol con icono y acciones a la derecha", async () => {
        const env = await loaded({ desktop: true });
        const cells = [...rows(env)[2].querySelectorAll("th, td")];
        expect(cells[0]?.querySelector("zx-avatar")?.textContent.trim()).toBe("RL");
        expect(cells[1]?.className).toContain("font-mono");
        const pill = must(byTestId(rows(env)[2], "role-badge"));
        expect(pill.className).toContain("bg-warning-container");
        expect(pill.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("visibility");
        expect(must(byTestId(rows(env)[0], "role-badge")).className).toContain("bg-primary-container");
        expect(cells[4]?.className).toContain("text-right");
        expect(env.root.querySelector("[role='radiogroup']")?.className).toContain("inline-flex");
    });

    it("los nombres repetidos se distinguen por el correo", async () => {
        const env = await loaded(
            {},
            userPage([
                user({ id: MEMBER_ID, name: "Luis", email: "luis1@example.com" }),
                user({ id: READER_ID, name: "Luis", email: "luis2@example.com" }),
            ]),
        );
        expect(rows(env).map((row) => row.textContent)).toEqual([
            expect.stringContaining("luis1@example.com"),
            expect.stringContaining("luis2@example.com"),
        ]);
    });

    it("sin usuarios muestra el vacío", async () => {
        const env = await loaded({}, userPage([]));
        expect(env.root.textContent).toContain("No hay usuarios");
        expect(rows(env)).toHaveLength(0);
    });

    it("un error de primera carga muestra el estado de error con «Reintentar» y reintenta", async () => {
        const env = await setup();
        await answer(env, USERS_URL, null, 500);
        expect(env.root.querySelector("zx-error-state")).not.toBeNull();
        expect(env.root.textContent).not.toContain("backend text in english");
        press(env.root, "Reintentar");
        await settle(env.fixture);
        await answer(env, USERS_URL, userPage(threeRoles()));
        expect(rows(env)).toHaveLength(3);
    });

    it("un error al recargar conserva los datos y muestra un aviso en línea con «Reintentar»", async () => {
        const env = await loaded();
        press(env.root, "Actualizar");
        await settle(env.fixture);
        await answer(env, USERS_URL, null, 500);
        expect(rows(env)).toHaveLength(3);
        expect(text(byTestId(env.root, "reload-failed"))).toContain(
            "No se pudo actualizar la lista. Mostramos lo que ya tenías.",
        );
        press(must(byTestId(env.root, "reload-failed")), "Reintentar");
        await settle(env.fixture);
        await answer(env, USERS_URL, userPage(threeRoles()));
        expect(byTestId(env.root, "reload-failed")).toBeNull();
    });

    it("«Actualizar» recarga la página actual", async () => {
        const env = await loaded(
            { url: "/administracion/usuarios?pagina=2" },
            userPage(threeRoles(), { page: 2, totalPages: 2, total: 23 }),
        );
        press(env.root, "Actualizar");
        await settle(env.fixture);
        const [request] = requests(env, USERS_URL);
        expect(request.request.params.get("page")).toBe("2");
        request.flush(userPage(threeRoles(), { page: 2, totalPages: 2, total: 23 }));
    });

    it("avisa que no hay búsqueda y no ofrece campo de búsqueda", async () => {
        const env = await loaded();
        expect(text(byTestId(env.root, "search-note"))).toBe(
            "Usa el orden y las páginas para encontrar a una persona.",
        );
        expect(env.root.querySelector("input[type='search'], input[type='text']")).toBeNull();
    });
});

describe("UsersPageComponent: orden y paginación (R4)", () => {
    it("elegir «Nombre» reinicia a la página 1 y pide sortBy=name&order=asc", async () => {
        const env = await loaded(
            { url: "/administracion/usuarios?pagina=2" },
            userPage(threeRoles(), { page: 2, totalPages: 3, total: 45 }),
        );
        const radios = [...env.root.querySelectorAll<HTMLElement>("[role='radio']")];
        expect(radios.map((radio) => radio.textContent.trim())).toEqual(["Alta", "Nombre", "Correo"]);
        radios[1]?.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/usuarios?orden=nombre");
        const [request] = requests(env, USERS_URL);
        expect(request.request.params.get("sortBy")).toBe("name");
        expect(request.request.params.get("order")).toBe("asc");
        expect(request.request.params.get("page")).toBe("1");
        request.flush(userPage(threeRoles()));
    });

    it("el botón de dirección alterna asc/desc con su etiqueta y reinicia la página", async () => {
        const env = await loaded({ url: "/administracion/usuarios?orden=correo" });
        const toggle = must(byTestId(env.root, "sort-direction"));
        expect(toggle.textContent).toContain("Primero A–Z");
        toggle.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/usuarios?orden=correo&dir=desc");
        expect(must(byTestId(env.root, "sort-direction")).textContent).toContain("Primero Z–A");
        const [request] = requests(env, USERS_URL);
        expect(request.request.params.get("sortBy")).toBe("email");
        expect(request.request.params.get("order")).toBe("desc");
        request.flush(userPage(threeRoles()));
    });

    it("un orden inválido en la URL se pide con los valores por omisión", async () => {
        const env = await setup({ url: "/administracion/usuarios?orden=rol&dir=x&pagina=0" });
        const [request] = requests(env, USERS_URL);
        expect(request.request.params.get("sortBy")).toBe("createdAt");
        expect(request.request.params.get("order")).toBe("desc");
        expect(request.request.params.get("page")).toBe("1");
        request.flush(userPage([]));
    });

    it("con 45 usuarios hay 3 páginas y pasar de página pide la siguiente", async () => {
        const first = manyUsers(20);
        const env = await loaded({}, userPage(first, { total: 45, totalPages: 3 }));
        expect(text(byTestId(env.root, "users-total"))).toBe("45 usuarios");
        expect(env.root.querySelector("zx-movements-pager")).not.toBeNull();
        press(env.root, "Siguiente");
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/usuarios?pagina=2");
        const [request] = requests(env, USERS_URL);
        expect(request.request.params.get("page")).toBe("2");
        request.flush(userPage(manyUsers(20), { page: 2, total: 45, totalPages: 3 }));
    });

    it("una página fuera de rango lleva a la última existente", async () => {
        const env = await loaded(
            { url: "/administracion/usuarios?pagina=9" },
            userPage([], { page: 9, total: 45, totalPages: 3 }),
        );
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/usuarios?pagina=3");
        for (const request of requests(env, USERS_URL)) {
            request.flush(userPage(manyUsers(5), { page: 3, total: 45, totalPages: 3 }));
        }
    });
});

describe("UsersPageComponent: cambio de rol (R5, R6)", () => {
    it("la fila propia tiene «Cambiar rol» deshabilitado con su leyenda y no abre diálogo", async () => {
        const env = await loaded();
        const own = rows(env)[0];
        const button = must(byTestId(own, "change-role")) as HTMLButtonElement;
        expect(button.disabled).toBe(true);
        expect(button.getAttribute("aria-label")).toBe("Cambiar rol de Ana Administradora");
        expect(text(byTestId(own, "own-role-legend"))).toBe("No puedes cambiar tu propio rol.");
        expect(button.getAttribute("aria-describedby")).toBe(byTestId(own, "own-role-legend")?.id);
        button.click();
        await settle(env.fixture);
        expect(document.querySelector("zx-role-dialog")).toBeNull();
    });

    it("abre el diálogo con nombre, correo, rol actual y los tres roles, con «Guardar rol» deshabilitado", async () => {
        const env = await loaded();
        const dialog = await openRoleDialog(env);
        expect(document.querySelector("[role='dialog']")?.getAttribute("aria-modal")).toBe("true");
        expect(text(dialog.querySelector("h2"))).toBe("Cambiar rol");
        expect(dialog.textContent).toContain("Luis Prueba");
        expect(dialog.textContent).toContain("luis@example.com");
        expect(text(byTestId(dialog, "current-role"))).toBe("Miembro");
        const options = [...dialog.querySelectorAll("option")].map((option) => option.textContent.trim());
        expect(options).toEqual(["Administrador del sistema", "Miembro", "Lector"]);
        expect(save(dialog).disabled).toBe(true);
        expect(document.activeElement?.tagName).toBe("SELECT");
    });

    it("al elegir otro rol se envía un solo PATCH con { role }; la fila se actualiza, avisa y devuelve el foco", async () => {
        const env = await loaded();
        const dialog = await openRoleDialog(env);
        await choose(env, dialog, "READER");
        expect(dialog.textContent).toContain("Solo consulta; no puede registrar ni cambiar información.");
        expect(byTestId(dialog, "role-warning")).toBeNull();
        expect(save(dialog).disabled).toBe(false);
        save(dialog).click();
        save(dialog).click();
        await settle(env.fixture);
        const patches = env.http.match((request) => request.url === ROLE_URL);
        expect(patches).toHaveLength(1);
        expect(patches[0]?.request.method).toBe("PATCH");
        expect(patches[0]?.request.body).toEqual({ role: "READER" });
        patches[0]?.flush({ ...threeRoles()[1], role: "READER" });
        await settle(env.fixture);
        await sleep(300);
        await settle(env.fixture);
        expect(document.querySelector("zx-role-dialog")).toBeNull();
        expect(text(byTestId(rows(env)[1], "role-badge"))).toBe("Lector");
        expect(toastMessages(env)).toEqual(["Luis Prueba ahora es Lector."]);
        expect(env.directory.loadUsers).toHaveBeenCalledWith(true);
        expect(document.activeElement).toBe(byTestId(rows(env)[1], "change-role"));
    });

    it("promover a administrador advierte y exige confirmar antes de enviar", async () => {
        const env = await loaded();
        const dialog = await openRoleDialog(env);
        await choose(env, dialog, "SYSTEM_ADMIN");
        expect(text(byTestId(dialog, "role-warning"))).toContain(
            "Podrá ver la bitácora, cambiar roles y gestionar categorías. No entrará en hogares de los que no sea miembro.",
        );
        expect(text(byTestId(dialog, "role-warning"))).toContain(
            "Entiendo que Luis Prueba tendrá acceso de administrador del sistema.",
        );
        expect(save(dialog).disabled).toBe(true);
        await confirm(env, dialog);
        expect(save(dialog).disabled).toBe(false);
        await choose(env, dialog, "READER");
        expect(byTestId(dialog, "role-warning")).toBeNull();
        await choose(env, dialog, "SYSTEM_ADMIN");
        expect(save(dialog).disabled).toBe(true);
        expect(env.http.match((request) => request.url === ROLE_URL)).toHaveLength(0);
    });

    it("degradar a un administrador advierte que perderá el acceso", async () => {
        const env = await loaded(
            {},
            userPage([user({ id: MEMBER_ID, name: "Otro Admin", role: "SYSTEM_ADMIN" }), ...threeRoles().slice(0, 1)]),
        );
        const dialog = await openRoleDialog(env, "Otro Admin");
        await choose(env, dialog, "MEMBER");
        expect(text(byTestId(dialog, "role-warning"))).toContain(
            "Dejará de ver esta sección y perderá la gestión de roles.",
        );
        expect(text(byTestId(dialog, "role-warning"))).toContain(
            "Entiendo que Otro Admin perderá el acceso de administrador del sistema.",
        );
        expect(save(dialog).disabled).toBe(true);
        await confirm(env, dialog);
        expect(save(dialog).disabled).toBe(false);
    });

    it("«Cancelar» y Escape cierran sin petición y devuelven el foco", async () => {
        const env = await loaded();
        const dialog = await openRoleDialog(env);
        must(byTestId(dialog, "role-cancel")).click();
        await sleep(300);
        await settle(env.fixture);
        expect(document.querySelector("zx-role-dialog")).toBeNull();
        const again = await openRoleDialog(env);
        again.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await sleep(300);
        await settle(env.fixture);
        expect(document.querySelector("zx-role-dialog")).toBeNull();
        expect(env.http.match((request) => request.url === ROLE_URL)).toHaveLength(0);
        expect(document.activeElement).toBe(byTestId(rows(env)[1], "change-role"));
    });

    async function submitWith(env: Env, status: number, role = "READER") {
        const dialog = await openRoleDialog(env);
        await choose(env, dialog, role);
        if (role === "SYSTEM_ADMIN") {
            await confirm(env, dialog);
        }
        save(dialog).click();
        await settle(env.fixture);
        const [request] = env.http.match((r) => r.url === ROLE_URL);
        const { body, init } = failure(status);
        request.flush(body, init);
        await settle(env.fixture);
        return dialog;
    }

    it.each([
        [
            "READER",
            "No se pudo cambiar el rol. No puedes cambiar el tuyo, degradar al último administrador del sistema ni pasar a Lector a quien es el único administrador de un hogar: antes debe nombrarse a otra persona en ese hogar.",
        ],
        [
            "SYSTEM_ADMIN",
            "No se pudo cambiar el rol. No puedes cambiar el tuyo ni degradar al último administrador del sistema.",
        ],
    ])("409 al pedir %s: explica la causa, recarga y deja el diálogo abierto", async (role, message) => {
        const env = await loaded();
        const dialog = await submitWith(env, 409, role);
        expect(text(byTestId(dialog, "role-error"))).toBe(message);
        expect(toastMessages(env)).toEqual([]);
        expect(document.querySelector("zx-role-dialog")).not.toBeNull();
        const reloads = requests(env, USERS_URL);
        expect(reloads).toHaveLength(1);
        reloads[0]?.flush(userPage(threeRoles()));
    });

    it("404: avisa que la persona ya no existe, cierra y recarga", async () => {
        const env = await loaded();
        await submitWith(env, 404);
        await sleep(300);
        await settle(env.fixture);
        expect(document.querySelector("zx-role-dialog")).toBeNull();
        expect(toastMessages(env)).toEqual(["Esa persona ya no existe."]);
        const reloads = requests(env, USERS_URL);
        expect(reloads).toHaveLength(1);
        reloads[0]?.flush(userPage(threeRoles().slice(0, 1)));
    });

    it("400 en role se muestra como error del selector", async () => {
        const env = await loaded();
        const dialog = await submitWith(env, 400);
        expect(dialog.textContent).toContain("Elige un rol válido.");
        expect(dialog.querySelector("select")?.getAttribute("aria-invalid")).toBe("true");
    });

    it("500 muestra el mensaje del catálogo, deja el rol anterior y ofrece «Reintentar»", async () => {
        const env = await loaded();
        const dialog = await submitWith(env, 500);
        expect(text(byTestId(dialog, "role-error"))).toBe("Algo salió mal de nuestro lado. Inténtalo más tarde.");
        expect(dialog.textContent).not.toContain("backend text in english");
        expect(save(dialog).textContent.trim()).toBe("Reintentar");
        expect(text(byTestId(rows(env)[1], "role-badge"))).toBe("Miembro");
        requests(env, USERS_URL)[0]?.flush(userPage(threeRoles()));
        save(dialog).click();
        await settle(env.fixture);
        expect(env.http.match((r) => r.url === ROLE_URL)).toHaveLength(1);
    });

    it("429 usa el texto del catálogo sin recargar la lista", async () => {
        const env = await loaded();
        const dialog = await submitWith(env, 429);
        expect(text(byTestId(dialog, "role-error"))).toContain("Demasiados intentos");
        expect(requests(env, USERS_URL)).toHaveLength(0);
    });

    it("403 consulta /auth/me; con el rol vigente deja un error normal en el diálogo", async () => {
        const env = await loaded();
        const dialog = await openRoleDialog(env);
        await choose(env, dialog, "READER");
        save(dialog).click();
        await settle(env.fixture);
        const { body, init } = failure(403);
        env.http.expectOne(ROLE_URL).flush(body, init);
        await settle(env.fixture);
        env.http.expectOne(ME_URL).flush(env.auth.user());
        await settle(env.fixture);
        expect(text(byTestId(dialog, "role-error"))).toBe("No tienes permiso para cambiar roles.");
    });
});

describe("UsersPageComponent: rol desactualizado (R7)", () => {
    it("un 403 al listar con el rol ya degradado avisa, actualiza la sesión y sale a «/»", async () => {
        const env = await setup();
        await answer(env, USERS_URL, null, 403);
        env.http.expectOne(ME_URL).flush({ ...env.auth.user(), role: "MEMBER" });
        await settle(env.fixture);
        expect(env.auth.updateUser).toHaveBeenCalledTimes(1);
        expect(env.auth.role()).toBe("MEMBER");
        expect(env.router.url).toBe("/");
        expect(toastMessages(env)).toEqual(["Tu rol cambió y ya no tienes acceso a esta sección."]);
    });

    it("un 403 con el rol vigente deja el estado de error sin salir de la pantalla", async () => {
        const env = await setup();
        await answer(env, USERS_URL, null, 403);
        env.http.expectOne(ME_URL).flush(env.auth.user());
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/usuarios");
        expect(env.root.querySelector("zx-error-state")).not.toBeNull();
        expect(toastMessages(env)).toEqual([]);
    });

    it("sin ser administrador la guarda no carga la pantalla ni pide usuarios", async () => {
        const env = await setup({ role: "MEMBER" });
        expect(env.router.url).toBe("/");
        expect(requests(env, USERS_URL)).toHaveLength(0);
        expect(toastMessages(env)).toEqual(["Esta sección es solo para el administrador del sistema."]);
    });
});

describe("F65 R1: botón «Soporte»", () => {
    it.each([true, false])("cada persona, incluida la propia, enlaza a su ficha (escritorio: %s)", async (desktop) => {
        const env = await loaded({ desktop });
        const links = allByTestId(env.root, "support-user");
        expect(links).toHaveLength(threeRoles().length);
        expect(links.map((link) => link.getAttribute("aria-label"))).toEqual(
            threeRoles().map((person) => `Soporte para ${person.name}`),
        );
        expect(links.map((link) => link.getAttribute("href"))).toEqual(
            threeRoles().map((person) => `/administracion/soporte/${person.id}`),
        );
    });
});
