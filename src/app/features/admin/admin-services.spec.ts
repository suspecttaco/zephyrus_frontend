import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal, type Provider, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { ApiError, errorInterceptor } from "@app/core/api";
import { AuthService, type SessionUser } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { ToastService } from "@app/shared";
import { of, throwError } from "rxjs";
import { AdminAccess } from "./admin-access.service";
import { AdminApi } from "./admin-api.service";
import { SingleFlight, classify } from "./admin-outcome";
import { failure, sessionAdmin, ME_URL, USERS_URL, AUDIT_URL } from "./admin-testing";
import { auditQuery } from "./audit/audit-page.component";
import { EMPTY_FILTERS } from "./audit/audit-params";
import { AuditState } from "./audit/audit-state.service";
import { auditPage, entry } from "./audit/audit-fixtures";
import { RoleMutations } from "./users/role-mutations.service";
import { MEMBER_ID, threeRoles, user, userPage } from "./users/users-fixtures";
import { UsersState } from "./users/users-state.service";

const ROLE_URL = `${USERS_URL}/${MEMBER_ID}/rol`;

function configure(initial: SessionUser | null = sessionAdmin(), extra: Provider[] = []) {
    const session = signal<SessionUser | null>(initial);
    const directory = { loadUsers: vi.fn(() => Promise.resolve()) };
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "", pathMatch: "full", children: [] }]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: {
                    user: session,
                    role: signal(session()?.role ?? null),
                    updateUser: vi.fn((next: SessionUser) => {
                        session.set(next);
                    }),
                },
            },
            { provide: MemberDirectory, useValue: directory },
            ...extra,
        ],
    });
    return { session, directory, http: TestBed.inject(HttpTestingController) };
}

const flushError = (http: HttpTestingController, url: string, status: number, method = "GET") => {
    const { body, init } = failure(status);
    http.expectOne((request) => request.url === url && request.method === method).flush(body, init);
};

describe("AdminApi", () => {
    it("usuarios envía página, 20 por página, orden y dirección exactos", () => {
        const { http } = configure();
        TestBed.inject(AdminApi).users({ page: 2, sortBy: "name", order: "asc" }).subscribe();
        const request = http.expectOne((r) => r.url === USERS_URL);
        expect(request.request.params.keys().sort()).toEqual(["limit", "order", "page", "sortBy"]);
        expect(request.request.params.get("page")).toBe("2");
        expect(request.request.params.get("limit")).toBe("20");
        expect(request.request.params.get("sortBy")).toBe("name");
        expect(request.request.params.get("order")).toBe("asc");
    });

    it("changeRole manda un PATCH con { role } y nada más", () => {
        const { http } = configure();
        TestBed.inject(AdminApi).changeRole(MEMBER_ID, "READER").subscribe();
        const request = http.expectOne(ROLE_URL);
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({ role: "READER" });
    });

    it("auditLogs fija sortBy=sequence y envía solo los filtros activos", () => {
        const { http } = configure();
        const api = TestBed.inject(AdminApi);
        api.auditLogs({ page: 1, order: "desc" }).subscribe();
        const bare = http.expectOne((r) => r.url === AUDIT_URL);
        expect(bare.request.params.keys().sort()).toEqual(["limit", "order", "page", "sortBy"]);
        expect(bare.request.params.get("sortBy")).toBe("sequence");
        api.auditLogs({ page: 3, order: "asc", resultado: "denied", accion: "access.denied" }).subscribe();
        const filtered = http.expectOne((r) => r.url === AUDIT_URL);
        expect(filtered.request.params.keys().sort()).toEqual([
            "accion",
            "limit",
            "order",
            "page",
            "resultado",
            "sortBy",
        ]);
        expect(filtered.request.params.get("order")).toBe("asc");
    });

    it("auditQuery traduce los filtros de la URL a la petición sin enviar vacíos", () => {
        const now = new Date("2026-12-16T18:00:00Z");
        expect(auditQuery(EMPTY_FILTERS, now, "America/Mexico_City")).toEqual({ page: 1, order: "desc" });
        expect(
            auditQuery(
                {
                    ...EMPTY_FILTERS,
                    actor: MEMBER_ID,
                    entity: "user",
                    entityId: MEMBER_ID,
                    action: "user.role_changed",
                    outcome: "success",
                    period: "rango",
                    from: "2026-12-01",
                    to: "2026-12-05",
                    order: "antiguas",
                    page: 2,
                },
                now,
                "America/Mexico_City",
            ),
        ).toEqual({
            page: 2,
            order: "asc",
            actor: MEMBER_ID,
            entidad: "user",
            entidadId: MEMBER_ID,
            accion: "user.role_changed",
            resultado: "success",
            from: "2026-12-01T00:00:00-06:00",
            to: "2026-12-06T00:00:00-06:00",
        });
    });
});

