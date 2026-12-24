import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { HeaderRefresh, ModalOutcome, NOW, TIME_ZONE, setFormat } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { DashboardPageComponent } from "./dashboard-page.component";
import { card, emptySummary, fullSummary, ORO, upcoming, VISA } from "./dashboard-fixtures";
import { cycleView, totals } from "../cutoffs/cutoff-fixtures";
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
    emailVerified = true,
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
                useValue: {
                    status: signal("authenticated"),
                    role,
                    user: signal({ id: "u1", name: "Ana López", email: "ana@example.com", emailVerified }),
                },
            },
            { provide: NOW, useValue: () => new Date(clock.now) },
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
        cycles: () => http.match((r) => r.url.endsWith("/ciclos")),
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
        // «Actualizar» vive en la cabecera del shell: la vista se conecta a HeaderRefresh.
        async refresh() {
            TestBed.inject(HeaderRefresh).run();
            await settle(harness.fixture);
        },
    };
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
});

const buttons = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>("button, a")];

describe("DashboardPageComponent: carga", () => {
    it("pide una sola vez GET /tablero con recentLimit=10 y upcomingDays=30 y ninguna otra ruta antes de pintar", async () => {
        const v = await open();
        const request = v.one();
        expect(request.request.method).toBe("GET");
        expect(request.request.params.get("recentLimit")).toBe("10");
        expect(request.request.params.get("upcomingDays")).toBe("30");
        expect(v.cycles()).toHaveLength(0);
        await v.respond(request, fullSummary());
        expect(v.requests()).toHaveLength(0);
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

    it("mientras carga: un solo h1 con el saludo y la fecha larga, esqueleto con aria-busy, sin cabecera de página que desplace el contenido y sin botones de cuerpo", async () => {
        const v = await open();
        expect(v.el.querySelectorAll("h1")).toHaveLength(1);
        expect(query(v.el, "h1").textContent.trim()).toBe("Hola, Ana López");
        expect(query(v.el, "h1").classList.contains("sr-only")).toBe(true);
        expect(v.el.querySelector("zx-page-header")).toBeNull();
        const skeleton = query(v.el, "zx-dashboard-skeleton");
        expect(skeleton.getAttribute("aria-busy")).toBe("true");
        expect(skeleton.getAttribute("role")).toBe("status");
        for (const block of ["hero", "rings", "agenda", "recent", "people", "month", "accounts"]) {
            expect(skeleton.querySelector(`[data-testid='skeleton-${block}']`), block).not.toBeNull();
        }
        expect(v.el.querySelector("[data-testid='body-refresh']")).toBeNull();
        await v.respond(v.one(), fullSummary());
        expect(v.el.querySelector("zx-dashboard-skeleton")).toBeNull();
    });

    it("con datos no hay cabecera de página: el único h1 es la apertura y el saludo pasa a la línea superior", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        expect(v.el.querySelector("zx-page-header")).toBeNull();
        const headings = v.el.querySelectorAll("h1");
        expect(headings).toHaveLength(1);
        expect(spacedText(headings[0])).toBe("Tu liquidez disponible hoy es $20,000.00");
        const kicker = spacedText(query(v.el, "[data-testid='hero-kicker']"));
        expect(kicker).toBe("Sábado 12 de diciembre · Actualizado a las 12:05 · Ana López");
        expect(v.el.querySelectorAll("[data-testid='updated']")).toHaveLength(1);
        expect(query(v.el, "[data-testid='updated']").getAttribute("aria-live")).toBe("polite");
    });

    it("al terminar muestra los seis bloques con zx-content-in y ya no existen las alertas ni los próximos pagos", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        const board = query(v.el, "[role='region'][aria-label='Resumen de tus finanzas']");
        expect(board.classList.contains("zx-content-in")).toBe(true);
        for (const selector of [
            "zx-dashboard-balance",
            "zx-dashboard-agenda",
            "zx-dashboard-recent",
            "zx-dashboard-month-total",
            "zx-dashboard-accounts",
            "zx-dashboard-people",
        ]) {
            expect(board.querySelector(selector), selector).not.toBeNull();
        }
        expect(board.querySelector("zx-dashboard-alerts")).toBeNull();
        expect(board.querySelector("zx-dashboard-upcoming")).toBeNull();
    });

    it("los bloques entran escalonados con --zx-index, uno por bloque y sin repetir", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        const blocks = [
            ...v.el.querySelectorAll<HTMLElement>(
                "[role='region'] > .zx-item-in, [role='region'] .contents > .zx-item-in",
            ),
        ];
        expect(blocks).toHaveLength(6);
        expect(blocks.map((block) => block.style.getPropertyValue("--zx-index")).sort()).toEqual([
            "0",
            "1",
            "2",
            "3",
            "4",
            "5",
        ]);
    });

    it("el contenedor mide como el diseño: 1152 px (max-w-6xl) centrado", async () => {
        const v = await open();
        expect(v.el.querySelector("zx-dashboard-page")?.className).toContain("max-w-6xl");
        expect(v.el.querySelector("zx-dashboard-page")?.className).toContain("mx-auto");
    });
});

