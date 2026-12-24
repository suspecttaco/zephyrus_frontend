import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService, type SessionUser } from "@app/core/auth";
import { ActiveGroup, HOUSEHOLD_STORAGE } from "./active-group.service";
import { ANA_ID, group, groupPage, LUIS_ID } from "./group-fixtures";

const A = group({ id: "a", name: "Alfa" });
const B = group({ id: "b", name: "Beta" });
const C = group({ id: "c", name: "Gamma" });

function sessionUser(id: string | null): SessionUser | null {
    return id === null
        ? null
        : {
              id,
              email: "a@b.c",
              name: "Ana",
              role: "MEMBER",
              createdAt: "2026-12-01T00:00:00.000Z",
              emailVerified: true,
          };
}

function fakeStorage(initial: Record<string, string> = {}) {
    const data = new Map(Object.entries(initial));
    return {
        data,
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => void data.set(key, value),
        removeItem: (key: string) => void data.delete(key),
    } as unknown as Storage & { data: Map<string, string> };
}

function brokenStorage(): Storage {
    const fail = () => {
        throw new Error("storage disabled");
    };
    return { getItem: fail, setItem: fail, removeItem: fail } as unknown as Storage;
}

function setup(options: { userId?: string | null; storage?: Storage | null } = {}) {
    const user = signal<SessionUser | null>(sessionUser(options.userId === undefined ? ANA_ID : options.userId));
    const storage = options.storage === undefined ? fakeStorage() : options.storage;
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { user: user.asReadonly() } },
            { provide: HOUSEHOLD_STORAGE, useValue: storage },
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(ActiveGroup);
    TestBed.tick();
    return { service, http, user, storage };
}

function listRequest(http: HttpTestingController): TestRequest {
    return http.expectOne((request) => request.url === "/api/v1/grupohogares");
}

async function flushList(http: HttpTestingController, groups = [A, B, C]) {
    listRequest(http).flush(groupPage(groups));
    await Promise.resolve();
    await Promise.resolve();
}

