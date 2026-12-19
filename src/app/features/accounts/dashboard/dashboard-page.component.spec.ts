import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { BreakpointObserver } from "@angular/cdk/layout";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { of } from "rxjs";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { NOW, TIME_ZONE, setFormat } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { DashboardPageComponent } from "./dashboard-page.component";
import { card, emptySummary, fullSummary, upcoming } from "./dashboard-fixtures";
import type { DashboardSummary } from "./dashboard-model";

const URL = "/api/v1/tablero";
const role = signal<"MEMBER" | "READER">("MEMBER");

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 14; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

async function open(
    url = "/",
    as: "MEMBER" | "READER" = "MEMBER",
    clock: { now: string; userZone: boolean } = { now: "2026-12-12T18:00:00Z", userZone: false },
    threeColumns = false,
) {
    role.set(as);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "", component: DashboardPageComponent },
                { path: "otra", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: { status: signal("authenticated"), role, user: signal({ name: "Ana López" }) },
            },
            { provide: NOW, useValue: () => new Date(clock.now) },
            {
                provide: BreakpointObserver,
                useValue: { observe: () => of({ matches: threeColumns, breakpoints: {} }) },
            },
            ...(clock.userZone ? [] : [{ provide: TIME_ZONE, useValue: "America/Mexico_City" }]),
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    await harness.navigateByUrl(url);
    await settle(harness.fixture);
    const el = harness.fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const view = {
        harness,
        http,
        el,
        router,
        fixture: harness.fixture,
        requests: () => http.match((r) => r.url === URL),
        one: (): TestRequest => http.expectOne((r) => r.url === URL),
        async respond(request: TestRequest, body: DashboardSummary | null, status = 200) {
            if (status === 200) {
                request.flush(body);
            } else {
                request.flush(
                    { error: { code: "internal_server_error", message: "Internal failure" } },
                    { status, statusText: "err" },
                );
            }
            await settle(harness.fixture);
        },
        text: () => spacedText(el),
        query: () => router.parseUrl(router.url).queryParams,
        button: (label: string) =>
            [...el.querySelectorAll<HTMLElement>("button, a")].find((b) => spacedText(b).includes(label)),
        async press(label: string) {
            view.button(label)?.click();
            await settle(harness.fixture);
        },
    };
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("DashboardPageComponent: carga", () => {
    it("pide una sola vez GET /tablero con recentLimit=10 y upcomingDays=30 y ninguna otra ruta", async () => {
        const v = await open();
        const request = v.one();
        expect(request.request.method).toBe("GET");
        expect(request.request.params.get("recentLimit")).toBe("10");
        expect(request.request.params.get("upcomingDays")).toBe("30");
        await v.respond(request, fullSummary());
        v.http.verify();
    });

    it.each([
        ["/?dias=7", "30"],
        ["/?dias=30", "30"],
        ["/?dias=90", "90"],
        ["/?dias=45", "30"],
    ])("con %s pide upcomingDays=%s (al menos 30 para cubrir el mes)", async (url, requested) => {
        const v = await open(url);
        expect(v.one().request.params.get("upcomingDays")).toBe(requested);
    });

    it("saluda con el nombre, muestra la fecha larga y un esqueleto con aria-busy mientras carga", async () => {
        const v = await open();
        expect(query(v.el, "h1").textContent.trim()).toBe("Hola, Ana López");
        expect(query(v.el, "zx-page-header p").textContent.trim()).toBe("Sábado, 12 de diciembre");
        const skeleton = query(v.el, "zx-dashboard-skeleton");
        expect(skeleton.getAttribute("aria-busy")).toBe("true");
        expect(skeleton.querySelectorAll("zx-skeleton").length).toBeGreaterThan(3);
        await v.respond(v.one(), fullSummary());
        expect(v.el.querySelector("zx-dashboard-skeleton")).toBeNull();
    });

    it("al terminar muestra los bloques con zx-content-in y «Actualizado a las 12:05»", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        const board = query(v.el, "[role='region'][aria-label='Resumen de tus finanzas']");
        expect(board.classList.contains("zx-content-in")).toBe(true);
        for (const selector of [
            "zx-dashboard-balance",
            "zx-dashboard-alerts",
            "zx-dashboard-accounts",
            "zx-dashboard-month-total",
            "zx-dashboard-people",
            "zx-dashboard-upcoming",
            "zx-dashboard-recent",
        ]) {
            expect(board.querySelector(selector), selector).not.toBeNull();
        }
        expect(board.querySelector("zx-dashboard-cards")).toBeNull();
        expect(query(v.el, "[data-testid='updated']").textContent.trim()).toBe("· Actualizado a las 12:05");
        expect(query(v.el, "[data-testid='updated']").getAttribute("aria-live")).toBe("polite");
    });

    it("los bloques entran escalonados con --zx-index, uno por bloque y sin repetir", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        const blocks = [
            ...v.el.querySelectorAll<HTMLElement>(
                "[role='region'] > .zx-item-in, [role='region'] .contents > .zx-item-in",
            ),
        ];
        expect(blocks).toHaveLength(7);
        expect(blocks.map((block) => block.style.getPropertyValue("--zx-index")).sort()).toEqual([
            "0",
            "1",
            "2",
            "3",
            "4",
            "5",
            "6",
        ]);
    });

    it("«Actualizado a las» va en el subtítulo de la cabecera, junto a la fecha larga, y no en una línea suelta", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        const subtitle = query(v.el, "zx-page-header p");
        expect(spacedText(subtitle)).toContain("Sábado, 12 de diciembre");
        expect(query(subtitle, "[data-testid='updated']").textContent).toContain("Actualizado a las 12:05");
        expect(v.el.querySelectorAll("[data-testid='updated']")).toHaveLength(1);
        expect(v.el.querySelector("host > p, :scope > p")).toBeNull();
    });

    it("un error muestra el estado de error en español y «Reintentar» pide de nuevo", async () => {
        const v = await open();
        await v.respond(v.one(), null, 500);
        expect(v.el.querySelector("zx-error-state")).not.toBeNull();
        expect(v.text()).not.toContain("Internal failure");
        expect(v.el.querySelector("zx-dashboard-skeleton")).toBeNull();
        await v.press("Reintentar");
        const retry = v.one();
        await v.respond(retry, fullSummary());
        expect(v.el.querySelector("zx-error-state")).toBeNull();
        expect(v.el.querySelector("zx-dashboard-accounts")).not.toBeNull();
    });
});