describe("DashboardPageComponent: error", () => {
    it("la tarjeta de error dice el título y el mensaje por código, un solo h1 y botones «Actualizar», «Registrar movimiento» y «Reintentar»", async () => {
        const v = await open();
        await v.respond(v.one(), null, 500);
        expect(v.el.querySelectorAll("h1")).toHaveLength(1);
        expect(query(v.el, "h1").textContent.trim()).toBe("Hola, Ana López");
        const card_ = query(v.el, "zx-dashboard-state-card");
        expect(query(card_, "h2").textContent.trim()).toBe("No pudimos cargar la información");
        expect(card_.className).toContain("flex-1");
        expect(query(card_, "section").className).toContain("max-w-lg");
        expect(v.text()).not.toContain("Internal failure");
        expect(v.el.querySelector("zx-dashboard-skeleton")).toBeNull();
        const labels = buttons(v.el).map((b) => spacedText(b));
        expect(labels).toContain("Actualizar");
        expect(labels).toContain("Registrar movimiento");
        expect(labels).toContain("Reintentar");
        expect(query(v.el, "[data-testid='error-retry']").className).toContain("bg-primary");
        expect(query(v.el, "[data-testid='body-refresh']").className).not.toContain("bg-primary");
        expect(query(v.el, "[data-testid='register-movement']").getAttribute("href")).toContain(
            "(modal:movimiento/nuevo)",
        );
    });

    it("sin conexión el título y el icono son los de «No hay conexión»", async () => {
        const v = await open();
        v.one().error(new ProgressEvent("error"));
        await settle(v.fixture);
        expect(query(v.el, "zx-dashboard-state-card h2").textContent.trim()).toBe("No hay conexión");
        expect(query(v.el, "zx-dashboard-state-card .material-symbols-outlined").textContent.trim()).toBe("cloud_off");
    });

    it("«Reintentar» pide de nuevo con la ventana elegida y recupera el tablero", async () => {
        const v = await open("/?dias=90");
        await v.respond(v.one(), null, 500);
        await v.press("Reintentar");
        const retry = v.one();
        expect(retry.request.params.get("upcomingDays")).toBe("90");
        await v.respond(retry, fullSummary());
        expect(v.el.querySelector("zx-dashboard-state-card")).toBeNull();
        expect(v.el.querySelector("zx-dashboard-accounts")).not.toBeNull();
    });

    it("el botón «Actualizar» del cuerpo también reintenta y un lector no ve «Registrar movimiento»", async () => {
        const v = await open("/", "READER");
        await v.respond(v.one(), null, 500);
        expect(v.el.querySelector("[data-testid='register-movement']")).toBeNull();
        await v.press("Actualizar");
        expect(v.requests()).toHaveLength(1);
    });
});

