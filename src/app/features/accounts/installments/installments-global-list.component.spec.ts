import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { RealtimeClient } from "@app/core/realtime";
import { fakeRealtime } from "@app/core/realtime/realtime-testing";
import { ConfirmDialogService, ModalOutcome, NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import { listItem, listPage, summaryDto } from "./installment-fixtures";
import { InstallmentsGlobalListComponent } from "./installments-global-list.component";
import { toSummaryView } from "./installments-summary";

@Component({
    imports: [InstallmentsGlobalListComponent],
    template: `<zx-installments-global-list [summary]="summary()" (changed)="changes = changes + 1" />`,
})
class HostComponent {
    readonly summary = signal(toSummaryView(summaryDto()));
    changes = 0;
}

const ORO = creditAccount({ id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c01", name: "Visa Oro" });
const API = "/api/v1";
const LIST = `${API}/compras-plazos`;

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

async function open(url = "/movimientos?vista=plazos", options: { role?: GlobalRole; accounts?: Account[] } = {}) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "movimientos", component: HostComponent }]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: { status: signal("authenticated"), role: signal(options.role ?? "MEMBER") },
            },
            { provide: ConfirmDialogService, useValue: { confirm: vi.fn().mockResolvedValue(true) } },
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
            { provide: RealtimeClient, useValue: fakeRealtime().client },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    await harness.navigateByUrl(url);
    await settle(harness.fixture);
    http.expectOne(`${API}/accounts`).flush(options.accounts ?? [ORO]);
    await settle(harness.fixture);
    const el = harness.fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const view = {
        harness,
        http,
        el,
        router,
        text: () => spacedText(el),
        list: (): TestRequest => http.expectOne((req) => req.url === LIST),
        async flush(request: TestRequest, body: unknown) {
            request.flush(body as object);
            await settle(harness.fixture);
        },
        query: () => router.parseUrl(router.url).queryParams,
        cards: () => [...el.querySelectorAll("zx-installment-card")],
        chip: (status: string) => query(el, `[data-testid='plan-filter-${status}']`),
    };
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("InstallmentsGlobalList: carga", () => {
    it("pide todas las tarjetas sin `cuenta`: activas por próximo cargo, 20 por página", async () => {
        const view = await open();
        const request = view.list();
        const params = request.request.params;
        expect(params.has("cuenta")).toBe(false);
        expect(params.get("activa")).toBe("true");
        expect(params.get("sortBy")).toBe("nextChargeDate");
        expect(params.get("order")).toBe("asc");
        expect(params.get("page")).toBe("1");
        expect(params.get("limit")).toBe("20");
    });

    it("mientras carga muestra un esqueleto con role status y dos compras, sin barra de paginación", async () => {
        const view = await open();
        expect(view.el.querySelector("[role='status'][aria-busy='true']")).not.toBeNull();
        expect(view.el.querySelectorAll("[role='status'] .zx-skeleton-block").length).toBeGreaterThan(8);
        expect(view.el.querySelector("[data-testid='plans-pager']")).toBeNull();
        await view.flush(view.list(), listPage([listItem()]));
        expect(view.el.querySelector("[role='status'][aria-busy='true']")).toBeNull();
    });

    it("título, «n compras en m tarjetas» del resumen y una tarjeta por compra con el nombre de su tarjeta", async () => {
        const view = await open();
        await view.flush(
            view.list(),
            listPage([listItem({ id: "p1", accountName: "Mastercard Azul" }), listItem({ id: "p2" })]),
        );
        expect(query(view.el, "h2").textContent.trim()).toBe("Todas las compras a plazos (Meses sin intereses)");
        expect(view.text()).toContain("2 compras en 2 tarjetas");
        expect(view.cards()).toHaveLength(2);
        expect([...view.el.querySelectorAll("[data-testid='card-pill']")].map((pill) => spacedText(pill))).toEqual([
            "Mastercard Azul",
            "Visa Oro",
        ]);
    });

    it("«Activas / Terminadas / Todas» con aria-pressed y la activa en primary", async () => {
        const view = await open();
        await view.flush(view.list(), listPage([listItem()]));
        const group = query(view.el, "[role='group']");
        expect(group.getAttribute("aria-label")).toBe("Filtrar compras a plazos");
        expect([...group.querySelectorAll("button")].map((button) => button.textContent.trim())).toEqual([
            "Activas",
            "Terminadas",
            "Todas",
        ]);
        expect(view.chip("activas").getAttribute("aria-pressed")).toBe("true");
        expect(view.chip("activas").classList.contains("bg-primary")).toBe(true);
        expect(view.chip("terminadas").getAttribute("aria-pressed")).toBe("false");
        expect(view.chip("terminadas").classList.contains("min-h-11")).toBe(true);
    });
});