describe("DashboardPageComponent: actualizar y ventana", () => {
    it("«Actualizar» atenúa el contenido con aria-busy, gira el icono y bloquea la doble pulsación", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        await v.press("Actualizar");
        const board = query(v.el, "[role='region']");
        expect(board.classList.contains("opacity-60")).toBe(true);
        expect(board.getAttribute("aria-busy")).toBe("true");
        const refresh = v.button("Actualizando");
        if (!refresh) {
            throw new Error("Sin botón Actualizando");
        }
        expect(refresh.getAttribute("aria-disabled")).toBe("true");
        expect(refresh.querySelector(".animate-spin")).not.toBeNull();
        refresh.click();
        await settle(v.fixture);
        const pending = v.requests();
        expect(pending).toHaveLength(1);
        await v.respond(pending[0], fullSummary());
        expect(board.classList.contains("opacity-60")).toBe(false);
        expect(board.getAttribute("aria-busy")).toBeNull();
        expect(v.button("Actualizar")?.getAttribute("aria-disabled")).toBeNull();
    });

    it("el botón «Actualizar» mide al menos 44 px de alto (min-h-11)", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        expect(v.button("Actualizar")?.classList.contains("min-h-11")).toBe(true);
    });

    it("las cifras que cambian entre cargas resaltan y no en la primera", async () => {
        const v = await open();
        const first = fullSummary();
        await v.respond(v.one(), first);
        const assets = query(v.el, "[data-testid='assets']");
        expect(assets.classList.contains("zx-value-flash")).toBe(false);
        await v.press("Actualizar");
        await v.respond(v.one(), {
            ...first,
            accounts: { ...first.accounts, assetsInCents: first.accounts.assetsInCents + 1_000 },
        });
        expect(assets.classList.contains("zx-value-flash")).toBe(true);
    });

    it("«Actualizar» sin conexión conserva el contenido y avisa «No se pudo actualizar» con «Reintentar»", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        await v.press("Actualizar");
        await v.respond(v.one(), null, 500);
        expect(v.el.querySelector("zx-dashboard-accounts")).not.toBeNull();
        expect(v.el.querySelector("zx-error-state")).toBeNull();
        const alert = query(v.el, "zx-alert");
        expect(spacedText(alert)).toContain("No se pudo actualizar");
        await v.press("Reintentar");
        await v.respond(v.one(), fullSummary());
        expect(v.text()).not.toContain("No se pudo actualizar");
    });

    it("elegir 7 días la refleja en la URL, filtra «Próximos pagos» y no repite la llamada de 30 días", async () => {
        const v = await open();
        const base = fullSummary();
        await v.respond(v.one(), {
            ...base,
            upcoming: {
                ...base.upcoming,
                items: [
                    upcoming({ description: "Cercano", daysUntilDue: 2 }),
                    upcoming({ description: "Lejano", dueDate: "2027-01-05", daysUntilDue: 24 }),
                ],
            },
        });
        expect(query(v.el, "zx-dashboard-upcoming").textContent).toContain("Lejano");
        await v.press("7 días");
        expect(v.query()["dias"]).toBe("7");
        expect(v.requests()).toHaveLength(0);
        const pressed = [...v.el.querySelectorAll("zx-chip-group button")].map((b) => b.getAttribute("aria-pressed"));
        expect(pressed).toEqual(["true", "false", "false"]);
        expect(query(v.el, "zx-dashboard-upcoming").textContent).toContain("Cercano");
        expect(query(v.el, "zx-dashboard-upcoming").textContent).not.toContain("Lejano");
        await v.press("30 días");
        expect(query(v.el, "zx-dashboard-upcoming").textContent).toContain("Lejano");
        expect(v.requests()).toHaveLength(0);
    });

    it("la ventana de 7 días no recorta «Debes este mes»: las cuotas del mes siguen con la ventana de 30", async () => {
        const v = await open("/?dias=7");
        const base = fullSummary();
        await v.respond(v.one(), {
            ...base,
            upcoming: {
                ...base.upcoming,
                items: [
                    upcoming({
                        kind: "INSTALLMENT",
                        sourceId: "p1",
                        dueDate: "2026-12-28",
                        daysUntilDue: 16,
                        amountInCents: 40_000,
                    }),
                ],
            },
        });
        expect(query(v.el, "zx-dashboard-month-total [data-testid='installments-total']").textContent.trim()).toBe(
            "$400.00",
        );
        expect(query(v.el, "zx-dashboard-upcoming").textContent).not.toContain("Mensualidad");
    });

    it("pasar de 90 a 7 días vuelve a pedir el tablero con 30", async () => {
        const v = await open("/?dias=90");
        await v.respond(v.one(), fullSummary());
        await v.press("7 días");
        expect(v.one().request.params.get("upcomingDays")).toBe("30");
    });

    it("recargar la URL con `dias=90` reproduce la ventana", async () => {
        const v = await open("/?dias=90");
        await v.respond(v.one(), fullSummary());
        const pressed = [...v.el.querySelectorAll("zx-chip-group button")].map((b) => b.getAttribute("aria-pressed"));
        expect(pressed).toEqual(["false", "false", "true"]);
    });
});