describe("DashboardPageComponent: actualizar y ventana", () => {
    it("«Actualizar» atenúa el contenido con aria-busy, gira el icono y bloquea la doble pulsación", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        await v.refresh();
        const board = query(v.el, "[role='region']");
        expect(board.classList.contains("opacity-60")).toBe(true);
        expect(board.getAttribute("aria-busy")).toBe("true");
        const header = TestBed.inject(HeaderRefresh);
        expect(header.busy()).toBe(true);
        expect(header.label()).toBe("Actualizando…");
        await settle(v.fixture);
        const pending = v.requests();
        expect(pending).toHaveLength(1);
        await v.respond(pending[0], fullSummary());
        expect(board.classList.contains("opacity-60")).toBe(false);
        expect(board.getAttribute("aria-busy")).toBeNull();
        expect(header.busy()).toBe(false);
        expect(header.label()).toBe("Actualizar");
    });

    it("el botón de la cabecera se conecta mientras el Inicio está en pantalla y no hay otro botón en el cuerpo con datos", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        const header = TestBed.inject(HeaderRefresh);
        expect(v.button("Actualizar")).toBeUndefined();
        expect(v.el.querySelector("[data-testid='body-refresh']")).toBeNull();
        expect(header.available()).toBe(true);
        expect(header.label()).toBe("Actualizar");
        await v.harness.navigateByUrl("/otra");
        expect(header.available()).toBe(false);
    });

    it("pulsar «Actualizar» dos veces seguidas con el tablero ocupado no repite el pedido", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        await v.refresh();
        await v.refresh();
        expect(v.requests()).toHaveLength(1);
    });

    it("las cifras que cambian entre cargas resaltan y no en la primera", async () => {
        const v = await open();
        const first = fullSummary();
        await v.respond(v.one(), first);
        const assets = query(v.el, "[data-testid='assets']");
        expect(assets.classList.contains("zx-value-flash")).toBe(false);
        await v.refresh();
        await v.respond(v.one(), {
            ...first,
            accounts: { ...first.accounts, assetsInCents: first.accounts.assetsInCents + 1_000 },
        });
        expect(assets.classList.contains("zx-value-flash")).toBe(true);
    });

    it("una recarga fallida conserva los datos y avisa «No se pudo actualizar» con «Reintentar»", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        await v.refresh();
        await v.respond(v.one(), null, 500);
        expect(v.el.querySelector("zx-dashboard-accounts")).not.toBeNull();
        expect(v.el.querySelector("zx-dashboard-state-card")).toBeNull();
        const alert = query(v.el, "zx-alert");
        expect(spacedText(alert)).toContain("No se pudo actualizar");
        await v.press("Reintentar");
        await v.respond(v.one(), fullSummary());
        expect(v.text()).not.toContain("No se pudo actualizar");
    });

    it("elegir 7 días la refleja en la URL, filtra la agenda y no repite la llamada de 30 días", async () => {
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
        expect(query(v.el, "zx-dashboard-agenda").textContent).toContain("Lejano");
        await v.press("7 días");
        expect(v.query()["dias"]).toBe("7");
        expect(v.requests()).toHaveLength(0);
        const pressed = [...v.el.querySelectorAll("zx-dashboard-agenda zx-dashboard-segmented button")].map((b) =>
            b.getAttribute("aria-pressed"),
        );
        expect(pressed).toEqual(["true", "false", "false"]);
        expect(query(v.el, "zx-dashboard-agenda").textContent).toContain("Cercano");
        expect(query(v.el, "zx-dashboard-agenda").textContent).not.toContain("Lejano");
        await v.press("30 días");
        expect(query(v.el, "zx-dashboard-agenda").textContent).toContain("Lejano");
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
        expect(query(v.el, "zx-dashboard-agenda").textContent).not.toContain("Mensualidad");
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
        const pressed = [...v.el.querySelectorAll("zx-dashboard-agenda zx-dashboard-segmented button")].map((b) =>
            b.getAttribute("aria-pressed"),
        );
        expect(pressed).toEqual(["false", "false", "true"]);
    });
});

