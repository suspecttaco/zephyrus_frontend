import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import { group, GROUP_ID, OTHER_GROUP_ID } from "@app/core/groups/group-fixtures";
import { NoticeWatcher, UnreadCountService } from "@app/core/notifications";
import { manyNotifications, notification, notificationPage } from "@app/core/notifications/notifications-fixtures";
import { NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { NOTIFICATIONS_ROUTES } from "./notifications.routes";

const LIST_URL = "/api/v1/notificaciones";

@Component({ template: "" })
class StubComponent {}

interface Options {
    role?: GlobalRole;
    url?: string;
    count?: number | null;
    households?: number;
}

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
        TestBed.tick();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    fixture.detectChanges();
}

async function setup(options: Options = {}) {
    const count = signal<number | null>(options.count === undefined ? 3 : options.count);
    const unread = {
        count,
        adjust: vi.fn((delta: number) => {
            count.update((current) => (current === null ? current : Math.max(0, current + delta)));
        }),
        refresh: vi.fn(() => Promise.resolve()),
    };
    const newSince = signal(0);
    const watcher = {
        newSince,
        acknowledge: vi.fn(() => {
            newSince.set(0);
        }),
    };
    const groups = [group({ id: GROUP_ID, name: "Familia Gómez" })];
    if ((options.households ?? 1) > 1) {
        groups.push(group({ id: OTHER_GROUP_ID, name: "Casa Roma 24" }));
    }
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "notificaciones", children: NOTIFICATIONS_ROUTES },
                { path: "liquidaciones/:id", component: StubComponent },
                { path: "deudas/:id", component: StubComponent },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { role: signal(options.role ?? "MEMBER") } },
            { provide: ActiveGroup, useValue: { groups: signal(groups) } },
            { provide: UnreadCountService, useValue: unread },
            { provide: NoticeWatcher, useValue: watcher },
            { provide: NOW, useValue: () => new Date("2026-12-15T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(options.url ?? "/notificaciones");
    TestBed.tick();
    harness.fixture.detectChanges();
    const root = harness.fixture.nativeElement as HTMLElement;
    return {
        harness,
        http,
        root,
        unread,
        watcher,
        router: TestBed.inject(Router),
        fixture: harness.fixture,
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => [toast.variant, toast.message]),
    };
}

type Env = Awaited<ReturnType<typeof setup>>;

const lists = (env: Env) => env.http.match((request) => request.url === LIST_URL);

async function answer(env: Env, body: object | null, status = 200): Promise<TestRequest> {
    TestBed.tick();
    const [request] = lists(env);
    if (status === 200) {
        request.flush(body);
    } else {
        request.flush({ error: { code: "internal_server_error", message: "x" } }, { status, statusText: "e" });
    }
    await settle(env.fixture);
    return request;
}

const rows = (env: Env) => [...env.root.querySelectorAll<HTMLElement>("[data-testid='notification']")];
const text = (element: Element | null | undefined) => (element ? spacedText(element) : "");
const button = (env: Env, id: string) => query(env.root, `[data-testid='${id}']`) as HTMLButtonElement;

const THREE = [
    notification("SETTLEMENT_NOTIFIED", { createdAt: "2026-12-15T20:20:00.000Z" }),
    notification("HOUSEHOLD_DEBT_CREATED", { createdAt: "2026-12-14T15:05:00.000Z" }),
    notification("HOUSEHOLD_DEBT_COLLECTED", {
        read: true,
        readAt: "2026-12-10T10:00:00.000Z",
        createdAt: "2026-12-01T15:00:00.000Z",
    }),
];

