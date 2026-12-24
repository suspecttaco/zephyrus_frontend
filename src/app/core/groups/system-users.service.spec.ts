import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import { ANA_ID, LUIS_ID, REA_ID } from "./group-fixtures";
import { MemberIdentities } from "./member-identities.service";
import { SystemUsers } from "./system-users.service";

function user(id: string, role: GlobalRole): SessionUser {
    return { id, email: "a@b.c", name: "Ana Gómez", role, createdAt: "2026-12-01T00:00:00.000Z", emailVerified: true };
}

function setup(role: GlobalRole = "HOUSEHOLD_ADMIN") {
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
    const users = TestBed.inject(SystemUsers);
    TestBed.tick();
    return {
        users,
        identities: TestBed.inject(MemberIdentities),
        http: TestBed.inject(HttpTestingController),
        session,
    };
}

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

const URL = "/api/v1/usuarios";

describe("SystemUsers", () => {
    it("consulta una vez 100 por nombre y registra nombres y correos", async () => {
        const { users, identities, http } = setup();
        const loading = users.loadUsers();
        const request = http.expectOne((r) => r.url === URL);
        expect(request.request.params.get("limit")).toBe("100");
        expect(request.request.params.get("sortBy")).toBe("name");
        request.flush(usersPage([[LUIS_ID, "Luis"]]));
        await loading;
        await users.loadUsers();
        http.expectNone((r) => r.url === URL);
        expect(identities.nameOf(LUIS_ID)).toBe("Luis");
        expect(identities.emailOf(LUIS_ID)).toBe("luis@example.com");
        expect(users.usersStatus()).toBe("ready");
    });

    it("loadUsers(true) repite la consulta y un fallo deja el estado en error", async () => {
        const { users, http } = setup();
        const first = users.loadUsers();
        http.expectOne((r) => r.url === URL).flush(usersPage([[LUIS_ID, "Luis"]]));
        await first;
        const again = users.loadUsers(true);
        http.expectOne((r) => r.url === URL).flush("x", { status: 500, statusText: "x" });
        await again;
        expect(users.usersStatus()).toBe("error");
    });

    it("quien no es administrador global nunca consulta /usuarios", async () => {
        const { users, http } = setup("MEMBER");
        await users.loadUsers();
        http.expectNone((r) => r.url.startsWith(URL));
    });

    it("loadMoreUsers pide la página siguiente cuando total supera lo cargado", async () => {
        const { users, http } = setup();
        const first = users.loadUsers();
        http.expectOne((r) => r.url === URL).flush(usersPage([[LUIS_ID, "Luis"]], 2));
        await first;
        expect(users.hasMoreUsers()).toBe(true);
        const more = users.loadMoreUsers();
        const request = http.expectOne((r) => r.url === URL);
        expect(request.request.params.get("page")).toBe("2");
        request.flush(usersPage([[REA_ID, "Rea"]], 2));
        await more;
        expect(users.users().map((item) => item.id)).toEqual([LUIS_ID, REA_ID]);
        expect(users.hasMoreUsers()).toBe(false);
    });

    it("al cambiar de usuario se olvida la lista y la respuesta en vuelo", async () => {
        const { users, identities, http, session } = setup();
        const loading = users.loadUsers();
        const request = http.expectOne((r) => r.url === URL);
        session.set(user(REA_ID, "HOUSEHOLD_ADMIN"));
        TestBed.tick();
        request.flush(usersPage([[LUIS_ID, "Luis"]]));
        await loading;
        expect(users.users()).toEqual([]);
        expect(identities.nameOf(LUIS_ID)).toBeNull();
    });
});
