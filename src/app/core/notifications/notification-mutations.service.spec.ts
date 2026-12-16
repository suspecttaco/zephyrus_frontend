import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { ToastService } from "@app/shared";
import { NotificationMutations, type NotificationChange } from "./notification-mutations.service";
import { UnreadCountService } from "./unread-count.service";

const URL = "/api/v1/notificaciones";
const ID = "99999999-9999-4999-8999-999999999901";

function setup(initial: number | null = 3) {
    const count = signal(initial);
    const unread = {
        count,
        adjust: vi.fn((delta: number) => {
            count.update((current) => (current === null ? current : Math.max(0, current + delta)));
        }),
        refresh: vi.fn(() => Promise.resolve()),
    };
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: UnreadCountService, useValue: unread },
        ],
    });
    const mutations = TestBed.inject(NotificationMutations);
    const changes: NotificationChange[] = [];
    mutations.changes$.subscribe((change) => changes.push(change));
    const toast = TestBed.inject(ToastService);
    return { mutations, unread, changes, http: TestBed.inject(HttpTestingController), toasts: () => toast.toasts() };
}

const failure = (status: number, code: string) => ({
    body: { error: { code, message: "backend text" } },
    init: { status, statusText: "e" },
});

describe("NotificationMutations.markRead", () => {
    it("marca al instante, baja el contador y reconcilia con el servidor al responder 200", async () => {
        const { mutations, unread, changes, http } = setup();
        const pending = mutations.markRead(ID);
        expect(changes).toEqual([{ kind: "read", id: ID }]);
        expect(unread.count()).toBe(2);
        const request = http.expectOne(`${URL}/${ID}/leida`);
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({});
        request.flush({ id: ID, read: true });
        await expect(pending).resolves.toBe("ok");
        expect(unread.refresh).toHaveBeenCalledWith({ quiet: true, reason: "manual" });
        expect(changes).toHaveLength(1);
        http.verify();
    });

    it("una doble pulsación envía una sola petición", async () => {
        const { mutations, http, unread } = setup();
        const first = mutations.markRead(ID);
        const second = await mutations.markRead(ID);
        expect(second).toBe("busy");
        expect(unread.count()).toBe(2);
        http.expectOne(`${URL}/${ID}/leida`).flush({});
        await first;
        http.verify();
    });

    it("tras terminar se puede volver a marcar otro aviso", async () => {
        const { mutations, http } = setup();
        const first = mutations.markRead(ID);
        http.expectOne(`${URL}/${ID}/leida`).flush({});
        await first;
        expect(mutations.isPending(ID)).toBe(false);
        const other = mutations.markRead("otro");
        http.expectOne(`${URL}/otro/leida`).flush({});
        await expect(other).resolves.toBe("ok");
    });

    it("un 404 retira el aviso, reconcilia y no muestra mensaje", async () => {
        const { mutations, changes, http, toasts, unread } = setup();
        const pending = mutations.markRead(ID);
        const { body, init } = failure(404, "not_found");
        http.expectOne(`${URL}/${ID}/leida`).flush(body, init);
        await expect(pending).resolves.toBe("gone");
        expect(changes).toEqual([
            { kind: "read", id: ID },
            { kind: "gone", id: ID },
        ]);
        expect(toasts()).toEqual([]);
        expect(unread.refresh).toHaveBeenCalledTimes(1);
    });

    it("un 403 revierte el aviso y el contador y muestra el mensaje del lector", async () => {
        const { mutations, changes, http, toasts, unread } = setup();
        const pending = mutations.markRead(ID);
        const { body, init } = failure(403, "forbidden");
        http.expectOne(`${URL}/${ID}/leida`).flush(body, init);
        await expect(pending).resolves.toBe("denied");
        expect(changes.at(-1)).toEqual({ kind: "unread", id: ID });
        expect(unread.count()).toBe(3);
        expect(toasts().map((t) => [t.variant, t.message])).toEqual([
            ["error", "Con tu rol de lector puedes ver tus avisos, pero no marcarlos como leídos."],
        ]);
    });

    it("un 500 revierte y muestra el mensaje traducido del catálogo", async () => {
        const { mutations, changes, http, toasts, unread } = setup();
        const pending = mutations.markRead(ID);
        const { body, init } = failure(500, "internal_server_error");
        http.expectOne(`${URL}/${ID}/leida`).flush(body, init);
        await expect(pending).resolves.toBe("failed");
        expect(changes.at(-1)).toEqual({ kind: "unread", id: ID });
        expect(unread.count()).toBe(3);
        expect(toasts()[0]?.variant).toBe("error");
        expect(toasts()[0]?.message).not.toContain("backend text");
    });

    it("sin red revierte y avisa", async () => {
        const { mutations, changes, http, toasts, unread } = setup();
        const pending = mutations.markRead(ID);
        http.expectOne(`${URL}/${ID}/leida`).error(new ProgressEvent("error"));
        await expect(pending).resolves.toBe("failed");
        expect(changes.at(-1)).toEqual({ kind: "unread", id: ID });
        expect(unread.count()).toBe(3);
        expect(toasts()[0]?.message).toBe("No hay conexión con el servidor. Revisa tu red.");
    });

    it("en silencio (al abrir el aviso) un fallo revierte sin mostrar nada", async () => {
        const { mutations, changes, http, toasts } = setup();
        const pending = mutations.markRead(ID, { silent: true });
        const { body, init } = failure(500, "internal_server_error");
        http.expectOne(`${URL}/${ID}/leida`).flush(body, init);
        await expect(pending).resolves.toBe("failed");
        expect(changes.at(-1)).toEqual({ kind: "unread", id: ID });
        expect(toasts()).toEqual([]);
    });

    it("el contador nunca baja de 0", async () => {
        const { mutations, http, unread } = setup(0);
        const pending = mutations.markRead(ID);
        expect(unread.count()).toBe(0);
        http.expectOne(`${URL}/${ID}/leida`).flush({});
        await pending;
    });
});