describe("DashboardPageComponent: vacíos y roles", () => {
    it("un usuario sin nada ve una sola bienvenida con «Crear cuenta» y ningún bloque", async () => {
        const v = await open();
        await v.respond(v.one(), emptySummary());
        const empty = query(v.el, "zx-empty-state");
        expect(query(empty, "h2").textContent.trim()).toBe("Empieza creando una cuenta");
        expect(query(empty, "a").getAttribute("href")).toBe("/cuentas/nueva");
        expect(v.el.querySelectorAll("zx-empty-state")).toHaveLength(1);
        expect(v.el.querySelector("zx-dashboard-accounts")).toBeNull();
    });

    it("un lector sin nada ve la bienvenida sin «Crear cuenta»", async () => {
        const v = await open("/", "READER");
        await v.respond(v.one(), emptySummary());
        expect(v.text()).toContain("Empieza creando una cuenta");
        expect(v.el.querySelector("zx-empty-state a")).toBeNull();
    });

    it("con solo cuentas muestra los bloques y cada uno con su vacío", async () => {
        const v = await open();
        const base = emptySummary();
        await v.respond(v.one(), {
            ...base,
            accounts: { ...fullSummary().accounts },
        });
        expect(v.el.querySelector("zx-dashboard-accounts")).not.toBeNull();
        expect(v.text()).toContain("No tienes pagos pendientes este mes");
        expect(v.text()).toContain("Nadie te debe por ahora");
        expect(v.text()).toContain("Sin pagos en los próximos 30 días");
        expect(v.text()).toContain("Aún no tienes movimientos");
        expect(v.text()).not.toContain("Empieza creando una cuenta");
        expect(v.el.querySelector("zx-dashboard-alerts")).toBeNull();
    });

    it("«Registrar movimiento» apunta al formulario con origen=inicio y no existe para un lector", async () => {
        const writer = await open();
        await writer.respond(writer.one(), fullSummary());
        expect(writer.el.querySelector("zx-page-header [data-testid='register-movement']")?.getAttribute("href")).toBe(
            "/movimientos/nuevo?origen=inicio",
        );
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const reader = await open("/", "READER");
        await reader.respond(reader.one(), fullSummary());
        expect(reader.el.querySelector("[data-testid='register-movement']")).toBeNull();
        expect(reader.el.querySelector("zx-dashboard-accounts")).not.toBeNull();
        expect(reader.el.querySelector("zx-dashboard-recent")).not.toBeNull();
    });

    it("el bloque de alertas aparece solo con alertas", async () => {
        const v = await open();
        const base = fullSummary();
        await v.respond(v.one(), {
            ...base,
            owes: { ...base.owes, cards: [card({ daysUntilCutOff: 40 })] },
            upcoming: { ...base.upcoming, items: [upcoming({ daysUntilDue: 20 })] },
        });
        expect(v.el.querySelector("zx-dashboard-alerts")).toBeNull();
        await v.press("Actualizar");
        await v.respond(v.one(), { ...base, reconciled: false });
        expect(v.el.querySelector("zx-dashboard-alerts zx-alert")).not.toBeNull();
    });

    it("al volver al Inicio (p. ej. tras registrar un movimiento) el tablero se pide de nuevo", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        await v.harness.navigateByUrl("/otra");
        await settle(v.fixture);
        expect(v.el.querySelector("zx-dashboard-page")).toBeNull();
        await v.harness.navigateByUrl("/");
        await settle(v.fixture);
        expect(v.one().request.params.get("recentLimit")).toBe("10");
    });

    it("con la zona del usuario: al cambiarla y volver al Inicio se pide /tablero otra vez y la cabecera usa el día de la nueva zona", async () => {
        const v = await open("/", "MEMBER", { now: "2026-12-18T06:30:00Z", userZone: true });
        await v.respond(v.one(), fullSummary());
        expect(query(v.el, "zx-page-header p").textContent).toContain("Viernes, 18 de diciembre");
        await v.harness.navigateByUrl("/otra");
        await settle(v.fixture);
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: "America/Mazatlan" });
        await v.harness.navigateByUrl("/");
        await settle(v.fixture);
        expect(v.requests()).toHaveLength(1);
        expect(query(v.el, "zx-page-header p").textContent).toContain("Jueves, 17 de diciembre");
    });
});

