import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { signal } from "@angular/core";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory, type ActiveGroupStatus } from "@app/core/groups";
import { ANA_ID, group, GROUP_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { RealtimeClient, type RealtimeMessage, type RealtimeStatus } from "@app/core/realtime";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { Subject } from "rxjs";
import { ACTIVITY_ROUTES } from "./activity.routes";
import { event, eventPage, threeEvents } from "./activity-fixtures";

const EVENTS_URL = "/api/v1/eventos";
const NOW_FIXED = new Date("2026-12-15T18:00:00Z");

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

interface Options {
    url?: string;
    status?: ActiveGroupStatus;
    withGroup?: boolean;
    channel?: RealtimeStatus;
}

async function setup(options: Options = {}) {
    const groups = options.withGroup === false ? [] : [group({ id: GROUP_ID, name: "Familia Gómez" })];
    const status = signal<ActiveGroupStatus>(options.status ?? "ready");
    const activeId = signal<string | null>(groups.length === 0 ? null : GROUP_ID);
    const active = {
        status,
        activeId,
        active: signal(groups[0] ?? null),
        groups: signal(groups),
        refresh: vi.fn(),
        drop: vi.fn(),
    };
    const channel = signal<RealtimeStatus>(options.channel ?? "live");
    const messages$ = new Subject<RealtimeMessage>();
    const resynced$ = new Subject<void>();
    const requestRosters = vi.fn();
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "actividad", children: ACTIVITY_ROUTES },
                { path: "grupo", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { user: signal({ id: ANA_ID }), role: signal("MEMBER") } },
            { provide: ActiveGroup, useValue: active },
            {
                provide: MemberDirectory,
                useValue: {
                    requestRosters,
                    knownName: (id: string) => (id === LUIS_ID ? "Luis" : id === ANA_ID ? "Ana" : null),
                    nameOf: (id: string) => (id === LUIS_ID ? "Luis" : id === ANA_ID ? "Ana" : "Miembro"),
                },
            },
            { provide: RealtimeClient, useValue: { status: channel, messages$, resynced$ } },
            { provide: NOW, useValue: () => NOW_FIXED },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(options.url ?? "/actividad");
    TestBed.tick();
    harness.fixture.detectChanges();
    return {
        harness,
        http,
        root: harness.fixture.nativeElement as HTMLElement,
        fixture: harness.fixture,
        router: TestBed.inject(Router),
        active,
        channel,
        messages$,
        resynced$,
        requestRosters,
    };
}

type Env = Awaited<ReturnType<typeof setup>>;

const lists = (env: Env) => env.http.match((request) => request.url === EVENTS_URL);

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

const rows = (env: Env) => [...env.root.querySelectorAll<HTMLElement>("[data-testid='activity-event']")];
const text = (element: Element | null | undefined) => (element ? spacedText(element) : "");
const press = (env: Env, label: string) => {
    const found = [...env.root.querySelectorAll("button")].find((b) => b.textContent.trim() === label);
    if (!found) {
        throw new Error(`Sin botón ${label}`);
    }
    found.click();
};

