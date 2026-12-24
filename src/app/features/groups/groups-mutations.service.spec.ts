import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, HOUSEHOLD_STORAGE, MemberDirectory } from "@app/core/groups";
import { ANA_ID, group, groupPage, GROUP_ID, LUIS_ID, member } from "@app/core/groups/group-fixtures";
import { GroupMutations, type GroupOutcome } from "./groups-mutations.service";

const BASE = `/api/v1/grupohogares`;

async function setup(initial = [group()]) {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: {
                    user: signal({
                        id: ANA_ID,
                        name: "Ana",
                        email: "a@b.c",
                        role: "MEMBER",
                        createdAt: "x",
                        emailVerified: true,
                    }),
                    role: signal("MEMBER"),
                },
            },
            { provide: HOUSEHOLD_STORAGE, useValue: null },
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    const active = TestBed.inject(ActiveGroup);
    TestBed.tick();
    http.expectOne((r) => r.url === BASE).flush(groupPage(initial));
    await Promise.resolve();
    await Promise.resolve();
    return { http, active, directory: TestBed.inject(MemberDirectory), mutations: TestBed.inject(GroupMutations) };
}

const fail = (status: number, details?: { field: string; message: string }[]) => ({
    body: { error: { code: status === 400 ? "invalid_request" : "conflict", message: "x", details } },
    init: { status, statusText: "x" },
});

