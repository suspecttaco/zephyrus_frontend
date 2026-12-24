import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID, trio } from "./group-fixtures";
import { fallbackName, MemberDirectory } from "./member-directory.service";

function user(id: string, role: GlobalRole): SessionUser {
    return { id, email: "a@b.c", name: "Ana Gómez", role, createdAt: "2026-12-01T00:00:00.000Z", emailVerified: true };
}

function setup(role: GlobalRole = "MEMBER") {
    const session = signal<SessionUser | null>(user(ANA_ID, role));
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: { user: session.asReadonly(), role: signal(role).asReadonly() },
            },
        ],
    });
    const directory = TestBed.inject(MemberDirectory);
    TestBed.tick();
    return { directory, http: TestBed.inject(HttpTestingController), session };
}

const settle = async () => {
    for (let i = 0; i < 4; i++) {
        await Promise.resolve();
    }
};

const usersPage = (names: [string, string][], total = names.length) => ({
    data: names.map(([id, name]) => ({
        id,
        name,
        email: `${name.toLowerCase()}@example.com`,
        role: "MEMBER",
        createdAt: "2026-12-01T00:00:00.000Z",
        emailVerified: true,
    })),
    page: 1,
    limit: 100,
    total,
    totalPages: 1,
});

describe("MemberDirectory: nombres", () => {
    it("la persona de la sesión se resuelve por su nombre", () => {
        const { directory } = setup();
        expect(directory.nameOf(ANA_ID)).toBe("Ana Gómez");
        expect(directory.knownName(ANA_ID)).toBe("Ana Gómez");
    });

    it("otra persona sin datos se muestra como «Miembro ·» con los cuatro últimos caracteres", () => {
        const { directory } = setup();
        expect(directory.nameOf(LUIS_ID)).toBe("Miembro ·c3d4");
        expect(fallbackName(REA_ID)).toBe("Miembro ·e5f6");
        expect(directory.knownName(LUIS_ID)).toBeNull();
    });

    it("el nombre recordado al agregar se reutiliza durante la sesión", () => {
        const { directory } = setup();
        directory.remember(LUIS_ID, "Luis Pérez");
        expect(directory.nameOf(LUIS_ID)).toBe("Luis Pérez");
    });

    it("el administrador global resuelve a todos con una sola consulta de 100 por nombre", async () => {
        const { directory, http } = setup("HOUSEHOLD_ADMIN");
        const loading = directory.loadUsers();
        const request = http.expectOne((r) => r.url === "/api/v1/usuarios");
        expect(request.request.params.get("limit")).toBe("100");
        expect(request.request.params.get("sortBy")).toBe("name");
        request.flush(
            usersPage([
                [LUIS_ID, "Luis Pérez"],
                [REA_ID, "Rea Díaz"],
            ]),
        );
        await loading;
        await directory.loadUsers();
        http.expectNone((r) => r.url.startsWith("/api/v1/usuarios"));
        expect(directory.nameOf(LUIS_ID)).toBe("Luis Pérez");
        expect(directory.nameOf(REA_ID)).toBe("Rea Díaz");
        expect(directory.usersStatus()).toBe("ready");
    });

    it("loadUsers(true) repite la consulta", async () => {
        const { directory, http } = setup("HOUSEHOLD_ADMIN");
        const first = directory.loadUsers();
        http.expectOne((r) => r.url === "/api/v1/usuarios").flush(usersPage([[LUIS_ID, "Luis"]]));
        await first;
        const again = directory.loadUsers(true);
        http.expectOne((r) => r.url === "/api/v1/usuarios").flush(usersPage([[LUIS_ID, "Luis"]]));
        await again;
        expect(directory.users()).toHaveLength(1);
    });

    it("quien no es administrador global nunca consulta /usuarios ni /usuarios/{id}", async () => {
        const { directory, http } = setup("MEMBER");
        await directory.loadUsers();
        directory.nameOf(LUIS_ID);
        http.expectNone((r) => r.url.startsWith("/api/v1/usuarios"));
    });

    it("loadMoreUsers pide la página siguiente cuando total supera lo cargado", async () => {
        const { directory, http } = setup("HOUSEHOLD_ADMIN");
        const first = directory.loadUsers();
        http.expectOne((r) => r.url === "/api/v1/usuarios").flush(usersPage([[LUIS_ID, "Luis"]], 2));
        await first;
        expect(directory.hasMoreUsers()).toBe(true);
        const more = directory.loadMoreUsers();
        const request = http.expectOne((r) => r.url === "/api/v1/usuarios");
        expect(request.request.params.get("page")).toBe("2");
        request.flush(usersPage([[REA_ID, "Rea"]], 2));
        await more;
        expect(directory.users().map((item) => item.id)).toEqual([LUIS_ID, REA_ID]);
        expect(directory.hasMoreUsers()).toBe(false);
    });

    it("al cambiar de usuario se olvidan nombres recordados y lista", () => {
        const { directory, session } = setup();
        directory.remember(LUIS_ID, "Luis Pérez");
        session.set(user(REA_ID, "MEMBER"));
        TestBed.tick();
        expect(directory.knownName(LUIS_ID)).toBeNull();
    });
});

describe("MemberDirectory: roster", () => {
    const ids = ["g1", "g2", "g3", "g4", "g5", "g6"];
    const open = (http: HttpTestingController) => http.match((r) => r.url.endsWith("/miembros"));

    it("consulta los miembros con a lo más 4 en vuelo y guarda rol y conteo", async () => {
        const { directory, http } = setup();
        directory.requestRosters(ids);
        const first = open(http);
        expect(first).toHaveLength(4);
        for (const request of first) {
            request.flush({ data: trio() });
        }
        await settle();
        const second = open(http);
        expect(second).toHaveLength(2);
        for (const request of second) {
            request.flush({ data: trio().slice(1) });
        }
        await settle();
        expect(directory.rosterOf("g1")).toEqual({ status: "ready", count: 3, role: "GROUP_ADMIN" });
        expect(directory.rosterOf("g6")).toEqual({ status: "ready", count: 2, role: null });
    });

    it("el fallo de una consulta deja ese grupo en failed sin afectar a los demás", async () => {
        const { directory, http } = setup();
        directory.requestRosters(["g1", "g2"]);
        const [one, two] = open(http);
        one.flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "x" });
        two.flush({ data: trio() });
        await settle();
        expect(directory.rosterOf("g1")).toEqual({ status: "failed" });
        expect(directory.rosterOf("g2")?.status).toBe("ready");
    });

    it("invalidar un grupo borra su entrada y descarta una respuesta en vuelo", async () => {
        const { directory, http } = setup();
        directory.requestRosters([GROUP_ID]);
        const [pending] = open(http);
        directory.invalidateRoster(GROUP_ID);
        pending.flush({ data: trio() });
        await settle();
        expect(directory.rosterOf(GROUP_ID)).toBeUndefined();
        directory.requestRosters([GROUP_ID]);
        expect(open(http)).toHaveLength(1);
    });

    it("no repite la consulta de un grupo ya cargado", async () => {
        const { directory, http } = setup();
        directory.requestRosters(["g1"]);
        open(http)[0]?.flush({ data: trio() });
        await settle();
        directory.requestRosters(["g1"]);
        expect(open(http)).toHaveLength(0);
    });
});