describe("classify y SingleFlight", () => {
    const api = (status: number, code: ApiError["code"] = "internal_server_error") => new ApiError(status, code, "x");

    it.each([
        [400, "invalid"],
        [403, "forbidden"],
        [404, "notFound"],
        [409, "conflict"],
    ] as const)("el estado %i es %s", (status, kind) => {
        expect(classify(api(status)).kind).toBe(kind);
    });

    it("429 no es un resultado desconocido; 500, 503 y la red sí", () => {
        expect(classify(api(429, "too_many_requests"))).toMatchObject({ kind: "failed", unknownResult: false });
        expect(classify(api(500))).toMatchObject({ kind: "failed", unknownResult: true });
        expect(classify(api(503))).toMatchObject({ kind: "failed", unknownResult: true });
        expect(classify(api(0, "network_error"))).toMatchObject({ kind: "failed", unknownResult: true });
        expect(classify(new Error("raro"))).toMatchObject({ kind: "failed", unknownResult: true });
    });

    it("un segundo disparo con el primero en vuelo comparte su promesa", async () => {
        const flights = new SingleFlight();
        const send = vi.fn(() => of(1));
        const first = flights.run("k", send);
        const second = flights.run("k", send);
        expect(flights.busy("k")).toBe(true);
        expect(second).toBe(first);
        expect(await first).toEqual({ kind: "ok", value: 1 });
        expect(send).toHaveBeenCalledTimes(1);
        expect(flights.busy("k")).toBe(false);
        const failed = await flights.run("k", () => throwError(() => api(409, "conflict")));
        expect(failed.kind).toBe("conflict");
    });
});

describe("AdminAccess", () => {
    it("ante un 403 consulta /auth/me una sola vez aunque lleguen varios a la vez", async () => {
        const { http, session } = configure();
        const access = TestBed.inject(AdminAccess);
        const first = access.handleForbidden();
        const second = access.handleForbidden();
        http.expectOne(ME_URL).flush(sessionAdmin());
        expect(await first).toBe("still-admin");
        expect(await second).toBe("still-admin");
        http.verify();
        expect(session()?.role).toBe("HOUSEHOLD_ADMIN");
    });

    it("con el rol degradado actualiza la sesión, avisa y navega a «/»", async () => {
        const { http, session } = configure();
        const router = TestBed.inject(Router);
        const navigate = vi.spyOn(router, "navigateByUrl");
        const result = TestBed.inject(AdminAccess).handleForbidden();
        http.expectOne(ME_URL).flush(sessionAdmin({ role: "MEMBER" }));
        expect(await result).toBe("demoted");
        expect(session()?.role).toBe("MEMBER");
        expect(navigate).toHaveBeenCalledWith("/");
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => [toast.variant, toast.message]),
        ).toEqual([["warning", "Tu rol cambió y ya no tienes acceso a esta sección."]]);
    });

    it("si /auth/me falla no toca la sesión ni avisa", async () => {
        const { http, session } = configure();
        const result = TestBed.inject(AdminAccess).handleForbidden();
        flushError(http, ME_URL, 500);
        expect(await result).toBe("unknown");
        expect(session()?.role).toBe("HOUSEHOLD_ADMIN");
        expect(TestBed.inject(ToastService).toasts()).toHaveLength(0);
    });

    it("tras terminar una consulta, otra 403 vuelve a consultar", async () => {
        const { http } = configure();
        const access = TestBed.inject(AdminAccess);
        const first = access.handleForbidden();
        http.expectOne(ME_URL).flush(sessionAdmin());
        await first;
        const second = access.handleForbidden();
        http.expectOne(ME_URL).flush(sessionAdmin());
        await second;
    });
});

