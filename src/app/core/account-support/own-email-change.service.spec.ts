import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { fakeAuth, httpProviders, problem, USER } from "@app/shared/account/account-testing";
import { NOW } from "@app/shared";
import { OwnEmailChangeService } from "./own-email-change.service";
import type { OwnEmailChange } from "./support-model";

const URL = "/api/v1/auth/email-change";
const PENDING: OwnEmailChange = {
    newEmailMasked: "n***@example.com",
    status: "AWAITING_CONFIRMATION",
    appliesAt: null,
    createdAt: "2026-12-28T12:00:00.000Z",
};

function setup() {
    const auth = fakeAuth();
    let now = new Date("2026-12-28T12:00:00Z").getTime();
    TestBed.configureTestingModule({
        providers: [...httpProviders(auth), { provide: NOW, useValue: () => new Date(now) }],
    });
    return {
        auth,
        service: TestBed.inject(OwnEmailChangeService),
        http: TestBed.inject(HttpTestingController),
        advance: (ms: number) => {
            now += ms;
        },
    };
}

describe("OwnEmailChangeService (R15, R16, R17)", () => {
    it("al navegar solo vuelve a leer pasados 60 s; al entrar y al volver, siempre", async () => {
        const { service, http, advance } = setup();
        const read = service.refresh("enter");
        http.expectOne(URL).flush({ pending: PENDING });
        await read;
        expect(service.pending()).toEqual(PENDING);
        advance(59_999);
        await service.refresh("navigate");
        http.expectNone(URL);
        advance(1);
        const later = service.refresh("navigate");
        http.expectOne(URL).flush({ pending: null });
        await later;
        expect(service.pending()).toBeNull();
        void service.refresh("return");
        http.expectOne(URL).flush({ pending: PENDING });
    });

    it("una lectura fallida no muestra nada ni propaga el error", async () => {
        const { service, http } = setup();
        const read = service.refresh("enter");
        const { body, init } = problem(500, "internal_server_error");
        http.expectOne(URL).flush(body, init);
        await expect(read).resolves.toBeUndefined();
        expect(service.pending()).toBeNull();
    });

    it("se vacía al cerrar la sesión y no la enseña a otra persona", async () => {
        const { service, http, auth } = setup();
        const read = service.refresh("enter");
        http.expectOne(URL).flush({ pending: PENDING });
        await read;
        auth.user.set({ ...USER, id: "otra" });
        expect(service.pending()).toBeNull();
        auth.user.set(null);
        TestBed.tick();
        auth.user.set(USER);
        expect(service.pending()).toBeNull();
    });

    it("cancelar: 204 y 404 retiran el aviso; otro fallo lo conserva", async () => {
        const { service, http } = setup();
        const load = async () => {
            const read = service.refresh("enter");
            http.expectOne(URL).flush({ pending: PENDING });
            await read;
        };
        const answer = async (status: number, code: string) => {
            const done = service.cancel();
            const request = http.expectOne(URL);
            expect(request.request.method).toBe("DELETE");
            const { body, init } = problem(status, code);
            request.flush(status === 204 ? null : body, init);
            return done;
        };
        await load();
        expect((await answer(500, "internal_server_error")).kind).toBe("failed");
        expect(service.pending()).toEqual(PENDING);
        expect((await answer(404, "not_found")).kind).toBe("gone");
        expect(service.pending()).toBeNull();
        await load();
        expect((await answer(204, "")).kind).toBe("cancelled");
        expect(service.pending()).toBeNull();
    });
});