describe("ActivityPageComponent", () => {
    afterEach(() => {
        document.body.replaceChildren();
        vi.useRealTimers();
    });

    it("muestra el encabezado del hogar, el subtítulo, el esqueleto y luego los eventos más recientes primero", async () => {
        const env = await setup();
        expect(query(env.root, "h1").textContent.trim()).toBe("Actividad de Familia Gómez");
        expect(env.root.textContent).toContain(
            "Lo que ha pasado en el hogar: gastos, liquidaciones, deudas, listas e inversiones.",
        );
        expect(env.root.querySelector("zx-skeleton[aria-busy='true']")).not.toBeNull();
        await answer(env, eventPage(threeEvents()));
        expect(rows(env).map((row) => text(row.querySelector("p, a")))).toEqual([
            "Ana registró un cobro de $200.00 de una deuda del hogar.",
            "Luis verificó una liquidación.",
            "Luis registró un gasto de $599.00.",
        ]);
        expect(rows(env).map((row) => text(row.querySelector("[data-testid='activity-stamp']")))).toEqual([
            "15 dic 2026 · 14:00",
            "10 dic 2026 · 14:00",
            "5 dic 2026 · 14:20",
        ]);
        expect(env.root.querySelector("zx-skeleton")).toBeNull();
        expect(env.requestRosters).toHaveBeenCalledWith([GROUP_ID]);
    });

    it("calca del mockup: regreso, «Hogar · …», filtros compactos y tarjeta con «Eventos recientes» y «En vivo»", async () => {
        const env = await setup();
        await answer(env, eventPage(threeEvents(), { total: 45, totalPages: 3 }));
        const back = query(env.root, "[data-testid='back-to-group']");
        expect(text(back)).toContain("Volver al grupo");
        expect(back.getAttribute("href")).toBe(`/grupo/${GROUP_ID}`);
        expect(text(query(env.root, "[data-testid='kicker']"))).toBe("Hogar · Familia Gómez");
        expect(text(query(env.root, "[data-testid='refresh']"))).toContain("Actualizar");
        expect(env.root.querySelector("section[aria-label='Filtros de actividad']")).not.toBeNull();
        const card = query(env.root, "section[aria-labelledby='activity-heading']");
        expect(card.classList.contains("rounded-lg")).toBe(true);
        expect(text(query(card, "h2"))).toBe("Eventos recientes");
        const groups = [...env.root.querySelectorAll("zx-chip-group")];
        expect(groups[0].querySelector("button")?.className).toContain("md:min-h-10");
        expect(groups[1].querySelector("button")?.className).toContain("md:min-h-9");
        const pager = query(card, "zx-pagination");
        expect(pager.classList.contains("border-t")).toBe(true);
        expect(text(pager)).toContain("Página 1 de 3");
        expect([...pager.querySelectorAll("button")].map((b) => b.classList.contains("rounded-full"))).toEqual([
            true,
            true,
        ]);
    });

    it("la petición lleva el hogar, la página 1 y 20 por página, y ni agregado ni from sin filtros", async () => {
        const env = await setup();
        TestBed.tick();
        const [request] = lists(env);
        expect(request.request.params.get("grupo")).toBe(GROUP_ID);
        expect(request.request.params.get("page")).toBe("1");
        expect(request.request.params.get("limit")).toBe("20");
        expect(request.request.params.has("agregado")).toBe(false);
        expect(request.request.params.has("from")).toBe(false);
        request.flush(eventPage([]));
    });

    it("cada enlace lleva a su detalle", async () => {
        const env = await setup();
        await answer(env, eventPage(threeEvents()));
        expect(
            [...env.root.querySelectorAll("[data-testid='activity-link']")].map((a) => a.getAttribute("href")),
        ).toEqual([
            "/deudas/44444444-4444-4444-8444-444444444401",
            "/liquidaciones/66666666-6666-4666-8666-666666666601",
            "/gastos-grupo/55555555-5555-4555-8555-555555555501",
        ]);
    });

    it("el chip de tipo cambia la URL y pide el agregado que el servidor admite", async () => {
        const env = await setup();
        await answer(env, eventPage(threeEvents()));
        press(env, "Gastos");
        await settle(env.fixture);
        expect(env.router.url).toBe("/actividad?tipo=gastos");
        const request = await answer(env, eventPage([event({})]));
        expect(request.request.params.get("agregado")).toBe("expense");
        expect(request.request.params.get("page")).toBe("1");
        expect(rows(env)).toHaveLength(1);
    });

    it.each([
        ["Liquidaciones", "liquidaciones", "settlement"],
        ["Deudas", "deudas", "household_debt"],
        ["Listas", "listas", "shopping_list"],
    ])("el chip %s pide agregado=%s→%s", async (label, tipo, agregado) => {
        const env = await setup();
        await answer(env, eventPage([]));
        press(env, label);
        await settle(env.fixture);
        expect(env.router.url).toBe(`/actividad?tipo=${tipo}`);
        const request = await answer(env, eventPage([]));
        expect(request.request.params.get("agregado")).toBe(agregado);
    });

    it.each([
        ["Préstamos", "prestamos", "loan"],
        ["Inversiones", "inversiones", "investment"],
    ])("el chip %s pide agregado=%s→%s", async (label, tipo, agregado) => {
        const env = await setup();
        await answer(env, eventPage([]));
        press(env, label);
        await settle(env.fixture);
        expect(env.router.url).toBe(`/actividad?tipo=${tipo}`);
        const request = await answer(env, eventPage([]));
        expect(request.request.params.get("agregado")).toBe(agregado);
    });

    it("ofrece los siete chips en orden y la nota de las participaciones", async () => {
        const env = await setup();
        await answer(env, eventPage([]));
        const group = env.root.querySelector("zx-chip-group[ng-reflect-label], zx-chip-group");
        expect([...(group?.querySelectorAll("button") ?? [])].map((chip) => chip.textContent.trim())).toEqual([
            "Todos",
            "Gastos",
            "Liquidaciones",
            "Deudas",
            "Listas",
            "Préstamos",
            "Inversiones",
        ]);
        expect(text(query(env.root, "[data-testid='type-note']"))).toBe(
            "Las participaciones en gastos solo aparecen en «Todos».",
        );
    });

    it("el chip de periodo pide from como ISO con zona restando los días", async () => {
        const env = await setup();
        await answer(env, eventPage([]));
        press(env, "Últimos 7 días");
        await settle(env.fixture);
        expect(env.router.url).toBe("/actividad?periodo=7d");
        const seven = await answer(env, eventPage([]));
        expect(seven.request.params.get("from")).toBe("2026-12-08T18:00:00.000Z");
        press(env, "Últimos 30 días");
        await settle(env.fixture);
        const thirty = await answer(env, eventPage([]));
        expect(thirty.request.params.get("from")).toBe("2026-11-15T18:00:00.000Z");
        press(env, "Todo");
        await settle(env.fixture);
        const all = await answer(env, eventPage([]));
        expect(all.request.params.has("from")).toBe(false);
    });

    it("cambiar un filtro vuelve a la página 1", async () => {
        const env = await setup({ url: "/actividad?pagina=3" });
        TestBed.tick();
        expect(lists(env)[0]?.request.params.get("page")).toBe("3");
        await settle(env.fixture);
        press(env, "Deudas");
        await settle(env.fixture);
        expect(env.router.url).toBe("/actividad?tipo=deudas");
    });

    it("sin eventos muestra «Todavía no hay actividad en este hogar»", async () => {
        const env = await setup();
        await answer(env, eventPage([]));
        expect(text(env.root)).toContain("Todavía no hay actividad en este hogar");
        expect(text(env.root)).not.toContain("Quitar filtros");
    });

    it("sin eventos y con filtros muestra «No hay actividad con estos filtros» y «Quitar filtros» los limpia", async () => {
        const env = await setup({ url: "/actividad?tipo=listas&periodo=30d" });
        await answer(env, eventPage([]));
        expect(text(env.root)).toContain("No hay actividad con estos filtros");
        press(env, "Quitar filtros");
        await settle(env.fixture);
        expect(env.router.url).toBe("/actividad");
        await answer(env, eventPage(threeEvents()));
        expect(rows(env)).toHaveLength(3);
    });

    it("un error muestra el estado de error con «Reintentar» que vuelve a pedir", async () => {
        const env = await setup();
        await answer(env, null, 500);
        expect(env.root.querySelector("zx-error-state")).not.toBeNull();
        const retry = [...env.root.querySelectorAll("zx-error-state button")].find(
            (b) => b.textContent.trim() === "Reintentar",
        ) as HTMLButtonElement;
        retry.click();
        await answer(env, eventPage(threeEvents()));
        expect(rows(env)).toHaveLength(3);
    });

    it("un 403 o 404 del hogar lo descarta del selector", async () => {
        const env = await setup();
        TestBed.tick();
        lists(env)[0]?.flush({ error: { code: "forbidden", message: "x" } }, { status: 403, statusText: "e" });
        await settle(env.fixture);
        expect(env.active.drop).toHaveBeenCalledWith(GROUP_ID);
    });

    it("pagina de 20 en 20 con la página en la URL y lleva una fuera de rango a la última", async () => {
        const env = await setup();
        await answer(env, eventPage(threeEvents(), { total: 45, totalPages: 3 }));
        const next = [...env.root.querySelectorAll("zx-pagination button")].find((b) =>
            b.textContent.includes("Siguiente"),
        ) as HTMLButtonElement;
        next.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/actividad?pagina=2");
        expect(
            (await answer(env, eventPage([], { page: 2, total: 45, totalPages: 3 }))).request.params.get("page"),
        ).toBe("2");

        await env.router.navigateByUrl("/actividad?pagina=9");
        await answer(env, eventPage([], { page: 9, total: 45, totalPages: 3 }));
        expect(env.router.url).toBe("/actividad?pagina=3");
    });

    it("un parámetro inválido se normaliza sin dejarlo en la URL", async () => {
        const env = await setup({ url: "/actividad?tipo=miembro&periodo=1d&pagina=0" });
        const request = await answer(env, eventPage(threeEvents()));
        expect(request.request.params.has("agregado")).toBe(false);
        expect(request.request.params.has("from")).toBe(false);
        expect(request.request.params.get("page")).toBe("1");
    });

    it.each([
        ["live", "En vivo"],
        ["connecting", "Reconectando…"],
        ["reconnecting", "Reconectando…"],
        ["idle", "Sin conexión en vivo"],
        ["paused", "Sin conexión en vivo"],
    ] as const)("la insignia del canal en %s dice «%s» y se anuncia con role=status", async (status, label) => {
        const env = await setup({ channel: status });
        await answer(env, eventPage(threeEvents()));
        const badge = query(env.root, "[data-testid='channel-status']");
        expect(badge.getAttribute("role")).toBe("status");
        expect(text(badge)).toBe(label);
    });

    it("la insignia cambia de estado cuando el canal cambia", async () => {
        const env = await setup({ channel: "live" });
        await answer(env, eventPage(threeEvents()));
        env.channel.set("reconnecting");
        await settle(env.fixture);
        expect(text(query(env.root, "[data-testid='channel-status']"))).toBe("Reconectando…");
        expect(query(env.root, "[data-testid='channel-status'] zx-badge").className).toContain("bg-warning-container");
    });

    it("no ofrece filtro por miembro", async () => {
        const env = await setup();
        await answer(env, eventPage(threeEvents()));
        expect(text(env.root)).not.toContain("Miembro");
        expect([...env.root.querySelectorAll("[role='group']")].map((g) => g.getAttribute("aria-label"))).toEqual([
            "Tipo de actividad",
            "Periodo",
        ]);
    });

    it("con un mensaje en vivo del hogar en la página 1 recarga en silencio y sin esqueleto", async () => {
        const env = await setup();
        await answer(env, eventPage(threeEvents()));
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        env.messages$.next(REAL_MESSAGES.expenseCreated);
        env.messages$.next(REAL_MESSAGES.balanceChanged);
        vi.advanceTimersByTime(500);
        vi.useRealTimers();
        TestBed.tick();
        const requests = lists(env);
        expect(requests).toHaveLength(1);
        expect(requests[0]?.request.params.get("page")).toBe("1");
        expect(env.root.querySelector("zx-skeleton")).toBeNull();
        expect(rows(env)).toHaveLength(3);
        requests[0]?.flush(eventPage([event({ type: "expense.deleted" }), ...threeEvents()]));
        await settle(env.fixture);
        expect(rows(env)).toHaveLength(4);
    });

    it("un fallo de la recarga en vivo conserva los eventos y no muestra error", async () => {
        const env = await setup();
        await answer(env, eventPage(threeEvents()));
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        env.resynced$.next();
        vi.advanceTimersByTime(500);
        vi.useRealTimers();
        TestBed.tick();
        lists(env)[0]?.flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
        await settle(env.fixture);
        expect(rows(env)).toHaveLength(3);
        expect(env.root.querySelector("zx-error-state")).toBeNull();
    });

    it("fuera de la página 1 no se recarga sola", async () => {
        const env = await setup({ url: "/actividad?pagina=2" });
        await answer(env, eventPage(threeEvents(), { page: 2, total: 45, totalPages: 3 }));
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        env.messages$.next(REAL_MESSAGES.balanceChanged);
        vi.advanceTimersByTime(1000);
        vi.useRealTimers();
        TestBed.tick();
        expect(lists(env)).toHaveLength(0);
    });

    it("un mensaje de otro hogar no recarga", async () => {
        const env = await setup();
        await answer(env, eventPage(threeEvents()));
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        env.messages$.next({ ...REAL_MESSAGES.balanceChanged, groupId: "dddddddd-dddd-4ddd-8ddd-dddddddd0002" });
        vi.advanceTimersByTime(1000);
        vi.useRealTimers();
        TestBed.tick();
        expect(lists(env)).toHaveLength(0);
    });

    it("mientras los hogares cargan muestra el esqueleto y sin hogar el estado global de F8", async () => {
        const loading = await setup({ status: "loading" });
        expect(loading.root.querySelector("zx-skeleton")).not.toBeNull();
        expect(lists(loading)).toHaveLength(0);
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        const none = await setup({ withGroup: false });
        expect(text(none.root)).toContain("Todavía no tienes un hogar");
        expect(none.root.querySelector("a[href='/grupo']")).not.toBeNull();
        expect(lists(none)).toHaveLength(0);
    });

    it("con error de hogares muestra el estado de error y «Reintentar» pide los hogares", async () => {
        const env = await setup({ status: "error" });
        const retry = [...env.root.querySelectorAll("zx-error-state button")].find(
            (b) => b.textContent.trim() === "Reintentar",
        ) as HTMLButtonElement;
        retry.click();
        expect(env.active.refresh).toHaveBeenCalledTimes(1);
        expect(lists(env)).toHaveLength(0);
    });

    it("la lista es semántica y entra con animación", async () => {
        const env = await setup();
        await answer(env, eventPage(threeEvents()));
        const list = query(env.root, "ul");
        expect(list.getAttribute("aria-label")).toBe("Eventos del hogar");
        expect(list.classList.contains("zx-content-in")).toBe(true);
        expect([...list.children].every((item) => item.tagName === "LI" && item.classList.contains("zx-item-in"))).toBe(
            true,
        );
        expect(query(env.root, "h2").textContent.trim()).toBe("Eventos recientes");
    });
});