describe("UsersState y AuditState", () => {
    function state<T>(token: Type<T>) {
        const env = configure(sessionAdmin(), [UsersState, AuditState]);
        return { ...env, state: TestBed.inject(token) };
    }

    it("una respuesta tardía no pisa a la actual", () => {
        const { state: users, http } = state(UsersState);
        users.load({ page: 1, sortBy: "createdAt", order: "desc" });
        users.load({ page: 2, sortBy: "createdAt", order: "desc" });
        const [stale, current] = http.match((r) => r.url === USERS_URL);
        current.flush(userPage([user({ name: "Actual" })], { page: 2 }));
        stale.flush(userPage([user({ name: "Vieja" })], { page: 1 }));
        expect(users.list.state().data?.data[0]?.name).toBe("Actual");
    });

    it("recargar con datos previos los conserva si falla y marca el aviso", () => {
        const { state: users, http } = state(UsersState);
        users.load({ page: 1, sortBy: "createdAt", order: "desc" });
        http.expectOne((r) => r.url === USERS_URL).flush(userPage(threeRoles()));
        users.reload();
        expect(users.list.reloading()).toBe(true);
        flushError(http, USERS_URL, 500);
        expect(users.list.state().data?.data).toHaveLength(3);
        expect(users.list.state().status).toBe("ready");
        expect(users.list.reloadFailed()).toBe(true);
        expect(users.list.reloading()).toBe(false);
        users.reload();
        http.expectOne((r) => r.url === USERS_URL).flush(userPage(threeRoles()));
        expect(users.list.reloadFailed()).toBe(false);
    });

    it("applyRole sustituye la fila sin pedir la página", () => {
        const { state: users, http } = state(UsersState);
        users.load({ page: 1, sortBy: "createdAt", order: "desc" });
        http.expectOne((r) => r.url === USERS_URL).flush(userPage(threeRoles()));
        users.applyRole(user({ id: MEMBER_ID, role: "READER" }));
        expect(users.list.state().data?.data.find((row) => row.id === MEMBER_ID)?.role).toBe("READER");
        http.verify();
    });

    it("cambiar el usuario de la sesión descarta lo cargado", () => {
        const { state: users, http, session } = state(UsersState);
        users.load({ page: 1, sortBy: "createdAt", order: "desc" });
        http.expectOne((r) => r.url === USERS_URL).flush(userPage(threeRoles()));
        session.set(sessionAdmin({ id: "99999999-9999-4999-8999-999999999999" }));
        TestBed.tick();
        expect(users.list.state().data).toBeNull();
        expect(users.list.state().status).toBe("idle");
    });

    it("un 403 en la lista consulta /auth/me una sola vez; en la bitácora también", async () => {
        const { state: users, http } = state(UsersState);
        users.load({ page: 1, sortBy: "createdAt", order: "desc" });
        flushError(http, USERS_URL, 403);
        http.expectOne(ME_URL).flush(sessionAdmin());
        await new Promise((resolve) => setTimeout(resolve, 0));
        const audit = TestBed.inject(AuditState);
        audit.load({ page: 1, order: "desc" });
        flushError(http, AUDIT_URL, 403);
        http.expectOne(ME_URL).flush(sessionAdmin({ role: "MEMBER" }));
        await new Promise((resolve) => setTimeout(resolve, 0));
        http.verify();
    });

    it("la bitácora carga, recarga con datos previos y reporta el fallo sin borrarlos", () => {
        const { state: audit, http } = state(AuditState);
        audit.load({ page: 1, order: "desc" });
        http.expectOne((r) => r.url === AUDIT_URL).flush(auditPage([entry()]));
        audit.reload();
        flushError(http, AUDIT_URL, 500);
        expect(audit.list.state().data?.data).toHaveLength(1);
        expect(audit.list.reloadFailed()).toBe(true);
    });
});

