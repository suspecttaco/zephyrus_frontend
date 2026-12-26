import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ModalOutcome, NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import { cutoff, cutoffOverdue, cutoffSettled, cutoffWithStatement, NOMINA_ID, VISA_ID } from "./cutoff-fixtures";
import type { CardCutoff } from "./cutoff-model";
import { CutoffsPageComponent } from "./cutoffs-page.component";

const API = "/api/v1";

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

async function open(role: GlobalRole = "MEMBER") {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "cortes", component: CutoffsPageComponent },
                { path: "cortes/:id", children: [] },
                { path: "cuentas/nueva", children: [] },
                { path: "cuentas/:id/editar", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role: signal(role) } },
            { provide: NOW, useValue: () => new Date("2026-12-14T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    await harness.navigateByUrl("/cortes");
    const el = harness.fixture.nativeElement as HTMLElement;
    const view = {
        harness,
        http,
        el,
        text: () => el.textContent.replace(/\s+/g, " "),
        cutoffsReq: () => http.expectOne(`${API}/cuentas/cortes`),
        accountsReq: () => http.expectOne(`${API}/accounts`),
        async load(cutoffs: CardCutoff[], accounts: Account[] = [creditAccount({ id: VISA_ID, name: "Visa" })]) {
            view.cutoffsReq().flush(cutoffs);
            view.accountsReq().flush(accounts);
            await settle(harness.fixture);
        },
        rows: () => [...el.querySelectorAll<HTMLElement>("ol > li")],
        link: (root: ParentNode, name: string) =>
            [...root.querySelectorAll("a")].find((a) => spacedText(a).startsWith(name)),
    };
    await settle(harness.fixture);
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("CutoffsPageComponent: línea de tiempo", () => {
    it("pinta una fila con el sondeo: insignia, fechas, deuda, mensualidades y uso", async () => {
        const view = await open();
        await view.load([cutoff()]);
        expect(query(view.el, "h1").textContent.trim()).toBe("Cortes y pagos de tarjeta");
        expect(view.text()).toContain("Pagos · Fechas de corte");
        expect(view.text()).toContain("Próximos cortes, fecha límite de pago y pagos de tus tarjetas.");
        expect(query(view.el, "h2").textContent.trim()).toBe("Próximos cortes por tarjeta");
        const [row] = view.rows();
        const text = row.textContent.replace(/\s+/g, " ");
        expect(text).toContain("Visa");
        expect(text).toContain("Mañana");
        expect(text).toContain("Corte 15 dic · pago 4 ene");
        expect(text).toContain("En 21 días");
        expect(text).toContain("$880.00");
        expect(text).toContain("Deuda cargada");
        expect(text).toContain("Mensualidades próximo corte: $500.00");
        expect(query(row, "[role='progressbar']").getAttribute("aria-label")).toBe("Uso del límite (22 %)");
        expect(row.classList.contains("zx-item-in")).toBe(true);
        expect(query(view.el, "ol").tagName).toBe("OL");
    });

    it("la urgencia es de aviso con icono a 3 días y neutra a 4", async () => {
        const view = await open();
        await view.load([
            cutoff({ accountId: "a", name: "Tres", daysUntilCutOff: 3 }),
            cutoff({ accountId: "b", name: "Cuatro", daysUntilCutOff: 4 }),
        ]);
        const [three, four] = view.rows().map((row) => query(row, "[data-testid='cutoff-badge']"));
        expect(three.textContent).toContain("Faltan 3 días");
        expect(three.className).toContain("bg-warning-container");
        expect(three.querySelector(".material-symbols-outlined")?.textContent).toBe("notifications_active");
        expect(four.className).toContain("bg-surface-container ");
        expect(four.querySelector(".material-symbols-outlined")?.textContent).toBe("calendar_today");
    });

    it("con pago pendiente muestra primero el estado cerrado y luego el ciclo abierto, cada pago con su corte", async () => {
        const view = await open();
        await view.load([
            cutoff({ currentPaymentDueDate: "2026-12-30", daysUntilPaymentDue: 16, nextPaymentDueDate: "2027-01-04" }),
        ]);
        const text = view.rows()[0].textContent.replace(/\s+/g, " ");
        expect(text).toContain("Estado cerrado el 10 dic · pago 30 dic");
        expect(text).toContain("En 16 días");
        expect(text).toContain("Corte 15 dic · pago 4 ene");
        expect(text.indexOf("Estado cerrado")).toBeLessThan(text.indexOf("Corte 15 dic"));
        expect(text).not.toContain("Pago límite: 30 dic");
    });

    it("sin paymentDueDays la línea dice «sin fecha límite de pago» y no ofrece configurarla", async () => {
        const view = await open();
        await view.load([cutoff({ paymentDueDays: null, nextPaymentDueDate: null, currentPaymentDueDate: null })]);
        const row = view.rows()[0];
        expect(row.textContent.replace(/\s+/g, " ")).toContain("Corte 15 dic · sin fecha límite de pago");
        expect(view.link(row, "Configurar fecha límite")).toBeUndefined();
    });

    it("con saldo a favor la tarjeta muestra $0.00 con la leyenda «Deuda cargada»", async () => {
        const view = await open();
        await view.load([cutoff({ balanceInCents: -12_000 })]);
        const text = view.rows()[0].textContent.replace(/\s+/g, " ");
        expect(text).toContain("$0.00");
        expect(text).toContain("Deuda cargada");
        expect(text).not.toContain("Saldo a favor");
    });

    it("descarta la fila de débito con corte y conserva el orden de la API", async () => {
        const view = await open();
        await view.load(
            [
                cutoff({ accountId: "z", name: "Zeta" }),
                cutoff({ accountId: NOMINA_ID, name: "Nomina", type: "DEBIT" }),
                cutoff({ accountId: "a", name: "Alfa" }),
            ],
            [creditAccount({ id: "z", name: "Zeta" }), creditAccount({ id: "a", name: "Alfa" })],
        );
        expect(view.rows().map((row) => query(row, "h3").textContent.trim())).toEqual(["Zeta", "Alfa"]);
    });

    it("«Ver ciclo» lleva a la tarjeta y «Pagar» abre el modal de pago sobre la lista", async () => {
        const view = await open();
        await view.load([cutoff()]);
        const row = view.rows()[0];
        expect(view.link(row, "Ver ciclo")?.getAttribute("href")).toBe(`/cuentas/${VISA_ID}`);
        const pay = view.link(row, "Pagar");
        expect(pay?.getAttribute("href")).toBe(`/cortes(modal:tarjeta/${VISA_ID}/pagar)`);
        expect(pay?.getAttribute("aria-disabled")).toBeNull();
    });

    it("sin deuda cargada «Pagar» queda deshabilitado, con leyenda y sin enlace", async () => {
        const view = await open();
        await view.load([cutoff({ balanceInCents: 0 })]);
        const row = view.rows()[0];
        const pay = view.link(row, "Pagar");
        expect(pay?.getAttribute("aria-disabled")).toBe("true");
        expect(pay?.getAttribute("href")).toBeNull();
        expect(row.textContent).toContain("Sin deuda cargada");
        expect(pay?.getAttribute("aria-describedby")).toBe(`cutoff-legend-${VISA_ID}`);
    });

    it("un lector ve «Ver ciclo» pero no «Pagar»", async () => {
        const view = await open("READER");
        await view.load([cutoff()], [creditAccount({ id: "c2", name: "Oro", cutOffDay: null })]);
        expect(view.link(view.rows()[0], "Ver ciclo")).toBeDefined();
        expect(view.link(view.el, "Pagar")).toBeUndefined();
    });
});

describe("CutoffsPageComponent: tarjetas sin día de corte", () => {
    const oro = creditAccount({ id: "c2", name: "Oro", cutOffDay: null, balanceInCents: 31_000 });

    it("la tarjeta sin corte no se lista y no hay sección aparte", async () => {
        const view = await open();
        await view.load([cutoff()], [creditAccount({ id: VISA_ID, name: "Visa" }), oro]);
        expect(view.rows()).toHaveLength(1);
        expect(view.text()).not.toContain("Oro");
        expect(view.text()).not.toContain("Tarjetas sin día de corte");
        expect(view.link(view.el, "Configurar corte")).toBeUndefined();
    });

    it("con tarjetas pero ninguna con corte la lista lo dice y no hay filas", async () => {
        const view = await open();
        await view.load([], [oro]);
        expect(view.text()).toContain("Ninguna de tus tarjetas tiene día de corte");
        expect(view.el.querySelector("ol")).toBeNull();
        expect(view.text()).not.toContain("Primero crea una tarjeta de crédito");
    });
});

describe("CutoffsPageComponent: barra de pagos", () => {
    it("la tarjeta de apertura lleva la barra «Subsecciones de pagos» con Cortes y pagos activa y el panel enlazado", async () => {
        const view = await open();
        await view.load([cutoff()]);
        const bar = query(view.el, "[data-testid='payments-tabs-bar']");
        expect(bar.getAttribute("aria-label")).toBe("Subsecciones de pagos");
        const active = query(bar, "[aria-selected='true']");
        expect(active.textContent.trim()).toBe("Cortes y pagos");
        expect(query(view.el, "#payments-panel").getAttribute("role")).toBe("tabpanel");
        expect(query(view.el, "#payments-panel").getAttribute("aria-labelledby")).toBe(active.id);
        expect(query(bar, "a[href='/pagos-recurrentes']").textContent.trim()).toBe("Pagos recurrentes");
    });

    it("la apertura y las tarjetas usan p-lg sm:p-xl y el contenedor calca max-w-6xl", async () => {
        const view = await open();
        await view.load([cutoff()]);
        const opening = query(view.el, "section");
        for (const name of ["p-gutter-lg", "sm:p-gutter-xl", "rounded-lg", "gap-gutter-lg"]) {
            expect(opening.classList.contains(name), name).toBe(true);
        }
        expect(query(view.el, "div.mx-auto").className).toContain("max-w-[69rem]");
    });
});

describe("CutoffsPageComponent: estados", () => {
    it("mientras carga muestra un esqueleto con aria-busy", async () => {
        const view = await open();
        expect(query(view.el, "zx-cutoffs-skeleton").getAttribute("aria-busy")).toBe("true");
        expect(query(view.el, "h1").textContent.trim()).toBe("Cortes y pagos de tarjeta");
        await view.load([cutoff()]);
        expect(view.el.querySelector("zx-cutoffs-skeleton")).toBeNull();
        expect(view.el.querySelector(".zx-content-in")).not.toBeNull();
    });

    it("sin ninguna tarjeta de crédito muestra el vacío con enlace a crear la cuenta", async () => {
        const view = await open();
        await view.load([], [account({ id: NOMINA_ID })]);
        expect(view.text()).toContain("Primero crea una tarjeta de crédito");
        expect(view.link(view.el, "Crear tarjeta de crédito")?.getAttribute("href")).toBe("/cuentas/nueva");
    });

    it("el vacío de un lector no ofrece acción", async () => {
        const view = await open("READER");
        await view.load([], []);
        expect(view.text()).toContain("Cuando haya tarjetas de crédito, aparecerán aquí.");
        expect(view.link(view.el, "Crear tarjeta de crédito")).toBeUndefined();
    });

    it("si falla la lista de cortes muestra el error y «Reintentar» envía una sola petición por pulsación", async () => {
        const view = await open();
        view.cutoffsReq().flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
        view.accountsReq().flush([]);
        await settle(view.harness.fixture);
        const retry = [...view.el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Reintentar");
        expect(retry).toBeDefined();
        retry?.click();
        await settle(view.harness.fixture);
        await view.load([cutoff()]);
        expect(view.rows()).toHaveLength(1);
        view.http.verify();
    });

    it("si falla solo la lista de cuentas la lista de cortes se muestra igual y sin aviso", async () => {
        const view = await open();
        view.cutoffsReq().flush([cutoff()]);
        view.accountsReq().flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
        await settle(view.harness.fixture);
        expect(view.rows()).toHaveLength(1);
        expect(view.el.querySelector("zx-alert")).toBeNull();
        view.http.verify();
    });

    it("una nueva visita vuelve a pedir los cortes (sin caché entre pantallas)", async () => {
        const view = await open();
        await view.load([cutoff()]);
        TestBed.resetTestingModule();
        const second = await open();
        second.cutoffsReq().flush([cutoff({ balanceInCents: 1_000 })]);
        second.accountsReq().flush([]);
        await settle(second.harness.fixture);
        expect(second.text()).toContain("$10.00");
    });
});

describe("CutoffsPageComponent: estado cerrado de la tarjeta (por pagar)", () => {
    it("con por pagar > 0 el par cerrado va primero con el corte y la fecha límite del estado", async () => {
        const view = await open();
        await view.load([cutoffWithStatement()]);
        const text = view.rows()[0].textContent.replace(/\s+/g, " ");
        expect(text).toContain("Estado cerrado el 10 dic · pago 18 dic");
        expect(text).toContain("En 6 días");
        expect(text.indexOf("Estado cerrado")).toBeLessThan(text.indexOf("Corte 15 dic"));
        expect(view.link(view.rows()[0], "Pagar")?.getAttribute("aria-disabled")).toBeNull();
    });

    it("con por pagar en cero no hay par cerrado ni fecha del estado, aunque haya deuda cargada y «Pagar» siga disponible", async () => {
        const view = await open();
        await view.load([cutoffSettled()]);
        const row = view.rows()[0];
        const text = row.textContent.replace(/\s+/g, " ");
        expect(text).not.toContain("Estado cerrado");
        expect(text).toContain("Corte 15 dic · pago 4 ene");
        expect(text).toContain("$1,824.83");
        expect(text).toContain("Deuda cargada");
        expect(view.link(row, "Pagar")?.getAttribute("aria-disabled")).toBeNull();
    });

    it("con el estado vencido el par cerrado dice cuántos días pasaron", async () => {
        const view = await open();
        await view.load([cutoffOverdue()]);
        const text = view.rows()[0].textContent.replace(/\s+/g, " ");
        expect(text).toContain("Estado cerrado el 10 dic · pago 8 dic");
        expect(text).toContain("hace 4 días");
    });
});

describe("CutoffsPageComponent: tras pagar en el modal", () => {
    it("«card-paid» vuelve a pedir cortes y cuentas sin pasar por el esqueleto y muestra la deuda nueva", async () => {
        const view = await open();
        await view.load([cutoff()]);
        expect(view.text()).toContain("$880.00");
        TestBed.inject(ModalOutcome).emit({ type: "card-paid", id: VISA_ID });
        await settle(view.harness.fixture);
        expect(view.el.querySelector("zx-cutoffs-skeleton")).toBeNull();
        await view.load([cutoff({ balanceInCents: 30_000 })]);
        expect(view.text()).toContain("$300.00");
        expect(view.text()).not.toContain("$880.00");
        view.http.verify();
    });

    it.each([
        "movement-saved",
        "movement-removed",
        "purchase-created",
        "recurring-confirmed",
        "personal-debt-saved",
    ] as const)("«%s» también vuelve a pedir cortes y cuentas: un cargo cambia la deuda cargada", async (type) => {
        const view = await open();
        await view.load([cutoff()]);
        TestBed.inject(ModalOutcome).emit({ type, id: "m1" });
        await settle(view.harness.fixture);
        expect(view.el.querySelector("zx-cutoffs-skeleton")).toBeNull();
        await view.load([cutoff({ balanceInCents: 30_000 })]);
        expect(view.text()).toContain("$300.00");
        view.http.verify();
    });

    it("si la recarga falla conserva la lista que ya tenía", async () => {
        const view = await open();
        await view.load([cutoff()]);
        TestBed.inject(ModalOutcome).emit({ type: "card-paid", id: VISA_ID });
        view.cutoffsReq().flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
        view.accountsReq().flush([]);
        await settle(view.harness.fixture);
        expect(view.rows()).toHaveLength(1);
        expect(view.text()).toContain("$880.00");
    });
});