describe("NotificationsPageComponent", () => {
    afterEach(() => {
        document.body.replaceChildren();
    });

    it("muestra título, esqueleto en la primera carga y luego los avisos en el orden del servidor", async () => {
        const env = await setup();
        expect(query(env.root, "h1").textContent.trim()).toBe("Notificaciones");
        expect(env.root.querySelector("zx-skeleton[aria-busy='true']")).not.toBeNull();
        expect(env.root.querySelector("[aria-label='Avisos']")).toBeNull();
        await answer(env, notificationPage(THREE));
        expect(env.root.querySelector("zx-skeleton")).toBeNull();
        expect(rows(env).map((row) => text(row.querySelector("h3")))).toEqual([
            "Liquidación pendiente de pago Sin leer",
            "Deuda del hogar registrada Sin leer",
            "Cobro registrado",
        ]);
        expect(rows(env).map((row) => text(row.querySelector("[data-testid='stamp']")))).toEqual([
            "Hoy 14:20",
            "Ayer 09:05",
            "1 dic",
        ]);
        expect(rows(env).map((row) => row.getAttribute("data-read"))).toEqual(["false", "false", "true"]);
        env.http.verify();
    });

    it("la primera petición pide la página 1 con 20 y sin filtro de lectura", async () => {
        const env = await setup();
        TestBed.tick();
        const [request] = lists(env);
        expect(request.request.params.get("page")).toBe("1");
        expect(request.request.params.get("limit")).toBe("20");
        expect(request.request.params.has("leida")).toBe(false);
        request.flush(notificationPage([]));
    });

    it.each([
        [0, "No tienes avisos sin leer."],
        [1, "1 aviso sin leer."],
        [3, "3 avisos sin leer."],
    ])("el subtítulo con %i sin leer dice «%s» y se anuncia con aria-live", async (count, expected) => {
        const env = await setup({ count });
        await answer(env, notificationPage(THREE));
        const summary = query(env.root, "[data-testid='summary']");
        expect(summary.textContent.trim()).toBe(expected);
        expect(summary.getAttribute("aria-live")).toBe("polite");
    });

    it("sin avisos muestra el estado vacío con la explicación y sin «Quitar filtro»", async () => {
        const env = await setup({ count: 0 });
        await answer(env, notificationPage([]));
        expect(text(env.root)).toContain("Aún no tienes notificaciones");
        expect(text(env.root)).toContain("liquidaciones, deudas del hogar y cortes de tarjeta");
        expect(text(env.root)).not.toContain("Quitar filtro");
        expect(rows(env)).toHaveLength(0);
    });

    it.each([
        ["sin-leer", "No hay avisos sin leer"],
        ["leidas", "No hay avisos leídos"],
    ])("el filtro %s sin resultados dice «%s» y «Quitar filtro» vuelve a Todas", async (estado, title) => {
        const env = await setup({ url: `/notificaciones?estado=${estado}` });
        await answer(env, notificationPage([]));
        expect(text(env.root)).toContain(title);
        const clear = [...env.root.querySelectorAll("button")].find((b) => b.textContent.trim() === "Quitar filtro");
        clear?.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/notificaciones");
        await answer(env, notificationPage(THREE));
        expect(rows(env)).toHaveLength(3);
    });

    it("los chips cambian la URL y la consulta, y reinician a la página 1", async () => {
        const env = await setup({ url: "/notificaciones?pagina=2" });
        TestBed.tick();
        expect(lists(env)[0]?.request.params.get("page")).toBe("2");
        await settle(env.fixture);
        const chip = [...env.root.querySelectorAll("button")].find((b) => b.textContent.trim() === "Sin leer");
        chip?.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/notificaciones?estado=sin-leer");
        const request = await answer(env, notificationPage(THREE));
        expect(request.request.params.get("leida")).toBe("false");
        expect(request.request.params.get("page")).toBe("1");
    });

    it("estado=leidas y pagina viajan como leida=true y page", async () => {
        const env = await setup({ url: "/notificaciones?estado=leidas&pagina=3" });
        const request = await answer(env, notificationPage([], { page: 3, totalPages: 3, total: 41 }));
        expect(request.request.params.get("leida")).toBe("true");
        expect(request.request.params.get("page")).toBe("3");
    });

    it("la paginación de 20 en 20 pasa a la página siguiente en la URL", async () => {
        const env = await setup();
        await answer(env, notificationPage(manyNotifications(20), { total: 25, totalPages: 2 }));
        expect(env.root.querySelector("zx-pagination")).not.toBeNull();
        const next = [...env.root.querySelectorAll("zx-pagination button")].find((b) =>
            b.textContent.includes("Siguiente"),
        ) as HTMLButtonElement;
        next.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/notificaciones?pagina=2");
        const request = await answer(
            env,
            notificationPage(manyNotifications(5), { page: 2, total: 25, totalPages: 2 }),
        );
        expect(request.request.params.get("page")).toBe("2");
        expect(rows(env)).toHaveLength(5);
    });

    it("una página fuera de rango lleva a la última existente", async () => {
        const env = await setup({ url: "/notificaciones?pagina=9" });
        await answer(env, notificationPage([], { page: 9, total: 25, totalPages: 2 }));
        expect(env.router.url).toBe("/notificaciones?pagina=2");
    });

    it("un parámetro inválido se normaliza sin dejarlo en la URL", async () => {
        const env = await setup({ url: "/notificaciones?estado=zzz&pagina=-4" });
        const request = await answer(env, notificationPage(THREE));
        expect(request.request.params.has("leida")).toBe(false);
        expect(request.request.params.get("page")).toBe("1");
        expect(text(query(env.root, "zx-chip-group [aria-pressed='true'], zx-chip-group [aria-checked='true']"))).toBe(
            "Todas",
        );
    });

    it("un error de la primera carga muestra el estado de error con «Reintentar» que vuelve a pedir", async () => {
        const env = await setup();
        await answer(env, null, 500);
        expect(env.root.querySelector("zx-error-state")).not.toBeNull();
        expect(rows(env)).toHaveLength(0);
        const retry = [...env.root.querySelectorAll("zx-error-state button")].find(
            (b) => b.textContent.trim() === "Reintentar",
        ) as HTMLButtonElement;
        retry.click();
        await answer(env, notificationPage(THREE));
        expect(env.root.querySelector("zx-error-state")).toBeNull();
        expect(rows(env)).toHaveLength(3);
    });

    it("un 429 muestra el estado de error del catálogo", async () => {
        const env = await setup();
        TestBed.tick();
        lists(env)[0]?.flush({ error: { code: "too_many_requests", message: "x" } }, { status: 429, statusText: "e" });
        await settle(env.fixture);
        expect(text(env.root)).toContain("Demasiados intentos");
        expect(env.http.match(() => true)).toHaveLength(0);
    });

    it("«Actualizar» recarga la página actual y un fallo conserva los avisos con un aviso en línea", async () => {
        const env = await setup();
        await answer(env, notificationPage(THREE));
        button(env, "refresh").click();
        await answer(env, null, 500);
        expect(rows(env)).toHaveLength(3);
        expect(env.root.querySelector("zx-error-state")).toBeNull();
        const banner = query(env.root, "[data-testid='reload-failed']");
        expect(banner.textContent).toContain("No se pudo actualizar la lista");
        button(env, "reload-retry").click();
        const request = await answer(env, notificationPage(THREE.slice(0, 2)));
        expect(request.request.params.get("page")).toBe("1");
        expect(rows(env)).toHaveLength(2);
        expect(env.root.querySelector("[data-testid='reload-failed']")).toBeNull();
    });

    it("marcar un aviso lo deja leído al instante, baja el contador y envía un solo PATCH vacío", async () => {
        const env = await setup({ count: 2 });
        await answer(env, notificationPage(THREE));
        const first = rows(env)[0];
        query(first, "[data-testid='mark-read']").click();
        TestBed.tick();
        env.fixture.detectChanges();
        expect(first.getAttribute("data-read")).toBe("true");
        expect(env.unread.count()).toBe(1);
        const patches = env.http.match((request) => request.url.endsWith("/leida"));
        expect(patches).toHaveLength(1);
        expect(patches[0]?.request.method).toBe("PATCH");
        expect(patches[0]?.request.body).toEqual({});
        patches[0]?.flush(notification("SETTLEMENT_NOTIFIED", { read: true }));
        await settle(env.fixture);
        expect(text(first)).toContain("Leída");
        expect(env.unread.refresh).toHaveBeenCalled();
    });

    it("en el filtro «Sin leer» el aviso marcado permanece hasta la siguiente carga", async () => {
        const env = await setup({ url: "/notificaciones?estado=sin-leer", count: 2 });
        await answer(env, notificationPage(THREE.slice(0, 2)));
        query(rows(env)[0], "[data-testid='mark-read']").click();
        env.http.match((request) => request.url.endsWith("/leida"))[0]?.flush({});
        await settle(env.fixture);
        expect(rows(env)).toHaveLength(2);
        expect(rows(env)[0]?.getAttribute("data-read")).toBe("true");
    });

    it("un 404 al marcar retira el aviso sin mensaje de error", async () => {
        const env = await setup({ count: 2 });
        await answer(env, notificationPage(THREE));
        query(rows(env)[0], "[data-testid='mark-read']").click();
        env.http
            .match((request) => request.url.endsWith("/leida"))[0]
            ?.flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "e" });
        await settle(env.fixture);
        expect(rows(env)).toHaveLength(2);
        expect(env.toasts()).toEqual([]);
    });

    it("un 500 al marcar revierte la fila y el contador y avisa del error", async () => {
        const env = await setup({ count: 2 });
        await answer(env, notificationPage(THREE));
        query(rows(env)[0], "[data-testid='mark-read']").click();
        env.http
            .match((request) => request.url.endsWith("/leida"))[0]
            ?.flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        await settle(env.fixture);
        expect(rows(env)[0]?.getAttribute("data-read")).toBe("false");
        expect(env.unread.count()).toBe(2);
        expect(env.toasts()[0]?.[0]).toBe("error");
    });

    it("«Marcar todas» envía un solo PATCH, deja todo leído, pone el contador en 0 y deshabilita el botón", async () => {
        const env = await setup({ count: 2 });
        await answer(env, notificationPage(THREE));
        const all = button(env, "mark-all");
        expect(all.disabled).toBe(false);
        expect(text(env.root)).toContain("Marca todos tus avisos, no solo los de esta página.");
        all.click();
        all.click();
        TestBed.tick();
        env.fixture.detectChanges();
        expect(env.unread.count()).toBe(0);
        expect(rows(env).map((row) => row.getAttribute("data-read"))).toEqual(["true", "true", "true"]);
        const patches = env.http.match((request) => request.url === `${LIST_URL}/leidas`);
        expect(patches).toHaveLength(1);
        patches[0]?.flush({ updated: 2 });
        await settle(env.fixture);
        expect(env.toasts()).toEqual([["success", "2 avisos marcados como leídos."]]);
        expect(button(env, "mark-all").disabled).toBe(true);
    });

    it("«Marcar todas» queda deshabilitado sin avisos sin leer", async () => {
        const env = await setup({ count: 0 });
        await answer(env, notificationPage([]));
        expect(button(env, "mark-all").disabled).toBe(true);
    });

    it("si «Marcar todas» falla revierte la lista", async () => {
        const env = await setup({ count: 2 });
        await answer(env, notificationPage(THREE));
        button(env, "mark-all").click();
        env.http
            .match((request) => request.url === `${LIST_URL}/leidas`)[0]
            ?.flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        await settle(env.fixture);
        expect(rows(env).map((row) => row.getAttribute("data-read"))).toEqual(["false", "false", "true"]);
        expect(env.unread.count()).toBe(2);
        expect(env.toasts()[0]?.[0]).toBe("error");
    });

    it("con rol de lector la bandeja es de solo lectura, con la nota y sin botones de marcar", async () => {
        const env = await setup({ role: "READER" });
        await answer(env, notificationPage(THREE));
        expect(rows(env)).toHaveLength(3);
        expect(env.root.querySelector("[data-testid='mark-read']")).toBeNull();
        expect(env.root.querySelector("[data-testid='mark-all']")).toBeNull();
        expect(text(query(env.root, "[data-testid='read-only-note']"))).toBe(
            "Con tu rol de lector puedes ver tus avisos, pero no marcarlos como leídos.",
        );
    });

    it("muestra el nombre del hogar solo con dos o más hogares y no en los avisos sin hogar", async () => {
        const one = await setup();
        await answer(one, notificationPage(THREE));
        expect(one.root.querySelector("[data-testid='group']")).toBeNull();
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        const two = await setup({ households: 2 });
        await answer(two, notificationPage([...THREE.slice(0, 1), notification("CARD_CUTOFF_REMINDER")]));
        expect(rows(two).map((row) => text(row.querySelector("[data-testid='group']")))).toEqual(["Familia Gómez", ""]);
    });

    it("el aviso en línea de nuevos aparece en la página 1, «Mostrar» recarga sin vaciar la lista y lo oculta", async () => {
        const env = await setup();
        await answer(env, notificationPage(THREE));
        expect(env.root.querySelector("[data-testid='new-notices']")).toBeNull();
        env.watcher.newSince.set(2);
        await settle(env.fixture);
        expect(text(query(env.root, "[data-testid='new-notices']"))).toContain("Hay 2 avisos nuevos");
        button(env, "show-new").click();
        TestBed.tick();
        expect(rows(env)).toHaveLength(3);
        expect(env.watcher.acknowledge).toHaveBeenCalled();
        const request = await answer(env, notificationPage([notification("SETTLEMENT_CREATED"), ...THREE]));
        expect(request.request.params.get("page")).toBe("1");
        expect(rows(env)).toHaveLength(4);
        expect(env.root.querySelector("[data-testid='new-notices']")).toBeNull();
    });

    it("el aviso en línea de nuevos no aparece fuera de la página 1", async () => {
        const env = await setup({ url: "/notificaciones?pagina=2" });
        await answer(env, notificationPage(manyNotifications(3), { page: 2, total: 23, totalPages: 2 }));
        env.watcher.newSince.set(3);
        await settle(env.fixture);
        expect(env.root.querySelector("[data-testid='new-notices']")).toBeNull();
    });

    it("al cargar la página 1 se reconocen los avisos nuevos y los enlaces tienen nombre completo", async () => {
        const env = await setup();
        await answer(env, notificationPage(THREE));
        expect(env.watcher.acknowledge).toHaveBeenCalled();
        const link = query(env.root, "[data-testid='notification-link']");
        expect(link.getAttribute("aria-label")).toBe("Abrir: Liquidación pendiente de pago");
    });

    it("la lista es semántica, entra con animación y se anuncia por región", async () => {
        const env = await setup();
        await answer(env, notificationPage(THREE));
        const list = query(env.root, "ul");
        expect(list.getAttribute("aria-label")).toBe("Avisos");
        expect(list.classList.contains("zx-content-in")).toBe(true);
        expect([...list.children].every((item) => item.tagName === "LI" && item.classList.contains("zx-item-in"))).toBe(
            true,
        );
        expect(query(env.root, "section").getAttribute("aria-labelledby")).toBe("notifications-heading");
    });

    it("abrir un aviso de liquidación navega a su detalle y lo marca leído en segundo plano", async () => {
        const env = await setup({ count: 3 });
        await answer(env, notificationPage(THREE));
        query(env.root, "[data-testid='notification-link']").click();
        await settle(env.fixture);
        expect(env.router.url).toBe(`/liquidaciones/${THREE[0]?.settlementId ?? ""}`);
        const patches = env.http.match((request) => request.url.endsWith("/leida"));
        expect(patches).toHaveLength(1);
        patches[0]?.flush({});
    });
});
