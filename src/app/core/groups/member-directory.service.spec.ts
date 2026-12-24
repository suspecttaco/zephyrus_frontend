import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID, trio } from "./group-fixtures";
import { GroupsApi } from "./groups-api.service";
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

    it("pedir los miembros enseña sus nombres", () => {
        const { directory, http } = setup();
        TestBed.inject(GroupsApi).members(GROUP_ID).subscribe();
        http.expectOne((r) => r.url.endsWith("/miembros")).flush({ data: trio() });
        expect(directory.nameOf(LUIS_ID)).toBe("Luis");
        expect(directory.emailOf(LUIS_ID)).toBe("luis@example.com");
    });

    it("nunca consulta /usuarios ni /usuarios/{id} para resolver un nombre", () => {
        const { directory, http } = setup("HOUSEHOLD_ADMIN");
        directory.nameOf(LUIS_ID);
        http.expectNone((r) => r.url.startsWith("/api/v1/usuarios"));
    });

    it("al cambiar de persona se olvidan los nombres, también los de una respuesta en vuelo", () => {
        const { directory, http, session } = setup();
        const api = TestBed.inject(GroupsApi);
        api.members(GROUP_ID).subscribe();
        http.expectOne((r) => r.url.endsWith("/miembros")).flush({ data: trio() });
        api.members(GROUP_ID).subscribe();
        const late = http.expectOne((r) => r.url.endsWith("/miembros"));
        session.set(user(REA_ID, "MEMBER"));
        TestBed.tick();
        late.flush({ data: trio() });
        expect(directory.knownName(LUIS_ID)).toBeNull();
    });

    it("ensureName pide los miembros una vez solo si no conoce el nombre", async () => {
        const { directory, http } = setup();
        const first = directory.ensureName(GROUP_ID, LUIS_ID);
        http.expectOne((r) => r.url.endsWith("/miembros")).flush({ data: trio() });
        expect(await first).toBe("Luis");
        expect(await directory.ensureName(GROUP_ID, LUIS_ID)).toBe("Luis");
        http.expectNone((r) => r.url.endsWith("/miembros"));
    });

    it("ensureName devuelve el respaldo si la consulta falla", async () => {
        const { directory, http } = setup();
        const name = directory.ensureName(GROUP_ID, LUIS_ID);
        http.expectOne((r) => r.url.endsWith("/miembros")).flush("x", { status: 500, statusText: "x" });
        expect(await name).toBe("Miembro ·c3d4");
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