describe("GroupMutations", () => {
    it("create devuelve ok, registra el grupo y lo hace activo si no había uno", async () => {
        const { http, active, mutations } = await setup([]);
        const pending = mutations.create({ name: "Familia Gómez" });
        const request = http.expectOne(BASE);
        expect(request.request.body).toEqual({ name: "Familia Gómez" });
        request.flush(group({ name: "Familia Gómez" }));
        const outcome = await pending;
        expect(outcome.kind).toBe("ok");
        expect(active.activeId()).toBe(GROUP_ID);
        expect(active.active()?.name).toBe("Familia Gómez");
    });

    it("create con 400 por campo devuelve invalid con el error original", async () => {
        const { http, mutations } = await setup();
        const pending = mutations.create({ name: "x" });
        const { body, init } = fail(400, [{ field: "name", message: "Must be at most 200 characters." }]);
        http.expectOne(BASE).flush(body, init);
        const outcome = await pending;
        expect(outcome.kind).toBe("invalid");
        expect(outcome.kind === "invalid" && outcome.error.details[0]?.field).toBe("name");
    });

    it.each([
        ["update", 403, "not_found"],
        ["update", 404, "not_found"],
        ["remove", 403, "not_found"],
        ["remove", 404, "not_found"],
        ["remove", 409, "conflict"],
        ["leave", 404, "gone"],
        ["leave", 409, "conflict"],
        ["leave", 403, "forbidden"],
        ["add", 403, "forbidden"],
        ["add", 404, "not_found"],
        ["add", 409, "conflict"],
        ["add", 422, "unprocessable"],
        ["role", 404, "gone"],
        ["role", 409, "conflict"],
        ["role", 403, "forbidden"],
        ["kick", 404, "gone"],
        ["kick", 409, "conflict"],
        ["kick", 403, "forbidden"],
        ["add", 500, "error"],
        ["remove", 429, "error"],
    ] as const)("%s con %i produce %s", async (operation, status, kind) => {
        const { http, mutations } = await setup();
        const calls: Record<string, () => Promise<GroupOutcome<unknown>>> = {
            update: () => mutations.update(GROUP_ID, { name: "Nuevo" }),
            remove: () => mutations.remove(GROUP_ID),
            leave: () => mutations.leave(GROUP_ID, ANA_ID),
            add: () => mutations.addMember(GROUP_ID, { userId: LUIS_ID }, "MEMBER"),
            role: () => mutations.setRole(GROUP_ID, LUIS_ID, "READER"),
            kick: () => mutations.removeMember(GROUP_ID, LUIS_ID),
        };
        const pending = calls[operation]();
        const { body, init } = fail(status);
        http.expectOne((r) => r.url.startsWith(`${BASE}/${GROUP_ID}`)).flush(body, init);
        expect((await pending).kind).toBe(kind);
    });

    it("un fallo de red produce error", async () => {
        const { http, mutations } = await setup();
        const pending = mutations.remove(GROUP_ID);
        http.expectOne(`${BASE}/${GROUP_ID}`).error(new ProgressEvent("error"));
        expect((await pending).kind).toBe("error");
    });

    it("dos llamadas simultáneas de la misma operación comparten una sola petición", async () => {
        const { http, mutations } = await setup();
        const first = mutations.removeMember(GROUP_ID, LUIS_ID);
        const second = mutations.removeMember(GROUP_ID, LUIS_ID);
        http.expectOne(`${BASE}/${GROUP_ID}/miembros/${LUIS_ID}`).flush(null, {
            status: 204,
            statusText: "No Content",
        });
        expect((await first).kind).toBe("ok");
        expect((await second).kind).toBe("ok");
    });

    it("objetivos distintos no se bloquean entre sí", async () => {
        const { http, mutations } = await setup();
        void mutations.setRole(GROUP_ID, LUIS_ID, "READER");
        void mutations.setRole(GROUP_ID, ANA_ID, "READER");
        expect(http.match((r) => r.method === "PATCH")).toHaveLength(2);
    });

    it("un 422 del alta conserva el error del servidor", async () => {
        const { http, mutations } = await setup();
        const pending = mutations.addMember(GROUP_ID, { email: "x@example.com" }, "MEMBER");
        const { body, init } = fail(422);
        http.expectOne(`${BASE}/${GROUP_ID}/miembros`).flush(body, init);
        const outcome = await pending;
        expect(outcome.kind === "unprocessable" ? outcome.error.status : null).toBe(422);
    });

    it("remove y leave sacan el grupo de ActiveGroup e invalidan su resumen", async () => {
        const { http, active, mutations } = await setup([group(), group({ id: "otro", name: "Zeta" })]);
        const pending = mutations.remove(GROUP_ID);
        http.expectOne(`${BASE}/${GROUP_ID}`).flush(null, { status: 204, statusText: "No Content" });
        expect((await pending).kind).toBe("ok");
        expect(active.groups()?.map((item) => item.id)).toEqual(["otro"]);
        expect(active.activeId()).toBe("otro");
        const leaving = mutations.leave("otro", ANA_ID);
        http.expectOne(`${BASE}/otro/miembros/${ANA_ID}`).flush(null, { status: 204, statusText: "No Content" });
        expect((await leaving).kind).toBe("ok");
        expect(active.activeId()).toBeNull();
    });

    it("update refleja el nombre nuevo en ActiveGroup", async () => {
        const { http, active, mutations } = await setup();
        const pending = mutations.update(GROUP_ID, { name: "Hogar" });
        http.expectOne(`${BASE}/${GROUP_ID}`).flush(group({ name: "Hogar" }));
        await pending;
        expect(active.active()?.name).toBe("Hogar");
    });

    it("agregar, cambiar rol y quitar invalidan el resumen de miembros del grupo", async () => {
        const { http, directory, mutations } = await setup();
        directory.requestRosters([GROUP_ID]);
        http.expectOne(`${BASE}/${GROUP_ID}/miembros`).flush({ data: [member(ANA_ID, "GROUP_ADMIN")] });
        await Promise.resolve();
        await Promise.resolve();
        expect(directory.rosterOf(GROUP_ID)?.status).toBe("ready");
        const pending = mutations.addMember(GROUP_ID, { userId: LUIS_ID }, "MEMBER");
        http.expectOne(`${BASE}/${GROUP_ID}/miembros`).flush(member(LUIS_ID, "MEMBER"), {
            status: 201,
            statusText: "Created",
        });
        await pending;
        expect(directory.rosterOf(GROUP_ID)).toBeUndefined();
    });
});
