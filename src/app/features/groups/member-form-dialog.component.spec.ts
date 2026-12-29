import { TestBed } from "@angular/core/testing";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ANA_ID, group, GROUP_ID, LUIS_ID, member, REA_ID, trio } from "@app/core/groups/group-fixtures";
import { ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import { failure, GROUPS_URL, mountDialog, resetBody, settle, testAuth } from "./groups-testing";
import { MemberFormDialogComponent } from "./member-form-dialog.component";

const MEMBERS_URL = `${GROUPS_URL}/${GROUP_ID}/miembros`;
const toasts = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);
const USERS_URL = "/api/v1/usuarios";
const SYSTEM_ID = "99999999-9999-4999-8999-999999999999";

async function setup(role: GlobalRole = "MEMBER", me = ANA_ID, members = trio(), id = GROUP_ID) {
    const v = mountDialog(MemberFormDialogComponent, { id }, role, [
        { provide: AuthService, useValue: testAuth(role, me) },
    ]);
    await settle(v.fixture);
    if (id === GROUP_ID) {
        v.http.expectOne(`${GROUPS_URL}/${GROUP_ID}`).flush(group());
        v.http.expectOne(MEMBERS_URL).flush({ data: members });
        await settle(v.fixture);
    }
    return v;
}

const usersPage = (total = 3) => ({
    data: [
        {
            id: ANA_ID,
            name: "Ana Gómez",
            email: "ana@example.com",
            role: "MEMBER",
            createdAt: "x",
            emailVerified: true,
        },
        {
            id: LUIS_ID,
            name: "Luis Pérez",
            email: "luis@example.com",
            role: "MEMBER",
            createdAt: "x",
            emailVerified: true,
        },
        { id: REA_ID, name: "Rea Díaz", email: "rea@example.com", role: "READER", createdAt: "x", emailVerified: true },
        {
            id: "ffffffff-ffff-4fff-8fff-ffffffff0001",
            name: "Zoe Ruiz",
            email: "zoe@example.com",
            role: "MEMBER",
            createdAt: "x",
            emailVerified: true,
        },
    ],
    page: 1,
    limit: 100,
    total,
    totalPages: 1,
});

afterEach(() => {
    TestBed.inject(ToastService).clear();
    resetBody();
});

const FIELD = "Correo";
const EMAIL = "luis@example.com";
const submitButton = (el: HTMLElement) => query(el, "button[type='submit']") as HTMLButtonElement;
const panel = (el: HTMLElement) => query(el, "[data-testid='form-error-panel']").textContent.trim();
const notAddable = (reason?: string) =>
    failure(422, "member_not_addable", [{ field: "email", message: "backend text", ...(reason ? { reason } : {}) }]);

async function send(v: Awaited<ReturnType<typeof setup>>, email = EMAIL) {
    v.type(FIELD, email);
    await v.submit();
    return v.http.expectOne(MEMBERS_URL);
}

async function reply(v: Awaited<ReturnType<typeof setup>>, response: ReturnType<typeof failure>, headers = {}) {
    const request = await send(v);
    request.flush(response.body, { ...response.init, headers });
    await settle(v.fixture);
}