describe("RoleMutations", () => {
    function setup() {
        const env = configure(sessionAdmin(), [UsersState, RoleMutations]);
        const users = TestBed.inject(UsersState);
        users.load({ page: 1, sortBy: "createdAt", order: "desc" });
        env.http.expectOne((r) => r.url === USERS_URL).flush(userPage(threeRoles()));
        return { ...env, users, mutations: TestBed.inject(RoleMutations), target: threeRoles()[1] ?? user() };
    }

    it("200: aplica el rol devuelto, refresca el directorio y avisa con el nombre y el rol", async () => {
        const { mutations, http, users, directory, target } = setup();
        const done = mutations.change(target, "READER");
        const request = http.expectOne(ROLE_URL);
        expect(request.request.body).toEqual({ role: "READER" });
        request.flush({ ...target, role: "READER" });
        expect((await done).kind).toBe("ok");
        expect(users.list.state().data?.data.find((row) => row.id === target.id)?.role).toBe("READER");
        expect(directory.loadUsers).toHaveBeenCalledWith(true);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => [toast.variant, toast.message]),
        ).toEqual([["success", "Luis Prueba ahora es Lector."]]);
    });

    it("una doble pulsación envía un solo PATCH", async () => {
        const { mutations, http, target } = setup();
        const first = mutations.change(target, "READER");
        const second = mutations.change(target, "READER");
        http.expectOne(ROLE_URL).flush({ ...target, role: "READER" });
        await Promise.all([first, second]);
        http.verify();
    });

    it("409: no cambia nada y recarga la página sin borrar la lista", async () => {
        const { mutations, http, users, target } = setup();
        const done = mutations.change(target, "HOUSEHOLD_ADMIN");
        flushError(http, ROLE_URL, 409, "PATCH");
        expect((await done).kind).toBe("conflict");
        http.expectOne((r) => r.url === USERS_URL).flush(userPage(threeRoles()));
        expect(users.list.state().data?.data).toHaveLength(3);
        expect(TestBed.inject(ToastService).toasts()).toHaveLength(0);
    });

    it("404: avisa «Esa persona ya no existe.», recarga la lista y el directorio", async () => {
        const { mutations, http, directory, target } = setup();
        const done = mutations.change(target, "READER");
        flushError(http, ROLE_URL, 404, "PATCH");
        expect((await done).kind).toBe("notFound");
        http.expectOne((r) => r.url === USERS_URL).flush(userPage(threeRoles().slice(0, 2)));
        expect(directory.loadUsers).toHaveBeenCalledWith(true);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        ).toEqual(["Esa persona ya no existe."]);
    });

    it("400 se devuelve como inválido sin recargar", async () => {
        const { mutations, http, target } = setup();
        const done = mutations.change(target, "READER");
        flushError(http, ROLE_URL, 400, "PATCH");
        expect((await done).kind).toBe("invalid");
        http.verify();
    });

    it("403 delega en el control de acceso", async () => {
        const { mutations, http, target } = setup();
        const done = mutations.change(target, "READER");
        flushError(http, ROLE_URL, 403, "PATCH");
        await new Promise((resolve) => setTimeout(resolve, 0));
        http.expectOne(ME_URL).flush(sessionAdmin());
        expect((await done).kind).toBe("forbidden");
    });

    it("429 no recarga; 500 y la red sí, porque el resultado puede ser otro", async () => {
        const { mutations, http, target } = setup();
        const throttled = mutations.change(target, "READER");
        flushError(http, ROLE_URL, 429, "PATCH");
        expect(await throttled).toMatchObject({ kind: "failed", unknownResult: false });
        http.verify();
        const broken = mutations.change(target, "READER");
        flushError(http, ROLE_URL, 500, "PATCH");
        expect(await broken).toMatchObject({ kind: "failed", unknownResult: true });
        http.expectOne((r) => r.url === USERS_URL).flush(userPage(threeRoles()));
        const offline = mutations.change(target, "READER");
        http.expectOne(ROLE_URL).error(new ProgressEvent("error"));
        expect(await offline).toMatchObject({ kind: "failed", unknownResult: true });
        http.expectOne((r) => r.url === USERS_URL).flush(userPage(threeRoles()));
    });
});