describe("ActiveGroup", () => {
    it("carga hasta 100 grupos por nombre y elige el guardado si sigue en la lista", async () => {
        const storage = fakeStorage({ [`zx.household.${ANA_ID}`]: "b" });
        const { service, http } = setup({ storage });
        const request = listRequest(http);
        expect(request.request.params.get("limit")).toBe("100");
        expect(request.request.params.get("sortBy")).toBe("name");
        expect(service.status()).toBe("loading");
        request.flush(groupPage([C, A, B]));
        await Promise.resolve();
        await Promise.resolve();
        expect(service.groups()?.map((item) => item.id)).toEqual(["a", "b", "c"]);
        expect(service.activeId()).toBe("b");
        expect(service.active()?.name).toBe("Beta");
        expect(service.status()).toBe("ready");
    });

    it("un guardado obsoleto cae al primero de la lista y no se reescribe", async () => {
        const storage = fakeStorage({ [`zx.household.${ANA_ID}`]: "ya-no-existe" });
        const { service, http } = setup({ storage });
        await flushList(http);
        expect(service.activeId()).toBe("a");
        expect(storage.data.get(`zx.household.${ANA_ID}`)).toBe("ya-no-existe");
    });

    it("sin guardado elige el primero y con la lista vacía el activo es null", async () => {
        const first = setup();
        await flushList(first.http);
        expect(first.service.activeId()).toBe("a");
        TestBed.resetTestingModule();
        const empty = setup();
        await flushList(empty.http, []);
        expect(empty.service.activeId()).toBeNull();
        expect(empty.service.active()).toBeNull();
        expect(empty.service.status()).toBe("ready");
    });

    it("select guarda bajo la clave del usuario y publica; un id desconocido se ignora", async () => {
        const { service, http, storage } = setup();
        await flushList(http);
        service.select("c");
        expect(service.activeId()).toBe("c");
        expect((storage as unknown as { data: Map<string, string> }).data.get(`zx.household.${ANA_ID}`)).toBe("c");
        service.select("nope");
        expect(service.activeId()).toBe("c");
    });

    it("drop del activo elige el siguiente; del último, el anterior; sin grupos, null y borra la clave", async () => {
        const { service, http, storage } = setup();
        await flushList(http);
        service.select("b");
        service.drop("b");
        expect(service.activeId()).toBe("c");
        service.drop("c");
        expect(service.activeId()).toBe("a");
        service.drop("a");
        expect(service.activeId()).toBeNull();
        expect((storage as unknown as { data: Map<string, string> }).data.has(`zx.household.${ANA_ID}`)).toBe(false);
    });

    it("drop de un grupo que no es el activo deja el activo y registra la baja", async () => {
        const { service, http } = setup();
        await flushList(http);
        service.drop("c");
        expect(service.activeId()).toBe("a");
        expect(service.groups()?.map((item) => item.id)).toEqual(["a", "b"]);
        expect(service.lastDropped()).toEqual({ id: "c", seq: 1 });
    });

    it("upsert actualiza el nombre, inserta ordenado y elige el grupo si no había activo", async () => {
        const { service, http } = setup();
        await flushList(http, []);
        service.upsert(group({ id: "z", name: "Zeta" }));
        expect(service.activeId()).toBe("z");
        service.upsert(group({ id: "a", name: "Alfa" }));
        expect(service.groups()?.map((item) => item.id)).toEqual(["a", "z"]);
        expect(service.activeId()).toBe("z");
        service.upsert(group({ id: "z", name: "Zeta renombrado" }));
        expect(service.active()?.name).toBe("Zeta renombrado");
    });

    it("al cambiar de usuario limpia la lista, vuelve a cargar y usa la clave del otro usuario", async () => {
        const storage = fakeStorage({ [`zx.household.${ANA_ID}`]: "b", [`zx.household.${LUIS_ID}`]: "c" });
        const { service, http, user } = setup({ storage });
        await flushList(http);
        expect(service.activeId()).toBe("b");
        user.set(sessionUser(LUIS_ID));
        TestBed.tick();
        expect(service.groups()).toBeNull();
        expect(service.activeId()).toBeNull();
        await flushList(http);
        expect(service.activeId()).toBe("c");
    });

    it("al cerrar la sesión reset deja el servicio vacío y sin pedir nada", async () => {
        const { service, http, user } = setup();
        await flushList(http);
        user.set(null);
        TestBed.tick();
        expect(service.groups()).toBeNull();
        expect(service.status()).toBe("idle");
        http.expectNone((request) => request.url === "/api/v1/grupohogares");
    });

    it("un almacenamiento roto no rompe la carga ni la selección", async () => {
        const { service, http } = setup({ storage: brokenStorage() });
        await flushList(http);
        expect(service.activeId()).toBe("a");
        expect(() => {
            service.select("b");
        }).not.toThrow();
        expect(service.activeId()).toBe("b");
    });

    it("sin almacenamiento disponible el hogar activo vive en memoria", async () => {
        const { service, http } = setup({ storage: null });
        await flushList(http);
        service.select("b");
        expect(service.activeId()).toBe("b");
    });

    it("una carga fallida deja status error y refresh la reintenta", async () => {
        const { service, http } = setup();
        listRequest(http).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "x" },
        );
        await Promise.resolve();
        await Promise.resolve();
        expect(service.status()).toBe("error");
        service.refresh();
        await flushList(http);
        expect(service.status()).toBe("ready");
        expect(service.groups()).toHaveLength(3);
    });

    it("una respuesta vieja se descarta", async () => {
        const { service, http } = setup();
        const first = listRequest(http);
        service.refresh();
        const second = listRequest(http);
        second.flush(groupPage([B]));
        await Promise.resolve();
        await Promise.resolve();
        first.flush(groupPage([A]));
        await Promise.resolve();
        await Promise.resolve();
        expect(service.groups()?.map((item) => item.id)).toEqual(["b"]);
    });

    it("load es idempotente", async () => {
        const { service, http } = setup();
        await flushList(http);
        service.load();
        http.expectNone((request) => request.url === "/api/v1/grupohogares");
    });
});