describe("NotificationMutations.markAll", () => {
    it.each([
        [3, "3 avisos marcados como leídos."],
        [1, "1 aviso marcado como leído."],
        [0, "No había avisos sin leer."],
    ])("updated %i muestra «%s», pone el contador en 0 y reconcilia", async (updated, text) => {
        const { mutations, unread, changes, http, toasts } = setup(3);
        const pending = mutations.markAll();
        expect(changes).toEqual([{ kind: "all-read" }]);
        expect(unread.count()).toBe(0);
        expect(mutations.markingAll()).toBe(true);
        const request = http.expectOne(`${URL}/leidas`);
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({});
        request.flush({ updated });
        await expect(pending).resolves.toBe("ok");
        expect(toasts().map((t) => [t.variant, t.message])).toEqual([["success", text]]);
        expect(unread.refresh).toHaveBeenCalledWith({ quiet: true, reason: "manual" });
        expect(mutations.markingAll()).toBe(false);
    });

    it("una doble pulsación envía una sola petición", async () => {
        const { mutations, http } = setup();
        const first = mutations.markAll();
        await expect(mutations.markAll()).resolves.toBe("busy");
        http.expectOne(`${URL}/leidas`).flush({ updated: 3 });
        await first;
        http.verify();
    });

    it("un error revierte la lista y el contador y muestra el error", async () => {
        const { mutations, unread, changes, http, toasts } = setup(3);
        const pending = mutations.markAll();
        const { body, init } = failure(500, "internal_server_error");
        http.expectOne(`${URL}/leidas`).flush(body, init);
        await expect(pending).resolves.toBe("failed");
        expect(changes).toEqual([{ kind: "all-read" }, { kind: "all-reverted" }]);
        expect(unread.count()).toBe(3);
        expect(toasts().map((t) => t.variant)).toEqual(["error"]);
        expect(mutations.markingAll()).toBe(false);
    });

    it("un 403 muestra la nota del lector", async () => {
        const { mutations, http, toasts } = setup(3);
        const pending = mutations.markAll();
        const { body, init } = failure(403, "forbidden");
        http.expectOne(`${URL}/leidas`).flush(body, init);
        await expect(pending).resolves.toBe("denied");
        expect(toasts()[0]?.message).toBe("Con tu rol de lector puedes ver tus avisos, pero no marcarlos como leídos.");
    });

    it("un 429 muestra el mensaje del catálogo y no reintenta", async () => {
        const { mutations, http, toasts } = setup(3);
        const pending = mutations.markAll();
        const { body, init } = failure(429, "too_many_requests");
        http.expectOne(`${URL}/leidas`).flush(body, init);
        await pending;
        expect(toasts()[0]?.message).toBe("Demasiados intentos. Espera un momento e inténtalo de nuevo.");
        http.verify();
    });
});
