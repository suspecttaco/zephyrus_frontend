import { TestBed } from "@angular/core/testing";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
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

describe("MemberFormDialogComponent", () => {
    it("muestra el identificador con su ayuda, el rol «Miembro» por omisión y los botones", async () => {
        const v = await setup();
        expect(query(v.el, "h2").textContent.trim()).toBe("Agregar miembro");
        expect(v.el.textContent).toContain("Se agregará a Familia Gómez.");
        expect(v.el.textContent).toContain("Pídele que lo copie desde su Perfil.");
        expect(v.field("Identificador de la persona").getAttribute("placeholder")).toBe("Ej. usr_9f3a...");
        expect(v.field("Identificador de la persona").className).toContain("font-mono");
        expect(v.field("Rol").value).toBe("MEMBER");
        expect([...v.field("Rol").querySelectorAll("option")].map((o) => o.textContent.trim())).toEqual([
            "Miembro",
            "Administrador",
            "Lector",
        ]);
        expect(v.el.querySelector("button[type='submit']")?.textContent.trim()).toBe("Agregar");
        expect(v.el.querySelector("zx-user-picker")).toBeNull();
    });

    it.each(["", "abc", "  "])("el identificador %j se valida en el cliente sin petición", async (value) => {
        const v = await setup();
        v.type("Identificador de la persona", value);
        await v.submit();
        v.http.expectNone(MEMBERS_URL);
        expect(v.errors("Identificador de la persona")).toEqual([
            "Escribe el identificador completo, como aparece en el perfil de la persona.",
        ]);
    });

    it("envía { userId, role: MEMBER } exacto y con 201 avisa y completa con member-saved", async () => {
        const v = await setup();
        v.type("Identificador de la persona", ` ${LUIS_ID} `);
        await v.submit();
        const request = v.http.expectOne(MEMBERS_URL);
        expect(request.request.method).toBe("POST");
        expect(request.request.body).toEqual({ userId: LUIS_ID, role: "MEMBER" });
        request.flush(member(LUIS_ID, "MEMBER"), { status: 201, statusText: "Created" });
        await settle(v.fixture);
        expect(toasts()).toContain("La persona se agregó al grupo.");
        expect(v.complete).toHaveBeenCalledWith({ type: "member-saved", id: GROUP_ID });
    });

    it("el rol elegido viaja tal cual", async () => {
        const v = await setup();
        v.type("Identificador de la persona", LUIS_ID);
        v.choose("Rol", "READER");
        await v.submit();
        const request = v.http.expectOne(MEMBERS_URL);
        expect(request.request.body).toEqual({ userId: LUIS_ID, role: "READER" });
        request.flush(member(LUIS_ID, "READER"), { status: 201, statusText: "Created" });
    });

    it("un 422 dice que no existe ninguna persona con ese identificador, en el campo", async () => {
        const v = await setup();
        v.type("Identificador de la persona", LUIS_ID);
        await v.submit();
        const { body, init } = failure(422, "unprocessable_entity");
        v.http.expectOne(MEMBERS_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.errors("Identificador de la persona")).toEqual(["No existe ninguna persona con ese identificador."]);
        expect(v.el.textContent).not.toContain("backend text");
    });

    it("un 409 dice que esa persona ya pertenece al grupo", async () => {
        const v = await setup();
        v.type("Identificador de la persona", LUIS_ID);
        await v.submit();
        const { body, init } = failure(409);
        v.http.expectOne(MEMBERS_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.errors("Identificador de la persona")).toEqual(["Esa persona ya pertenece al grupo."]);
    });

    it("un 400 por userId se traduce con el catálogo", async () => {
        const v = await setup();
        v.type("Identificador de la persona", LUIS_ID);
        await v.submit();
        const { body, init } = failure(400, "invalid_request", [{ field: "userId", message: "Invalid format." }]);
        v.http.expectOne(MEMBERS_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.errors("Identificador de la persona")).toEqual([
            "Escribe el identificador completo, como aparece en el perfil de la persona.",
        ]);
    });

    it("un 403 muestra dentro del marco que solo el administrador puede agregar, con «Cerrar»", async () => {
        const v = await setup();
        v.type("Identificador de la persona", LUIS_ID);
        await v.submit();
        const { body, init } = failure(403, "forbidden");
        v.http.expectOne(MEMBERS_URL).flush(body, init);
        await settle(v.fixture);
        expect(query(v.el, "zx-error-state").textContent).toContain(
            "Solo el administrador del grupo puede agregar miembros.",
        );
        expect(v.el.querySelector("form")).toBeNull();
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        expect(v.complete).not.toHaveBeenCalled();
    });

    it("un 404 al agregar muestra «No encontramos este grupo»", async () => {
        const v = await setup();
        v.type("Identificador de la persona", LUIS_ID);
        await v.submit();
        const { body, init } = failure(404, "not_found");
        v.http.expectOne(MEMBERS_URL).flush(body, init);
        await settle(v.fixture);
        expect(v.el.textContent).toContain("No encontramos este grupo");
    });

    it("el envío es único y el botón muestra carga", async () => {
        const v = await setup();
        v.type("Identificador de la persona", LUIS_ID);
        const form = v.el.querySelector("form");
        form?.dispatchEvent(new Event("submit", { cancelable: true }));
        form?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(v.fixture);
        expect(v.el.querySelector("button[type='submit']")?.getAttribute("aria-busy")).toBe("true");
        const requests = v.http.match(MEMBERS_URL);
        expect(requests).toHaveLength(1);
        requests[0]?.flush(member(LUIS_ID, "MEMBER"), { status: 201, statusText: "Created" });
    });

    it("un miembro sin gestión no ve el formulario: «No puedes agregar miembros» con el motivo y «Cerrar»", async () => {
        const v = await setup("MEMBER", LUIS_ID);
        const state = query(v.el, "zx-error-state");
        expect(state.textContent).toContain("No puedes agregar miembros");
        expect(state.textContent).toContain("Solo el administrador del grupo puede agregar miembros.");
        expect(v.el.querySelector("form")).toBeNull();
        [...state.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cerrar")?.click();
        expect(v.requestClose).toHaveBeenCalledTimes(1);
    });

    it("un id que no es UUID muestra el estado sin petición", async () => {
        const v = await setup("MEMBER", ANA_ID, trio(), "abc");
        v.http.expectNone((r) => r.url.startsWith(`${GROUPS_URL}/`));
        expect(v.el.textContent).toContain("No encontramos este grupo");
    });

    it("hasUnsavedChanges es verdadero con un identificador escrito o con otro rol", async () => {
        const v = await setup();
        const dialog = v.fixture.componentInstance;
        expect(dialog.hasUnsavedChanges()).toBe(false);
        v.type("Identificador de la persona", LUIS_ID);
        expect(dialog.hasUnsavedChanges()).toBe(true);
        v.type("Identificador de la persona", "");
        expect(dialog.hasUnsavedChanges()).toBe(false);
        v.choose("Rol", "READER");
        expect(dialog.hasUnsavedChanges()).toBe(true);
    });

    describe("administrador global", () => {
        async function adminSetup() {
            const v = await setup("HOUSEHOLD_ADMIN", SYSTEM_ID, [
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

        it("elegir a una persona llena el identificador y el aviso usa su nombre", async () => {
            const v = await adminSetup();
            v.http.expectOne((r) => r.url === USERS_URL).flush(usersPage(4));
            await settle(v.fixture);
            v.choose("Persona", LUIS_ID);
            await settle(v.fixture);
            expect(v.field("Identificador de la persona").value).toBe(LUIS_ID);
            await v.submit();
            const request = v.http.expectOne(MEMBERS_URL);
            expect(request.request.body).toEqual({ userId: LUIS_ID, role: "MEMBER" });
            request.flush(member(LUIS_ID, "MEMBER"), { status: 201, statusText: "Created" });
            await settle(v.fixture);
            expect(toasts()).toContain("Luis Pérez se agregó al grupo.");
            expect(TestBed.inject(MemberDirectory).nameOf(LUIS_ID)).toBe("Luis Pérez");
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

        it("un fallo de la lista permite reintentar y el identificador sigue disponible", async () => {
            const v = await adminSetup();
            const { body, init } = failure(500, "internal_server_error");
            v.http.expectOne((r) => r.url === USERS_URL).flush(body, init);
            await settle(v.fixture);
            expect(query(v.el, "zx-user-picker zx-alert").textContent).toContain(
                "No pudimos cargar la lista de personas.",
            );
            expect(v.has("Identificador de la persona")).toBe(true);
        });
    });
});