describe("MemberFormDialogComponent", () => {
    it("muestra el campo Correo con su ayuda y foco inicial, el rol «Miembro» y los botones", async () => {
        const v = await setup();
        expect(query(v.el, "h2").textContent.trim()).toBe("Agregar miembro");
        expect(v.el.textContent).toContain("Se agregará a Familia Gómez.");
        expect(v.el.textContent).toContain("La persona debe tener una cuenta con su correo confirmado.");
        expect(v.field(FIELD).type).toBe("email");
        expect(v.field(FIELD).getAttribute("placeholder")).toBe("Ej. ana@ejemplo.com");
        expect(v.field(FIELD).closest("zx-text-field")?.hasAttribute("data-autofocus")).toBe(true);
        expect(document.activeElement).toBe(v.field(FIELD));
        expect(v.has("Identificador de la persona")).toBe(false);
        expect(v.field("Rol").value).toBe("MEMBER");
        expect([...v.field("Rol").querySelectorAll("option")].map((o) => o.textContent.trim())).toEqual([
            "Miembro",
            "Administrador del hogar",
            "Lector",
        ]);
        expect(submitButton(v.el).textContent.trim()).toBe("Agregar");
        expect(v.el.querySelector("zx-user-picker")).toBeNull();
    });

    it.each(["", "abc", "  ", "a@b"])("el correo %j se valida en el cliente sin petición", async (value) => {
        const v = await setup();
        v.type(FIELD, value);
        await v.submit();
        v.http.expectNone(MEMBERS_URL);
        expect(v.errors(FIELD)).toEqual(["Escribe un correo válido."]);
    });

    it("envía { email, role } sin espacios y con 201 avisa con el nombre de la respuesta", async () => {
        const v = await setup();
        const request = await send(v, ` ${EMAIL} `);
        expect(request.request.method).toBe("POST");
        expect(request.request.body).toEqual({ email: EMAIL, role: "MEMBER" });
        request.flush(member(LUIS_ID, "MEMBER"), { status: 201, statusText: "Created" });
        await settle(v.fixture);
        expect(toasts()).toContain("Luis se agregó al grupo.");
        expect(v.complete).toHaveBeenCalledWith({ type: "member-saved", id: GROUP_ID });
    });

    it("el rol elegido viaja tal cual", async () => {
        const v = await setup();
        v.choose("Rol", "READER");
        const request = await send(v);
        expect(request.request.body).toEqual({ email: EMAIL, role: "READER" });
        request.flush(member(LUIS_ID, "READER"), { status: 201, statusText: "Created" });
    });

    it.each([
        ["user_not_found", "Este usuario no existe"],
        ["email_not_verified", "Este usuario aún no ha confirmado su correo"],
        [undefined, "No se puede agregar a esta persona."],
    ])("un 422 member_not_addable con reason %s se explica en el campo", async (reason, text) => {
        const v = await setup();
        await reply(v, notAddable(reason));
        expect(v.errors(FIELD)).toEqual([text]);
        expect(v.field(FIELD).value).toBe(EMAIL);
        expect(v.el.textContent).not.toContain("backend text");
        expect(v.complete).not.toHaveBeenCalled();
    });

    it("un 422 de otro código por correo se explica en el panel", async () => {
        const v = await setup();
        await reply(v, failure(422, "unprocessable_entity"));
        expect(panel(v.el)).toContain("No pudimos procesar la solicitud.");
    });

    it("un 409 dice en el campo que esa persona ya pertenece al grupo", async () => {
        const v = await setup();
        await reply(v, failure(409));
        expect(v.errors(FIELD)).toEqual(["Esa persona ya pertenece al grupo."]);
    });

    it("un 400 sobre email se pinta en el campo y sin campo en el panel", async () => {
        const v = await setup();
        await reply(v, failure(400, "invalid_request", [{ field: "email", message: "Invalid format." }]));
        expect(v.errors(FIELD)).toEqual(["Escribe un correo válido."]);
        v.type(FIELD, "otra@example.com");
        await reply(v, failure(400, "invalid_request", [{ field: "body", message: "Invalid value." }]));
        expect(panel(v.el)).toContain("Revisa los datos");
    });

    describe("429", () => {
        afterEach(() => {
            vi.useRealTimers();
        });

        it.each([
            [{ "Retry-After": "125" }, "02:05", 125],
            [{}, "01:00", 60],
        ])("muestra la cuenta atrás (%j), bloquea el envío y avisa al terminar", async (headers, clock, seconds) => {
            const v = await setup();
            v.type(FIELD, EMAIL);
            await v.submit();
            const request = v.http.expectOne(MEMBERS_URL);
            vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
            const { body, init } = failure(429, "too_many_requests");
            request.flush(body, { ...init, headers });
            for (let i = 0; i < 12; i++) {
                await Promise.resolve();
            }
            v.fixture.detectChanges();
            expect(panel(v.el).replace(/\s+/g, " ")).toContain(
                `Hiciste demasiadas altas por correo. Vuelve a intentarlo en ${clock}.`,
            );
            expect(submitButton(v.el).getAttribute("aria-disabled")).toBe("true");
            v.el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            v.http.expectNone(MEMBERS_URL);
            vi.advanceTimersByTime(seconds * 1000);
            v.fixture.detectChanges();
            expect(panel(v.el)).toContain("Ya puedes intentarlo de nuevo.");
            expect(submitButton(v.el).getAttribute("aria-disabled")).toBeNull();
            v.http.expectNone(MEMBERS_URL);
        });
    });

    it("un 500 conserva el panel de error general", async () => {
        const v = await setup();
        await reply(v, failure(500, "internal_server_error"));
        expect(panel(v.el)).toContain("Algo salió mal de nuestro lado.");
    });

    it("un 403 muestra dentro del marco que solo el administrador puede agregar, con «Cerrar»", async () => {
        const v = await setup();
        await reply(v, failure(403, "forbidden"));
        expect(query(v.el, "zx-error-state").textContent).toContain(
            "Solo el administrador del hogar puede agregar miembros.",
        );
        expect(v.el.querySelector("form")).toBeNull();
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        expect(v.complete).not.toHaveBeenCalled();
    });

    it("un 404 al agregar muestra «No encontramos este grupo»", async () => {
        const v = await setup();
        await reply(v, failure(404, "not_found"));
        expect(v.el.textContent).toContain("No encontramos este grupo");
    });

    it("el envío es único y el botón muestra carga", async () => {
        const v = await setup();
        v.type(FIELD, EMAIL);
        const form = v.el.querySelector("form");
        form?.dispatchEvent(new Event("submit", { cancelable: true }));
        form?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(v.fixture);
        expect(submitButton(v.el).getAttribute("aria-busy")).toBe("true");
        const requests = v.http.match(MEMBERS_URL);
        expect(requests).toHaveLength(1);
        requests[0]?.flush(member(LUIS_ID, "MEMBER"), { status: 201, statusText: "Created" });
    });

    it("un miembro sin gestión no ve el formulario: «No puedes agregar miembros» con el motivo y «Cerrar»", async () => {
        const v = await setup("MEMBER", LUIS_ID);
        const state = query(v.el, "zx-error-state");
        expect(state.textContent).toContain("No puedes agregar miembros");
        expect(state.textContent).toContain("Solo el administrador del hogar puede agregar miembros.");
        expect(v.el.querySelector("form")).toBeNull();
        [...state.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cerrar")?.click();
        expect(v.requestClose).toHaveBeenCalledTimes(1);
    });

    it("un id que no es UUID muestra el estado sin petición", async () => {
        const v = await setup("MEMBER", ANA_ID, trio(), "abc");
        v.http.expectNone((r) => r.url.startsWith(`${GROUPS_URL}/`));
        expect(v.el.textContent).toContain("No encontramos este grupo");
    });

    it("hasUnsavedChanges es verdadero con un correo escrito o con otro rol", async () => {
        const v = await setup();
        const dialog = v.fixture.componentInstance;
        expect(dialog.hasUnsavedChanges()).toBe(false);
        v.type(FIELD, EMAIL);
        expect(dialog.hasUnsavedChanges()).toBe(true);
        v.type(FIELD, "");
        expect(dialog.hasUnsavedChanges()).toBe(false);
        v.choose("Rol", "READER");
        expect(dialog.hasUnsavedChanges()).toBe(true);
    });

    it.each(["MEMBER", "READER"] as const)(
        "el administrador del sistema que es %s del hogar no ve el formulario ni pide usuarios",
        async (role) => {
            const v = await setup("SYSTEM_ADMIN", SYSTEM_ID, [member(ANA_ID, "GROUP_ADMIN"), member(SYSTEM_ID, role)]);
            expect(v.el.textContent).toContain("No puedes agregar miembros");
            expect(v.el.querySelector("form")).toBeNull();
            v.http.expectNone((r) => r.url === USERS_URL);
        },
    );

    describe("administrador del sistema que administra el hogar", () => {
        async function adminSetup() {
            const v = await setup("SYSTEM_ADMIN", SYSTEM_ID, [
                member(SYSTEM_ID, "GROUP_ADMIN"),
                member(ANA_ID, "GROUP_ADMIN"),
                member(REA_ID, "READER"),
            ]);
            return v;
        }

        it("pide la lista de usuarios (100 por nombre) y excluye a quienes ya son miembros", async () => {
            const v = await adminSetup();
            const request = v.http.expectOne((r) => r.url === USERS_URL);
            expect(request.request.params.get("limit")).toBe("100");
            expect(request.request.params.get("sortBy")).toBe("name");
            request.flush(usersPage(4));
            await settle(v.fixture);
            const options = [...v.field("Persona").querySelectorAll("option")].map((o) => o.textContent.trim());
            expect(options).toEqual([
                "Elige a una persona",
                "Luis Pérez · luis@example.com",
                "Zoe Ruiz · zoe@example.com",
            ]);
        });

        async function withUsers() {
            const v = await adminSetup();
            v.http.expectOne((r) => r.url === USERS_URL).flush(usersPage(4));
            await settle(v.fixture);
            return v;
        }

        it("elegir persona vacía el correo y envía { userId, role }; el aviso usa el nombre de la respuesta", async () => {
            const v = await withUsers();
            v.type(FIELD, EMAIL);
            v.choose("Persona", LUIS_ID);
            await settle(v.fixture);
            expect(v.field(FIELD).value).toBe("");
            expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
            await v.submit();
            const request = v.http.expectOne(MEMBERS_URL);
            expect(request.request.body).toEqual({ userId: LUIS_ID, role: "MEMBER" });
            request.flush(member(LUIS_ID, "MEMBER", { name: "Luis Pérez" }), { status: 201, statusText: "Created" });
            await settle(v.fixture);
            expect(toasts()).toContain("Luis Pérez se agregó al grupo.");
        });

        it("escribir un correo quita la selección y envía solo el correo", async () => {
            const v = await withUsers();
            v.choose("Persona", LUIS_ID);
            v.type(FIELD, EMAIL);
            await settle(v.fixture);
            expect(v.field("Persona").value).toBe("");
            await v.submit();
            const request = v.http.expectOne(MEMBERS_URL);
            expect(request.request.body).toEqual({ email: EMAIL, role: "MEMBER" });
        });

        it.each([
            [409, "conflict", "Esa persona ya pertenece al grupo."],
            [422, "unprocessable_entity", "Esa persona ya no existe. Actualiza la lista."],
        ])("un %i por lista se explica en la lista, que recibe el foco", async (status, code, text) => {
            const v = await withUsers();
            v.choose("Persona", LUIS_ID);
            await v.submit();
            const { body, init } = failure(status, code);
            v.http.expectOne(MEMBERS_URL).flush(body, init);
            await settle(v.fixture);
            expect(v.errors("Persona")).toEqual([text]);
            expect(v.errors(FIELD)).toEqual([]);
            expect(document.activeElement).toBe(v.field("Persona"));
        });

        it("con más usuarios que los cargados ofrece «Cargar más personas»", async () => {
            const v = await adminSetup();
            v.http.expectOne((r) => r.url === USERS_URL).flush(usersPage(250));
            await settle(v.fixture);
            const more = [...v.el.querySelectorAll("button")].find((b) =>
                b.textContent.includes("Cargar más personas"),
            );
            expect(more).toBeDefined();
            more?.click();
            await settle(v.fixture);
            const request = v.http.expectOne((r) => r.url === USERS_URL);
            expect(request.request.params.get("page")).toBe("2");
            request.flush(usersPage(250));
        });

        it("un fallo de la lista permite reintentar y el correo sigue disponible", async () => {
            const v = await adminSetup();
            const { body, init } = failure(500, "internal_server_error");
            v.http.expectOne((r) => r.url === USERS_URL).flush(body, init);
            await settle(v.fixture);
            expect(query(v.el, "zx-user-picker zx-alert").textContent).toContain(
                "No pudimos cargar la lista de personas.",
            );
            expect(v.has(FIELD)).toBe(true);
        });
    });
});

describe("MemberFormDialogComponent: topes (F66)", () => {
    const limit = (resource: string) =>
        failure(409, "limit_reached", [{ field: "limit", message: "x", resource, limit: 10 }] as never);

    it("el tope de hogares habla de la persona añadida y no marca el correo como miembro", async () => {
        const v = await setup();
        await reply(v, limit("households"));
        expect(panel(v.el)).toContain("Esa persona ya pertenece a 10 hogares, el máximo.");
        expect(v.errors(FIELD)).toEqual([]);
        expect(v.field(FIELD).value).toBe(EMAIL);
    });

    it("el cupo agotado no arranca la cuenta atrás de altas y deja enviar", async () => {
        const v = await setup();
        await reply(v, failure(429, "write_quota_exceeded"), { "Retry-After": "90" });
        expect(panel(v.el)).toContain("Vuelve a intentarlo en 01:30.");
        expect(panel(v.el)).not.toContain("altas por correo");
        expect(submitButton(v.el).getAttribute("aria-disabled")).toBeNull();
        expect(v.field(FIELD).value).toBe(EMAIL);
    });
});