describe("DashboardPageComponent: layout", () => {
    const names = (container: Element) =>
        [...container.children].map((child) => child.tagName.toLowerCase().replace("zx-dashboard-", ""));
    const columns = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>("[role='region'] > div.contents")];

    it("de 768 a 1535 px: dos columnas apiladas (7 y 5) sin filas alineadas, con el orden de la lateral", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        const [main, side] = columns(v.el);
        expect(columns(v.el)).toHaveLength(2);
        expect(main.className).toContain("md:col-span-7");
        expect(side.className).toContain("md:col-span-5");
        expect(names(main)).toEqual(["accounts", "recent"]);
        expect(names(side)).toEqual(["month-total", "upcoming", "people"]);
        const region = query(v.el, "[role='region']");
        expect(region.className).toContain("md:grid-cols-12");
        expect(region.className).not.toContain("items-start");
        expect(region.className).not.toContain("lg:grid-cols-12");
        expect(v.el.querySelector(".h-full")?.closest("zx-dashboard-accounts, zx-dashboard-upcoming")).toBeNull();
    });

    it("desde 1536 px: tres columnas 5/4/3 con las alertas y los recientes en la tercera y el saldo a todo el ancho", async () => {
        const v = await open("/", "MEMBER", { now: "2026-12-12T18:00:00Z", userZone: false }, true);
        await v.respond(v.one(), fullSummary());
        const [a, b, c] = columns(v.el);
        expect(columns(v.el)).toHaveLength(3);
        expect([a, b, c].map((col) => /md:col-span-(\d)/.exec(col.className)?.[1])).toEqual(["5", "4", "3"]);
        expect(names(a)).toEqual(["accounts", "people"]);
        expect(names(b)).toEqual(["month-total", "upcoming"]);
        expect(names(c)).toEqual(["alerts", "recent"]);
        expect(query(v.el, "zx-dashboard-balance").className).not.toContain("xl:col-span-7");
        expect(query(v.el, "zx-dashboard-balance").className).toContain("md:col-span-12");
    });

    it("por debajo de 768 px el orden visual es saldo, alertas, cuentas, Debes, Próximos, Te deben y Recientes", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        const ordered = [
            ...v.el.querySelectorAll<HTMLElement>(
                "[role='region'] > .zx-item-in, [role='region'] > .contents > .zx-item-in",
            ),
        ]
            .map((block) => ({
                name: block.tagName.toLowerCase().replace("zx-dashboard-", ""),
                order: Number(/order-(\d)/.exec(block.className)?.[1]),
            }))
            .sort((x, y) => x.order - y.order)
            .map((item) => item.name);
        expect(ordered).toEqual(["balance", "alerts", "accounts", "month-total", "upcoming", "people", "recent"]);
    });

    it("el saldo comparte la primera fila con las alertas desde 1280 px y sin alertas ocupa todo el ancho", async () => {
        const withAlerts = await open();
        await withAlerts.respond(withAlerts.one(), fullSummary());
        expect(query(withAlerts.el, "zx-dashboard-balance").className).toContain("xl:col-span-7");
        expect(query(withAlerts.el, "zx-dashboard-alerts").className).toContain("xl:col-span-5");
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const quiet = await open();
        const calm = fullSummary();
        await quiet.respond(quiet.one(), {
            ...calm,
            owes: { ...calm.owes, cards: [] },
            upcoming: { windowDays: 30, truncated: false, items: [] },
        });
        expect(quiet.el.querySelector("zx-dashboard-alerts")).toBeNull();
        expect(query(quiet.el, "zx-dashboard-balance").className).not.toContain("xl:col-span-7");
        expect(query(quiet.el, "zx-dashboard-balance").className).toContain("md:col-span-12");
    });

    it("una alerta visible con «Confirmar» quita esa acción de la fila de «Próximos pagos»", async () => {
        const v = await open();
        const base = fullSummary();
        await v.respond(v.one(), {
            ...base,
            upcoming: {
                ...base.upcoming,
                items: [
                    upcoming({
                        kind: "RECURRING_PAYMENT",
                        sourceId: "rec-1",
                        description: "Internet",
                        dueDate: "2026-12-14",
                        daysUntilDue: 2,
                    }),
                ],
            },
        });
        const alerts = spacedText(query(v.el, "zx-dashboard-alerts"));
        expect(alerts).toContain("Confirmar");
        expect(spacedText(query(v.el, "zx-dashboard-upcoming"))).not.toContain("Confirmar");
    });
});