describe("DashboardPageComponent: importe de los cortes", () => {
    const withCards = (cards: ReturnType<typeof card>[]) => {
        const base = fullSummary();
        return { ...base, owes: { ...base.owes, cards } };
    };
    const cycle = (cents: number, status: "CURRENT" | "CLOSED" = "CURRENT") =>
        cycleView({
            cycle: {
                cutOffDate: "2026-12-15",
                startDate: "2026-11-15",
                endDate: "2026-12-14",
                paymentDueDate: null,
                status,
            },
            totals: totals({ cycleTotalInCents: cents }),
        });

    it("tras pintar el tablero pide el ciclo de la tarjeta con corte en la ventana y pone el importe estimado en su fila", async () => {
        const v = await open();
        await v.respond(v.one(), withCards([card()]));
        const [request] = v.cycles();
        expect(request.request.url).toBe(`/api/v1/cuentas/${VISA}/ciclos`);
        expect(request.request.params.get("limit")).toBe("1");
        request.flush(cycle(150_000));
        await settle(v.fixture);
        const row = query(v.el, "zx-dashboard-agenda [data-kind='CUTOFF']");
        expect(query(row, "[data-testid='agenda-amount']").textContent.trim()).toBe("$1,500.00");
        expect(query(row, "[data-testid='agenda-estimated']").textContent.trim()).toBe("estimado");
    });

    it("pide solo las cuatro tarjetas con el corte más cercano y un fallo deja esa fila sin importe", async () => {
        const v = await open();
        const many = ["a", "b", "c", "d", "e"].map((id, index) =>
            card({ accountId: id, name: id.toUpperCase(), nextCutOffDate: "2026-12-20", daysUntilCutOff: index + 1 }),
        );
        await v.respond(v.one(), withCards(many));
        const requests = v.cycles();
        expect(requests.map((r) => r.request.url.split("/")[4])).toEqual(["a", "b", "c", "d"]);
        requests[0].flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "err" },
        );
        requests.slice(1).forEach((r) => {
            r.flush(cycle(1_000));
        });
        await settle(v.fixture);
        const rows = [...v.el.querySelectorAll("zx-dashboard-agenda [data-kind='CUTOFF']")];
        expect(rows).toHaveLength(5);
        expect(rows[0].querySelector("[data-testid='agenda-amount']")).toBeNull();
        expect(rows[1].querySelector("[data-testid='agenda-amount']")).not.toBeNull();
        expect(rows[4].querySelector("[data-testid='agenda-amount']")).toBeNull();
    });

    it("cambiar el horizonte con las mismas tarjetas no vuelve a pedir los ciclos", async () => {
        const v = await open();
        await v.respond(v.one(), withCards([card()]));
        expect(v.cycles()).toHaveLength(1);
        await v.press("7 días");
        await settle(v.fixture);
        expect(v.cycles()).toHaveLength(0);
    });

    it("un ciclo cerrado se muestra sin «estimado» y sin tarjetas en la ventana no se pide nada", async () => {
        const v = await open();
        await v.respond(v.one(), withCards([card({ accountId: ORO })]));
        v.cycles()[0].flush(cycle(90_000, "CLOSED"));
        await settle(v.fixture);
        expect(v.el.querySelector("[data-testid='agenda-estimated']")).toBeNull();
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const none = await open("/?dias=7");
        await none.respond(none.one(), withCards([card({ nextCutOffDate: "2027-01-20", daysUntilCutOff: 39 })]));
        expect(none.cycles()).toHaveLength(0);
    });
});

