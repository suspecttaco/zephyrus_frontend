import { spacedText } from "@app/testing/dom";
import {
    allByTestId,
    answer,
    AUDIT_URL,
    FEEDBACK_URL,
    byTestId,
    ME_URL,
    must,
    press,
    requests,
    resetBody,
    settle,
    setup,
    sleep,
    toastMessages,
    type Env,
} from "../admin-testing";
import {
    ACCESS_DENIED,
    LIST_CREATED,
    LOGIN_FAILED,
    ROLE_CHANGED,
    TARGET_USER,
    auditPage,
    entry,
    threeEntries,
} from "./audit-fixtures";

afterEach(() => {
    resetBody();
    vi.restoreAllMocks();
});

const rows = (env: Env) => allByTestId(env.root, "audit-row");
const text = (element: Element | null | undefined) => (element ? spacedText(element) : "");
const param = (request: { request: { params: { get(name: string): string | null } } } | undefined, name: string) =>
    request?.request.params.get(name);

async function loaded(options: Parameters<typeof setup>[0] = {}, page = auditPage(threeEntries())) {
    const env = await setup({ url: "/administracion/auditoria", ...options });
    await answer(env, AUDIT_URL, page);
    return env;
}

async function pick(env: Env, testId: string, value: string): Promise<void> {
    const select = must(byTestId(env.root, testId)?.querySelector("select"));
    select.value = value;
    select.dispatchEvent(new Event("change"));
    await settle(env.fixture);
}

const lastRequest = (env: Env) => requests(env, AUDIT_URL)[0];