describe("InstallmentsGlobalList: filtros y paginación", () => {
    it("«Terminadas» pone estado en la URL, pide activa=false con el orden del contrato y el contador usa su recuento", async () => {
        const view = await open();
        await view.flush(view.list(), listPage([listItem()]));
        view.chip("terminadas").click();
        await settle(view.harness.fixture);
        expect(view.query()).toEqual({ vista: "plazos", estado: "terminadas" });
        const request = view.list();
        expect(request.request.params.get("activa")).toBe("false");
        expect(request.request.params.has("sortBy")).toBe(false);
        await view.flush(request, listPage([listItem({ active: false, status: "SETTLED" })]));
        expect(view.text()).toContain("1 compra en 1 tarjeta");
    });

    it("«Todas» no manda `activa`", async () => {
        const view = await open("/movimientos?vista=plazos&estado=todas");
        const request = view.list();
        expect(request.request.params.has("activa")).toBe(false);
        expect(request.request.params.get("sortBy")).toBe("nextChargeDate");
    });

    it("con más de una página muestra el paginador y «Siguiente» escribe pagina-plazos sin tocar los filtros de movimientos", async () => {
        const view = await open("/movimientos?vista=plazos&tipo=EGRESO&pagina=4");
        await view.flush(view.list(), listPage([listItem()], { total: 45, totalPages: 3 }));
        expect(query(view.el, "[data-testid='plans-pager']").textContent).toContain("Página 1 de 3");
        query(view.el, "[data-testid='pager-next']").click();
        await settle(view.harness.fixture);
        expect(view.query()).toEqual({ vista: "plazos", tipo: "EGRESO", pagina: "4", "pagina-plazos": "2" });
        expect(view.list().request.params.get("page")).toBe("2");
    });

    it("una página fuera de rango se acota a la última con replaceUrl", async () => {
        const view = await open("/movimientos?vista=plazos&pagina-plazos=9");
        await view.flush(view.list(), listPage([], { page: 9, total: 25, totalPages: 2 }));
        expect(view.query()["pagina-plazos"]).toBe("2");
    });

    it("con una sola página no hay paginador", async () => {
        const view = await open();
        await view.flush(view.list(), listPage([listItem()]));
        expect(view.el.querySelector("zx-movements-pager")).toBeNull();
    });
});

describe("InstallmentsGlobalList: estados", () => {
    it("sin compras activas: vacío con «Nueva compra a plazos» que abre el modal", async () => {
        const view = await open();
        await view.flush(view.list(), listPage([]));
        const empty = query(view.el, "zx-empty-state");
        expect(empty.querySelector("h2")?.textContent.trim()).toBe("No tienes compras a plazos activas");
        expect(empty.querySelector("a")?.getAttribute("href")).toContain("modal:compras");
    });

    it("el vacío de Terminadas y Todas dice su propio texto y no ofrece crear", async () => {
        const finished = await open("/movimientos?vista=plazos&estado=terminadas");
        await finished.flush(finished.list(), listPage([]));
        expect(query(finished.el, "zx-empty-state h2").textContent.trim()).toBe("Aún no hay compras terminadas");
        expect(finished.el.querySelector("zx-empty-state a")).toBeNull();
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const all = await open("/movimientos?vista=plazos&estado=todas");
        await all.flush(all.list(), listPage([]));
        expect(query(all.el, "zx-empty-state h2").textContent.trim()).toBe("Aún no tienes compras a plazos");
    });

    it("sin tarjetas de crédito invita a crear una", async () => {
        const view = await open("/movimientos?vista=plazos", { accounts: [account()] });
        await view.flush(view.list(), listPage([]));
        expect(query(view.el, "zx-empty-state h2").textContent.trim()).toBe("Primero crea una tarjeta de crédito");
        expect(query(view.el, "zx-empty-state a").getAttribute("href")).toBe("/cuentas/nueva");
    });

    it("un lector sin compras ve el texto de lector y ninguna acción; las tarjetas no traen botones", async () => {
        const view = await open("/movimientos?vista=plazos", { role: "READER" });
        await view.flush(view.list(), listPage([]));
        expect(view.el.querySelector("zx-empty-state a")).toBeNull();
        expect(view.text()).toContain("Cuando haya compras a plazos, aparecerán aquí.");
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const reader = await open("/movimientos?vista=plazos", { role: "READER" });
        await reader.flush(reader.list(), listPage([listItem()]));
        expect(reader.el.querySelectorAll("zx-installment-actions button")).toHaveLength(0);
        expect(reader.el.querySelector("[data-testid='view-detail']")).not.toBeNull();
    });

    it("un error muestra «Reintentar» y repite la misma consulta", async () => {
        const view = await open();
        view.list().flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        await settle(view.harness.fixture);
        expect(view.el.querySelector("zx-error-state")).not.toBeNull();
        const retry = [...view.el.querySelectorAll("button")].find((button) =>
            button.textContent.includes("Reintentar"),
        );
        retry?.click();
        await settle(view.harness.fixture);
        expect(view.list().request.params.get("activa")).toBe("true");
    });
});

describe("InstallmentsGlobalList: acciones y refresco", () => {
    it("«Ver detalle» enlaza a /tarjetas/:id y la tarjeta trae adelantar y cancelar en píldora, sin pago ni leyenda", async () => {
        const view = await open();
        await view.flush(view.list(), listPage([listItem({ id: "p1" })]));
        expect(query(view.el, "[data-testid='view-detail']").getAttribute("href")).toBe("/tarjetas/p1");
        for (const id of ["advance", "cancel-plan"]) {
            expect(query(view.el, `[data-testid='${id}']`)).not.toBeNull();
        }
        expect(view.el.querySelector("[data-testid='pay']")).toBeNull();
        expect(view.el.querySelector("[data-testid='cycle-legend']")).toBeNull();
    });

    it("pagar una mensualidad (card-paid) recarga la lista en silencio y conserva las filas mientras llega", async () => {
        const view = await open();
        await view.flush(view.list(), listPage([listItem({ id: "p1" })]));
        TestBed.inject(ModalOutcome).emit({ type: "card-paid", id: "x" });
        await settle(view.harness.fixture);
        expect(view.cards()).toHaveLength(1);
        await view.flush(view.list(), listPage([listItem({ id: "p1" }), listItem({ id: "p2" })]));
        expect(view.cards()).toHaveLength(2);
    });

    it("una compra nueva (purchase-created) también recarga", async () => {
        const view = await open();
        await view.flush(view.list(), listPage([]));
        TestBed.inject(ModalOutcome).emit({ type: "purchase-created", id: "x" });
        await settle(view.harness.fixture);
        await view.flush(view.list(), listPage([listItem({ id: "p9" })]));
        expect(view.cards()).toHaveLength(1);
    });
});