describe("DashboardPageComponent: vacíos y roles", () => {
    it("un usuario sin nada ve la cabecera, una sola tarjeta de bienvenida y «Actualizar», «Registrar movimiento» y «Crear cuenta»", async () => {
        const v = await open();
        await v.respond(v.one(), emptySummary());
        expect(v.el.querySelectorAll("h1")).toHaveLength(1);
        expect(query(v.el, "h1").textContent.trim()).toBe("Hola, Ana López");
        const empty = query(v.el, "zx-dashboard-state-card");
        expect(query(empty, "h2").textContent.trim()).toBe("Empieza creando una cuenta");
        expect(query(empty, "section").className).toContain("max-w-lg");
        expect(query(empty, "a").getAttribute("href")).toBe("/(modal:cuenta/nueva)");
        expect(v.el.querySelectorAll("zx-dashboard-state-card")).toHaveLength(1);
        expect(v.el.querySelector("zx-dashboard-accounts")).toBeNull();
        expect(spacedText(query(v.el, "[data-testid='body-refresh']"))).toBe("Actualizar");
        expect(query(v.el, "[data-testid='register-movement']").getAttribute("href")).toContain(
            "(modal:movimiento/nuevo)",
        );
        expect(query(v.el, "zx-page-header").textContent).toContain("Actualizado a las 12:05");
    });

    it("un lector sin nada ve la bienvenida sin «Crear cuenta» ni «Registrar movimiento»", async () => {
        const v = await open("/", "READER");
        await v.respond(v.one(), emptySummary());
        expect(v.text()).toContain("Empieza creando una cuenta");
        expect(v.text()).toContain("Cuando haya cuentas y movimientos");
        expect(query(v.el, "zx-dashboard-state-card").querySelector("a")).toBeNull();
        expect(v.el.querySelector("[data-testid='register-movement']")).toBeNull();
    });

    it("«Actualizar» del cuerpo vacío vuelve a pedir el tablero", async () => {
        const v = await open();
        await v.respond(v.one(), emptySummary());
        await v.press("Actualizar");
        const request = v.one();
        await v.respond(request, fullSummary());
        expect(v.el.querySelector("zx-dashboard-accounts")).not.toBeNull();
    });

    it("con solo cuentas muestra los bloques y cada uno con su vacío", async () => {
        const v = await open();
        const base = emptySummary();
        await v.respond(v.one(), { ...base, accounts: { ...fullSummary().accounts } });
        expect(v.el.querySelector("zx-dashboard-accounts")).not.toBeNull();
        expect(v.text()).toContain("No tienes pagos pendientes este mes");
        expect(v.text()).toContain("Nadie te debe por ahora");
        expect(v.text()).toContain("Sin pagos en los próximos 30 días");
        expect(v.text()).toContain("Aún no tienes movimientos");
        expect(v.text()).not.toContain("Empieza creando una cuenta");
    });

    it("un lector con datos no ve acciones de escritura: ni «Confirmar», «Pagar» ni «Registrar movimiento»", async () => {
        const v = await open("/", "READER");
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
                    upcoming({ dueDate: "2026-12-20" }),
                ],
            },
        });
        const labels = buttons(v.el).map((b) => b.textContent.trim());
        expect(labels.filter((label) => /^(Confirmar|Pagar)/.test(label))).toEqual([]);
        expect(v.el.querySelector("[data-testid='register-movement']")).toBeNull();
        expect(v.text()).not.toContain("Ver pago");
        expect(v.el.querySelector("zx-dashboard-recent")).not.toBeNull();
    });

    it("quien escribe ve «Confirmar» una sola vez por pago y sin alerta duplicada", async () => {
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
        const confirmations = [...v.el.querySelectorAll("a")].filter((a) =>
            a.textContent.trim().startsWith("Confirmar"),
        );
        expect(confirmations).toHaveLength(1);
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

    it("con la zona del usuario: al cambiarla y volver al Inicio se pide /tablero otra vez y la línea superior usa el día de la nueva zona", async () => {
        const v = await open("/", "MEMBER", { now: "2026-12-18T06:30:00Z", userZone: true });
        await v.respond(v.one(), fullSummary());
        expect(query(v.el, "[data-testid='hero-kicker']").textContent).toContain("Viernes 18 de diciembre");
        await v.harness.navigateByUrl("/otra");
        await settle(v.fixture);
        setFormat({ locale: "es-MX", currency: "MXN", timeZone: "America/Mazatlan" });
        await v.harness.navigateByUrl("/");
        await settle(v.fixture);
        const pending = v.requests();
        expect(pending).toHaveLength(1);
        await v.respond(pending[0], fullSummary());
        expect(query(v.el, "[data-testid='hero-kicker']").textContent).toContain("Jueves 17 de diciembre");
    });
});