describe("AuditPageComponent: lista (R8)", () => {
    it("pide página 1, 20 por página, sortBy=sequence y orden descendente, sin filtros", async () => {
        const env = await setup({ url: "/administracion/auditoria" });
        expect(env.root.querySelector("zx-skeleton[aria-busy='true']")).not.toBeNull();
        const [request] = requests(env, AUDIT_URL);
        expect(request.request.params.keys().sort()).toEqual(["limit", "order", "page", "sortBy"]);
        expect(param(request, "sortBy")).toBe("sequence");
        expect(param(request, "order")).toBe("desc");
        expect(param(request, "limit")).toBe("20");
        request.flush(auditPage([]));
    });

    it("lista las entradas del mockup: acción, resultado, quién y entidad, y la fecha", async () => {
        const env = await loaded();
        expect(env.root.querySelector("table")).toBeNull();
        expect(byTestId(env.root, "audit-list")).not.toBeNull();
        expect(rows(env)).toHaveLength(3);
        const [changed, denied, failed] = rows(env).map((row) => text(row));
        expect(changed).toContain("Cambió el rol de un usuario");
        expect(changed).toContain("Ana Administradora · Usuario");
        expect(changed).toContain("Correcto");
        expect(changed).toContain("15 dic 2026 · 15:00");
        expect(changed).not.toContain("189.203.10.4");
        expect(denied).toContain("Acceso denegado");
        expect(denied).toContain("Luis Prueba");
        expect(denied).toContain("Denegado");
        expect(failed).toContain("Inicio de sesión fallido");
        expect(failed).toContain("Sin identificar");
        expect(failed).toContain("Fallido");
        expect(text(byTestId(env.root, "audit-total"))).toBe("3 entradas");
    });

    it("cada entrada lleva el icono de su entidad y el color de su resultado", async () => {
        const env = await loaded();
        const icons = allByTestId(env.root, "entry-icon");
        expect(icons.map((icon) => icon.textContent.trim())).toEqual(["manage_accounts", "gpp_bad", "login"]);
        expect(icons[0]?.className).toContain("bg-success-container");
        expect(icons[1]?.className).toContain("bg-error-container");
        expect(allByTestId(env.root, "outcome-badge")[1]?.className).toContain("bg-error-container");
    });

    it("un actor que el directorio no conoce se muestra como «Miembro ·xxxx»", async () => {
        const env = await loaded({}, auditPage([entry({ actorId: "99999999-9999-4999-8999-999999991234" })]));
        expect(text(rows(env)[0])).toContain("Miembro ·1234");
    });

    it("el nombre de cada botón incluye la fecha", async () => {
        const env = await loaded({ desktop: true });
        const buttons = allByTestId(env.root, "open-detail");
        expect(buttons[0]?.getAttribute("aria-label")).toBe(
            "Ver detalle de la entrada 15 dic 2026 · 15:00: Cambió el rol de un usuario",
        );
        expect(buttons[0]?.tagName).toBe("BUTTON");
    });

    it("la fila dibuja un contorno de foco, no solo el cambio de fondo", async () => {
        const env = await loaded();
        const row = must(rows(env)[0]);
        for (const token of ["focus-within:outline", "focus-within:outline-2", "focus-within:outline-primary"]) {
            expect(row.classList.contains(token)).toBe(true);
        }
    });

    it("la insignia de resultado lleva su texto", async () => {
        const env = await loaded();
        const badges = allByTestId(env.root, "outcome-badge");
        expect(badges.map((badge) => text(badge))).toEqual(["Correcto", "Denegado", "Fallido"]);
    });

    it("una acción desconocida se muestra entre comillas sin romper la pantalla", async () => {
        const env = await loaded(
            {},
            auditPage([entry({ action: "nueva.accion" as never, entity: "galaxia" as never })]),
        );
        expect(rows(env)).toHaveLength(1);
        expect(text(rows(env)[0])).toContain("«nueva.accion»");
        expect(text(rows(env)[0])).toContain("«galaxia»");
    });

    it("alternar «Más antiguas primero» pone orden=antiguas en la URL, pide order=asc y reinicia la página", async () => {
        const env = await loaded(
            { url: "/administracion/auditoria?pagina=2" },
            auditPage(threeEntries(), { page: 2, totalPages: 3, total: 50 }),
        );
        must(byTestId(env.root, "order-toggle")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/auditoria?orden=antiguas");
        const request = lastRequest(env);
        expect(param(request, "order")).toBe("asc");
        expect(param(request, "page")).toBe("1");
        request.flush(auditPage(threeEntries()));
    });

    it("sin entradas dice «Todavía no hay entradas»; con filtros ofrece quitarlos", async () => {
        const env = await loaded({}, auditPage([]));
        expect(env.root.textContent).toContain("Todavía no hay entradas");
        resetBody();
        const filtered = await loaded({ url: "/administracion/auditoria?resultado=denied" }, auditPage([]));
        expect(filtered.root.textContent).toContain("No hay entradas de auditoría con los filtros seleccionados.");
    });

    it("el vacío filtrado tiene «Quitar filtros» que limpia la URL", async () => {
        const env = await loaded({ url: "/administracion/auditoria?resultado=denied&orden=antiguas" }, auditPage([]));
        const empty = must(byTestId(env.root, "audit-empty"));
        press(empty, "Quitar filtros");
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/auditoria?orden=antiguas");
        lastRequest(env).flush(auditPage(threeEntries()));
    });

    it("un error de primera carga muestra el error con «Reintentar» y sin texto en inglés", async () => {
        const env = await setup({ url: "/administracion/auditoria" });
        await answer(env, AUDIT_URL, null, 500);
        expect(env.root.querySelector("zx-error-state")).not.toBeNull();
        expect(env.root.textContent).not.toContain("backend text in english");
        press(must(env.root.querySelector("zx-error-state")), "Reintentar");
        await settle(env.fixture);
        await answer(env, AUDIT_URL, auditPage(threeEntries()));
        expect(rows(env)).toHaveLength(3);
    });

    it.each([
        [429, "Demasiados intentos"],
        [400, "Revisa los datos"],
    ])("un %i muestra el texto del catálogo con «Reintentar»", async (status, message) => {
        const env = await setup({ url: "/administracion/auditoria" });
        await answer(env, AUDIT_URL, null, status);
        expect(env.root.querySelector("zx-error-state")?.textContent).toContain(message);
        expect(env.root.textContent).not.toContain("backend text in english");
    });

    it("un fallo de red al recargar conserva los datos y avisa en línea", async () => {
        const env = await loaded();
        press(env.root, "Actualizar");
        await settle(env.fixture);
        must(lastRequest(env)).error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(rows(env)).toHaveLength(3);
        expect(text(byTestId(env.root, "reload-failed"))).toContain(
            "No se pudo actualizar la bitácora. Mostramos lo que ya tenías.",
        );
    });

    it("un 403 consulta /auth/me y, con el rol degradado, sale de la sección", async () => {
        const env = await setup({ url: "/administracion/auditoria" });
        await answer(env, AUDIT_URL, null, 403);
        env.http.expectOne(ME_URL).flush({ ...env.auth.user(), role: "MEMBER" });
        await settle(env.fixture);
        expect(env.router.url).toBe("/");
        expect(toastMessages(env)).toEqual(["Tu rol cambió y ya no tienes acceso a esta sección."]);
    });

    it("pagina de 20 en 20 y una página fuera de rango lleva a la última", async () => {
        const env = await loaded(
            { url: "/administracion/auditoria?pagina=7" },
            auditPage([], { page: 7, total: 45, totalPages: 3 }),
        );
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/auditoria?pagina=3");
        lastRequest(env).flush(auditPage(threeEntries(), { page: 3, total: 45, totalPages: 3 }));
        await settle(env.fixture);
        press(env.root, "Anterior");
        await settle(env.fixture);
        expect(param(lastRequest(env), "page")).toBe("2");
    });
});

describe("AuditPageComponent: filtros (R9)", () => {
    it("persona: aplica actor a la URL y a la petición y reinicia la página", async () => {
        const env = await loaded(
            { url: "/administracion/auditoria?pagina=2" },
            auditPage(threeEntries(), { page: 2, totalPages: 3, total: 50 }),
        );
        await pick(env, "filter-actor", TARGET_USER);
        expect(env.router.url).toBe(`/administracion/auditoria?actor=${TARGET_USER}`);
        const request = lastRequest(env);
        expect(param(request, "actor")).toBe(TARGET_USER);
        expect(param(request, "page")).toBe("1");
        request.flush(auditPage([]));
        await settle(env.fixture);
        await pick(env, "filter-actor", "");
        expect(env.router.url).toBe("/administracion/auditoria");
        lastRequest(env).flush(auditPage([]));
    });

    it("ofrece a las personas del directorio y «Cargar más personas» solo si hay más", async () => {
        const env = await loaded();
        const options = [...must(byTestId(env.root, "filter-actor")).querySelectorAll("option")].map((o) =>
            o.textContent.trim(),
        );
        expect(options[0]).toBe("Todas las personas");
        expect(options).toContain("Luis Prueba · luis@example.com");
        expect(byTestId(env.root, "more-actors")).toBeNull();
        resetBody();
        const more = await loaded({ hasMore: true });
        press(more.root, "Cargar más personas");
        expect(more.directory.loadMoreUsers).toHaveBeenCalledTimes(1);
    });

    it("un actor de la URL que no está en el directorio sigue siendo una opción", async () => {
        const unknown = "99999999-9999-4999-8999-999999999999";
        const env = await loaded({ url: `/administracion/auditoria?actor=${unknown}` });
        const select = must(byTestId(env.root, "filter-actor")?.querySelector("select"));
        expect(select.value).toBe(unknown);
    });

    it("acción, entidad y resultado se aplican uno a uno y la petición lleva solo lo activo", async () => {
        const env = await loaded();
        await pick(env, "filter-action", "user.role_changed");
        expect(env.router.url).toBe("/administracion/auditoria?accion=user.role_changed");
        let request = lastRequest(env);
        expect(request.request.params.keys().sort()).toEqual(["accion", "limit", "order", "page", "sortBy"]);
        request.flush(auditPage([ROLE_CHANGED()]));
        await settle(env.fixture);
        await pick(env, "filter-entity", "user");
        expect(env.router.url).toBe("/administracion/auditoria?accion=user.role_changed&entidad=user");
        lastRequest(env).flush(auditPage([ROLE_CHANGED()]));
        await settle(env.fixture);
        press(must(byTestId(env.root, "filter-outcome")), "Denegado");
        await settle(env.fixture);
        request = lastRequest(env);
        expect(param(request, "resultado")).toBe("denied");
        expect(param(request, "accion")).toBe("user.role_changed");
        expect(param(request, "entidad")).toBe("user");
        request.flush(auditPage([]));
        await settle(env.fixture);
        press(must(byTestId(env.root, "filter-outcome")), "Todos");
        await settle(env.fixture);
        const reset = lastRequest(env);
        expect(reset.request.params.has("resultado")).toBe(false);
        reset.flush(auditPage([]));
    });

    it("el selector de acción lista las 86 acciones agrupadas por entidad", async () => {
        const env = await loaded();
        const options = [...must(byTestId(env.root, "filter-action")).querySelectorAll("option")];
        expect(options).toHaveLength(87);
        expect(options[1]?.textContent.trim()).toBe("Gasto del hogar · Registró un gasto");
        expect(options.some((o) => o.textContent.trim() === "Usuario · Cambió el rol de un usuario")).toBe(true);
    });

    it.each([
        ["Hoy", "hoy", "2026-12-16T00:00:00-06:00"],
        ["7 días", "7d", "2026-12-09T18:00:00.000Z"],
        ["30 días", "30d", "2026-11-16T18:00:00.000Z"],
    ])("el periodo «%s» pide from y ningún to", async (label, value, from) => {
        const env = await loaded();
        press(must(byTestId(env.root, "filter-period")), label);
        await settle(env.fixture);
        expect(env.router.url).toBe(`/administracion/auditoria?periodo=${value}`);
        const request = lastRequest(env);
        expect(param(request, "from")).toBe(from);
        expect(request.request.params.has("to")).toBe(false);
        request.flush(auditPage([]));
    });

    it("«Personalizado» muestra Desde y Hasta y envía to como el día siguiente", async () => {
        const env = await loaded();
        press(must(byTestId(env.root, "filter-period")), "Personalizado");
        await settle(env.fixture);
        lastRequest(env).flush(auditPage([]));
        await settle(env.fixture);
        const from = must(byTestId(env.root, "filter-from")?.querySelector("input"));
        const to = must(byTestId(env.root, "filter-to")?.querySelector("input"));
        from.value = "2026-12-01";
        from.dispatchEvent(new Event("input"));
        await settle(env.fixture);
        lastRequest(env).flush(auditPage([]));
        await settle(env.fixture);
        to.value = "2026-12-10";
        to.dispatchEvent(new Event("input"));
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/auditoria?periodo=rango&desde=2026-12-01&hasta=2026-12-10");
        const request = lastRequest(env);
        expect(param(request, "from")).toBe("2026-12-01T00:00:00-06:00");
        expect(param(request, "to")).toBe("2026-12-11T00:00:00-06:00");
        request.flush(auditPage([]));
    });

    it("«Desde» posterior a «Hasta» muestra el error del campo y no envía petición", async () => {
        const env = await setup({ url: "/administracion/auditoria?periodo=rango&desde=2026-12-10&hasta=2026-12-01" });
        expect(requests(env, AUDIT_URL)).toHaveLength(0);
        expect(text(byTestId(env.root, "filter-from"))).toContain("“Desde” debe ser anterior a “Hasta”.");
        expect(env.root.querySelector("zx-skeleton")).toBeNull();
    });

    it("«Quitar filtros» limpia todos los filtros, conserva el orden y vuelve a pedir", async () => {
        const env = await loaded(
            {
                url: `/administracion/auditoria?actor=${TARGET_USER}&resultado=denied&periodo=7d&orden=antiguas&pagina=2`,
            },
            auditPage(threeEntries(), { page: 2, totalPages: 2, total: 25 }),
        );
        must(byTestId(env.root, "clear-filters")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/auditoria?orden=antiguas");
        const request = lastRequest(env);
        expect(request.request.params.keys().sort()).toEqual(["limit", "order", "page", "sortBy"]);
        request.flush(auditPage([]));
        await settle(env.fixture);
        expect(byTestId(env.root, "clear-filters")).toBeNull();
    });

    it("los parámetros inválidos de la URL se piden con los valores por omisión", async () => {
        const env = await setup({ url: "/administracion/auditoria?actor=x&accion=y&resultado=z&periodo=q&pagina=0" });
        const [request] = requests(env, AUDIT_URL);
        expect(request.request.params.keys().sort()).toEqual(["limit", "order", "page", "sortBy"]);
        request.flush(auditPage([]));
    });

    it("entidadId solo viene del enlace del detalle y se muestra como etiqueta quitable", async () => {
        const env = await loaded({ url: `/administracion/auditoria?entidadId=${TARGET_USER}` });
        expect(env.root.querySelector("input[type='text']")).toBeNull();
        expect(text(byTestId(env.root, "entity-id-tag"))).toBe("Registro ·1103");
        must(byTestId(env.root, "remove-entity-id")).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/administracion/auditoria");
        expect(byTestId(env.root, "entity-id-tag")).toBeNull();
        lastRequest(env).flush(auditPage([]));
    });
});

describe("AuditPageComponent: detalle (R10)", () => {
    const detail = () => must(document.querySelector<HTMLElement>("zx-audit-detail-dialog"));

    async function open(env: Env, index: number): Promise<HTMLElement> {
        const button = must(allByTestId(env.root, "open-detail")[index]);
        button.focus();
        button.click();
        await settle(env.fixture);
        return detail();
    }

    it("abre con los campos de la entrada y devuelve el foco con Escape", async () => {
        const env = await loaded();
        const dialog = await open(env, 0);
        expect(document.querySelector("[role='dialog']")?.getAttribute("aria-modal")).toBe("true");
        expect(text(byTestId(dialog, "detail-when"))).toBe("Martes, 15 de diciembre · 15:00");
        expect(text(byTestId(dialog, "detail-action"))).toBe("Cambió el rol de un usuario user.role_changed");
        expect(text(byTestId(dialog, "detail-entity"))).toBe("Usuario user");
        expect(text(byTestId(dialog, "detail-actor"))).toBe("Ana Administradora");
        expect(text(byTestId(dialog, "detail-ip"))).toBe("189.203.10.4");
        expect(text(byTestId(dialog, "detail-outcome"))).toBe("Correcto");
        expect(text(byTestId(dialog, "detail-record"))).toContain(TARGET_USER);
        expect(text(byTestId(dialog, "detail-event"))).toContain("dddddddd-dddd-4ddd-8ddd-dddddddddd01");
        expect(byTestId(dialog, "detail-security")).toBeNull();
        dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await sleep(300);
        await settle(env.fixture);
        expect(document.querySelector("zx-audit-detail-dialog")).toBeNull();
        expect(document.activeElement).toBe(allByTestId(env.root, "open-detail")[0]);
        expect(env.http.match((request) => request.url !== FEEDBACK_URL)).toHaveLength(0);
    });

    it("antes/después del cambio de rol: el campo role dice «Cambió» y el id no", async () => {
        const env = await loaded();
        const dialog = await open(env, 0);
        const before = must(byTestId(dialog, "diff-before"));
        const after = must(byTestId(dialog, "diff-after"));
        const fields = (root: HTMLElement) => allByTestId(root, "diff-field").map((field) => text(field));
        expect(fields(before)).toHaveLength(2);
        expect(fields(before)[0]).toContain("id");
        expect(fields(before)[0]).not.toContain("Cambió");
        expect(fields(before)[1]).toContain("role");
        expect(fields(before)[1]).toContain("Cambió");
        expect(fields(before)[1]).toContain("MEMBER");
        expect(fields(after)[1]).toContain("HOUSEHOLD_ADMIN");
        expect(fields(after)[1]).toContain("Cambió");
        expect(fields(after)[0]).not.toContain("Cambió");
        expect(allByTestId(dialog, "changed-mark")).toHaveLength(2);
    });

    it("el rol nuevo del sistema se muestra igual que el anterior", async () => {
        const changed = entry({
            before: { id: TARGET_USER, role: "HOUSEHOLD_ADMIN" },
            after: { id: TARGET_USER, role: "SYSTEM_ADMIN" },
        });
        const env = await loaded({}, auditPage([changed]));
        const dialog = await open(env, 0);
        expect(text(must(byTestId(dialog, "diff-before")))).toContain("HOUSEHOLD_ADMIN");
        expect(text(must(byTestId(dialog, "diff-after")))).toContain("SYSTEM_ADMIN");
    });

    it("una entrada solo con «después» muestra «Sin estado previo.» y formatea montos, fechas e identificadores", async () => {
        const env = await loaded({}, auditPage([LIST_CREATED()]));
        const dialog = await open(env, 0);
        expect(dialog.textContent).toContain("Sin estado previo.");
        const after = text(must(byTestId(dialog, "diff-after")));
        expect(after).toContain("$45.50");
        expect(after).toContain("14 dic 2026 · 12:30");
        expect(after).toContain("Despensa");
        expect(text(byTestId(dialog, "detail-group"))).toBe("Familia Gómez");
        expect(allByTestId(dialog, "changed-mark")).toHaveLength(0);
    });

    it("el hogar que la persona no conoce aparece como «Otro hogar ·xxxx»", async () => {
        const env = await loaded({}, auditPage([entry({ groupId: "33333333-3333-4333-8333-333333339999" })]));
        const dialog = await open(env, 0);
        expect(text(byTestId(dialog, "detail-group"))).toBe("Otro hogar ·9999");
    });

    it("una entrada de acceso denegado muestra motivo, recurso y no inventa estados", async () => {
        const env = await loaded({}, auditPage([ACCESS_DENIED()]));
        const dialog = await open(env, 0);
        expect(text(byTestId(dialog, "detail-reason"))).toBe("Rol insuficiente");
        expect(text(byTestId(dialog, "detail-resource"))).toBe("PATCH /api/v1/usuarios/:id/rol");
        expect(byTestId(dialog, "detail-subject")).toBeNull();
        expect(byTestId(dialog, "detail-diff")).toBeNull();
        expect(text(byTestId(dialog, "detail-outcome"))).toBe("Denegado");
    });

    it("el login fallido sin actor muestra la huella con su ayuda y «Sin identificar»", async () => {
        const env = await loaded({}, auditPage([LOGIN_FAILED()]));
        const dialog = await open(env, 0);
        expect(text(byTestId(dialog, "detail-actor"))).toBe("Sin identificar");
        expect(text(byTestId(dialog, "detail-ip"))).toBe("—");
        expect(text(byTestId(dialog, "detail-subject"))).toContain("9f86d081884c7d65");
        expect(text(byTestId(dialog, "detail-subject"))).toContain(
            "Huella anónima del correo; el correo no se guarda.",
        );
        expect(text(byTestId(dialog, "detail-reason"))).toBe("Usuario desconocido");
        expect(text(byTestId(dialog, "detail-record"))).toBe("—");
    });

    it("«Copiar» escribe el identificador completo en el portapapeles y avisa", async () => {
        const writeText = vi.fn(() => Promise.resolve());
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
        const env = await loaded();
        const dialog = await open(env, 0);
        const copy = must(byTestId(must(byTestId(dialog, "detail-record")), "copy"));
        expect(copy.getAttribute("aria-label")).toBe(`Copiar ${TARGET_USER}`);
        copy.click();
        await settle(env.fixture);
        expect(writeText).toHaveBeenCalledWith(TARGET_USER);
        expect(toastMessages(env)).toEqual(["Copiado al portapapeles."]);
    });

    it("si el portapapeles falla avisa sin romper", async () => {
        Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: { writeText: () => Promise.reject(new Error("no")) },
        });
        const env = await loaded();
        const dialog = await open(env, 0);
        must(byTestId(must(byTestId(dialog, "detail-record")), "copy")).click();
        await settle(env.fixture);
        expect(toastMessages(env)).toEqual(["No se pudo copiar. Selecciona el texto y cópialo."]);
    });

    it("un objeto anidado largo se trunca y se expande con «Ver completo»", async () => {
        const env = await loaded({}, auditPage([entry({ before: null, after: { extra: { text: "x".repeat(300) } } })]));
        const dialog = await open(env, 0);
        const code = () => must(dialog.querySelector("[data-testid='diff-after'] code")).textContent;
        expect(code()).toHaveLength(121);
        must(byTestId(dialog, "expand")).click();
        await settle(env.fixture);
        expect(code().length).toBeGreaterThan(300);
        expect(must(byTestId(dialog, "expand")).textContent.trim()).toBe("Ocultar");
    });

    it("«Ver entradas de este registro» cierra el detalle y aplica entidadId", async () => {
        const env = await loaded();
        const dialog = await open(env, 0);
        must(byTestId(dialog, "view-record")).click();
        await sleep(300);
        await settle(env.fixture);
        expect(document.querySelector("zx-audit-detail-dialog")).toBeNull();
        expect(env.router.url).toBe(`/administracion/auditoria?entidadId=${TARGET_USER}`);
        const request = lastRequest(env);
        expect(param(request, "entidadId")).toBe(TARGET_USER);
        request.flush(auditPage([]));
    });

    it("sin registro afectado no ofrece el enlace", async () => {
        const env = await loaded({}, auditPage([LOGIN_FAILED()]));
        const dialog = await open(env, 0);
        expect(byTestId(dialog, "view-record")).toBeNull();
    });

    it("abrir el detalle no escribe en localStorage ni en sessionStorage ni en consola", async () => {
        const local = vi.spyOn(Storage.prototype, "setItem");
        const log = vi.spyOn(console, "log");
        const error = vi.spyOn(console, "error");
        const env = await loaded();
        await open(env, 0);
        expect(local).not.toHaveBeenCalled();
        expect(log).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
    });
});