describe("DashboardPageComponent: layout", () => {
    const names = (container: Element) =>
        [...container.children].map((child) => child.tagName.toLowerCase().replace("zx-dashboard-", ""));
    const columns = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>("[role='region'] > div.contents")];

    it("desde 768 px: apertura a todo el ancho y dos columnas 7/5 (agenda, recientes y Te deben; Debes y cuentas)", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        const [main, side] = columns(v.el);
        expect(columns(v.el)).toHaveLength(2);
        expect(main.className).toContain("md:col-span-7");
        expect(side.className).toContain("md:col-span-5");
        expect(names(main)).toEqual(["agenda", "recent", "people"]);
        expect(names(side)).toEqual(["month-total", "accounts"]);
        expect(query(v.el, "[role='region'] > zx-dashboard-balance").className).toContain("md:col-span-12");
        const region = query(v.el, "[role='region']");
        expect(region.className).toContain("md:grid-cols-12");
        expect(region.className).toContain("md:items-start");
        expect(region.className).not.toContain("lg:grid-cols-12");
    });

    it("por debajo de 768 px el orden visual es apertura, Debes, Agenda, Recientes, Cuentas y Te deben", async () => {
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
        expect(ordered).toEqual(["balance", "month-total", "agenda", "recent", "accounts", "people"]);
    });

    it("el orden del DOM sigue al de escritorio: apertura, agenda, recientes, Te deben, Debes, cuentas", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        const dom = [
            ...v.el.querySelectorAll(
                "zx-dashboard-balance, zx-dashboard-agenda, zx-dashboard-recent, zx-dashboard-month-total, zx-dashboard-accounts, zx-dashboard-people",
            ),
        ]
            .map((el) => el.tagName.toLowerCase().replace("zx-dashboard-", ""))
            .filter((name, index, all) => all.indexOf(name) === index);
        expect(dom).toEqual(["balance", "agenda", "recent", "people", "month-total", "accounts"]);
    });
});

describe("DashboardPageComponent: resultado del modal", () => {
    it.each([
        "account-saved",
        "account-removed",
        "card-paid",
        "movement-saved",
        "movement-removed",
        "recurring-saved",
        "recurring-removed",
        "recurring-confirmed",
        "group-saved",
        "expense-saved",
    ] as const)("%s recarga el resumen", async (type) => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        TestBed.inject(ModalOutcome).emit({ type, id: "x" });
        expect(v.requests()).toHaveLength(1);
    });

    it("un evento ajeno no recarga", async () => {
        const v = await open();
        await v.respond(v.one(), fullSummary());
        TestBed.inject(ModalOutcome).emit({ type: "purchase-created", id: "x" });
        expect(v.requests()).toHaveLength(0);
    });
});

describe("DashboardPageComponent y el correo sin confirmar", () => {
    afterEach(() => {
        document.body.replaceChildren();
        sessionStorage.clear();
    });

    it("muestra el aviso «Confirma tu correo» sobre el tablero solo con emailVerified en false", async () => {
        const verified = await open();
        expect(verified.el.querySelector("[data-testid=verify-banner]")).toBeNull();
        TestBed.resetTestingModule();
        const pending = await open("/", "MEMBER", { now: "2026-12-12T18:00:00Z", userZone: false }, false);
        expect(pending.el.querySelector("[data-testid=verify-banner]")?.textContent).toContain("Confirma tu correo");
    });
});
