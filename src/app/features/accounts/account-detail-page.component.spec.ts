import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService, NOW, SeenValues, TIME_ZONE, ToastService } from "@app/shared";
import { of } from "rxjs";
import { query, spacedText } from "@app/testing/dom";
import { creditSummary, ID, summary } from "./account-fixtures";
import type { AccountSummary } from "./account-model";
import { AccountDetailPageComponent } from "./account-detail-page.component";
import { movement, movementPage } from "./movements/movement-fixtures";

const URL = `/api/v1/cuentas/${ID}/resumen`;
const MOVEMENTS_URL = `/api/v1/accounts/${ID}/movements`;

function setup(role: GlobalRole = "MEMBER", answer = true, seen: Record<string, unknown> = {}) {
    const confirm = vi.fn().mockResolvedValue(answer);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            {
                provide: ActivatedRoute,
                useValue: { snapshot: { paramMap: new Map([["id", ID]]) }, queryParamMap: of(convertToParamMap({})) },
            },
            { provide: AuthService, useValue: { role: signal(role) } },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    for (const [key, value] of Object.entries(seen)) {
        TestBed.inject(SeenValues).remember(key, value);
    }
    const fixture = TestBed.createComponent(AccountDetailPageComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        confirm,
        router: TestBed.inject(Router),
        http: TestBed.inject(HttpTestingController),
        toasts: TestBed.inject(ToastService),
        text: () => el.textContent.replace(/\s+/g, " "),
    };
}

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

async function open(
    data: AccountSummary,
    role: GlobalRole = "MEMBER",
    answer = true,
    seen: Record<string, unknown> = {},
) {
    const env = setup(role, answer, seen);
    env.http.expectOne(URL).flush(data);
    await settle(env.fixture);
    env.http.expectOne((r) => r.url === MOVEMENTS_URL).flush(movementPage([movement({ description: "Súper" })]));
    await settle(env.fixture);
    return env;
}

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("AccountDetailPageComponent: cabecera y métricas", () => {
    it("pide el resumen y muestra enlace de regreso, nombre como h1 y etiqueta del tipo", async () => {
        const { el, text } = await open(summary({ name: "Nómina BBVA" }));
        expect(query(el, "h1").textContent.trim()).toBe("Nómina BBVA");
        const back = [...el.querySelectorAll("a")].find((a) => a.textContent.includes("Volver a cuentas"));
        expect(back?.getAttribute("href")).toBe("/cuentas");
        expect(text()).toContain("Débito");
    });

    it.each([
        ["DEBIT", "Débito"],
        ["CASH", "Efectivo"],
    ] as const)("%s muestra solo la tarjeta «Saldo» con el importe en pesos", async (type, label) => {
        const { el, text } = await open(summary({ type, balanceInCents: 1_845_000 }));
        expect(text()).toContain(label);
        expect(text()).toContain("Saldo");
        expect(text()).toContain("$18,450.00");
        expect(el.querySelectorAll("section[aria-labelledby='account-metrics'] article")).toHaveLength(1);
        expect(text()).not.toContain("Próximas parcialidades");
        expect(text()).not.toContain("Crédito disponible");
    });

    it("crédito: deuda cargada, disponible con límite total y deuda total con compras a meses por cargar", async () => {
        const { text } = await open(creditSummary());
        expect(text()).toContain("Deuda cargada");
        expect(text()).toContain("$12,300.00");
        expect(text()).toContain("Crédito disponible");
        expect(text()).toContain("$27,700.00");
        expect(text()).toContain("Límite total de $40,000.00");
        expect(text()).toContain("Deuda total");
        expect(text()).toContain("$13,800.00");
        expect(text()).toContain("Incluye $1,500.00 de compras a meses por cargar");
        expect(text()).not.toContain("Saldo a favor");
    });

    it("crédito con saldo a favor muestra «Saldo a favor» y deuda cargada en cero", async () => {
        const { el, text } = await open(
            creditSummary({ balanceInCents: -25_000, balanceInFavorInCents: 25_000, totalDebtInCents: 150_000 }),
        );
        expect(text()).toContain("Saldo a favor");
        expect(text()).toContain("$250.00");
        expect(text()).toContain("$0.00");
        expect(el.querySelectorAll("section[aria-labelledby='account-metrics'] article")).toHaveLength(4);
    });
});

describe("AccountDetailPageComponent: corte y pago", () => {
    const badge = (el: HTMLElement) => el.querySelector("#account-cutoff + p zx-badge, section zx-badge");

    it.each([
        [0, "Hoy", true],
        [1, "En 1 día", true],
        [3, "En 3 días", true],
        [4, "En 4 días", false],
    ])("daysUntilCutOff %i muestra «%s» (aviso: %s)", async (days, label, warning) => {
        const { el, text } = await open(creditSummary({ nextCutOffDate: "2027-01-18", daysUntilCutOff: days }));
        expect(text()).toContain("Próximo corte: 18 ene 2027");
        const pill = [...el.querySelectorAll("zx-badge")].find((b) => b.textContent.includes(label));
        expect(pill).toBeTruthy();
        expect(pill?.classList.contains("bg-warning-container")).toBe(warning);
        expect(pill?.classList.contains("bg-surface-container")).toBe(!warning);
        expect(pill?.querySelector("[aria-hidden='true']")?.textContent).toBeTruthy();
    });

    it("daysUntilCutOff null: sin insignia pero con la fecha", async () => {
        const { el, text } = await open(creditSummary({ nextCutOffDate: "2027-01-18", daysUntilCutOff: null }));
        expect(text()).toContain("Próximo corte: 18 ene 2027");
        expect(badge(el)?.textContent ?? "").not.toContain("día");
    });

    it("sin fecha de corte no aparecen las líneas de corte ni de pago", async () => {
        const { text } = await open(creditSummary({ nextCutOffDate: null, daysUntilCutOff: null }));
        expect(text()).not.toContain("Próximo corte");
        expect(text()).not.toContain("Fecha límite de pago");
    });

    it("las fechas civiles no cambian de día en America/Mexico_City: 2027-01-01 se ve «1 ene 2027»", async () => {
        const { text } = await open(
            creditSummary({ nextCutOffDate: "2027-01-01", daysUntilCutOff: 26, nextPaymentDueDate: "2027-01-21" }),
        );
        expect(text()).toContain("Próximo corte: 1 ene 2027");
        expect(text()).toContain("Fecha límite de pago: 21 ene 2027");
    });

    it("un corte con la misma fecha que hoy se ve «Hoy» sin desfase de zona", async () => {
        const { text } = await open(creditSummary({ nextCutOffDate: "2026-12-06", daysUntilCutOff: 0 }));
        expect(text()).toContain("Próximo corte: Hoy");
    });

    it("pago pendiente del último corte con vencimiento hoy dice «hoy»", async () => {
        const { text } = await open(
            creditSummary({
                nextCutOffDate: "2027-01-18",
                daysUntilCutOff: 43,
                currentPaymentDueDate: "2026-12-06",
                daysUntilPaymentDue: 0,
            }),
        );
        expect(text()).toContain("Pago pendiente de tu último corte: vence Hoy (hoy)");
    });

    it("pago pendiente con días restantes", async () => {
        const { text } = await open(
            creditSummary({
                nextCutOffDate: "2027-01-18",
                daysUntilCutOff: 43,
                currentPaymentDueDate: "2026-12-10",
                daysUntilPaymentDue: 4,
            }),
        );
        expect(text()).toContain("Pago pendiente de tu último corte: vence 10 dic (en 4 días)");
    });

    it("sin pago pendiente no hay línea de pendiente", async () => {
        const { text } = await open(creditSummary({ nextCutOffDate: "2027-01-18", daysUntilCutOff: 43 }));
        expect(text()).not.toContain("Pago pendiente");
    });
});

describe("AccountDetailPageComponent: parcialidades", () => {
    it("crédito muestra la sección con la lista y el total", async () => {
        const { el, text } = await open(
            creditSummary({
                nextInstallmentsTotalInCents: 150_000,
                pendingInstallments: [
                    {
                        purchaseId: "p1",
                        description: "Laptop 12 MSI",
                        totalInstallments: 12,
                        paidInstallments: 3,
                        advancedInstallments: 0,
                        remainingInstallments: 9,
                        monthlyPaymentInCents: 150_000,
                        partialPaidInCents: 0,
                        nextChargeAmountInCents: 150_000,
                        remainingDebtInCents: 1_350_000,
                        startDate: "2026-09-01T00:00:00.000Z",
                        nextChargeDate: "2027-01-18",
                    },
                ],
            }),
        );
        expect(query(el, "#account-installments").textContent.trim()).toBe("Próximas parcialidades");
        expect(query(el, "[role='progressbar']").getAttribute("aria-valuenow")).toBe("25");
        expect(query(el, "[role='progressbar'] > div").classList.contains("zx-bar-fill")).toBe(true);
        expect(query(el, "#account-installments").closest("section")?.classList.contains("zx-item-in")).toBe(true);
        expect(text()).toContain("Próximas parcialidades: $1,500.00");
    });

    it("crédito sin parcialidades muestra el texto vacío", async () => {
        const { text } = await open(creditSummary());
        expect(text()).toContain("No tienes compras a meses pendientes en esta tarjeta.");
    });

    it("enlaza a las compras a plazos de la tarjeta y ofrece el alta solo a quien puede escribir", async () => {
        const writer = await open(creditSummary({ accountId: ID }));
        expect(query(writer.el, "[data-testid='view-installments']").getAttribute("href")).toBe(
            `/tarjetas?cuenta=${ID}`,
        );
        expect(query(writer.el, "[data-testid='new-installment']").getAttribute("href")).toBe(
            `/tarjetas/nueva?cuenta=${ID}`,
        );
        TestBed.resetTestingModule();
        const reader = await open(creditSummary({ accountId: ID }), "READER");
        expect(reader.el.querySelector("[data-testid='view-installments']")).not.toBeNull();
        expect(reader.el.querySelector("[data-testid='new-installment']")).toBeNull();
    });
});

describe("AccountDetailPageComponent: estados", () => {
    it("mientras carga muestra el esqueleto", () => {
        const { el, http } = setup();
        expect(el.querySelector("zx-skeleton")).not.toBeNull();
        expect(el.querySelector("h1")).toBeNull();
        http.expectOne(URL);
    });

    it("404 muestra «No encontramos lo que buscas.» con enlace a /cuentas y sin «Reintentar»", async () => {
        const env = setup();
        env.http.expectOne(URL).flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "x" });
        await settle(env.fixture);
        const state = query(env.el, "zx-error-state");
        expect(state.textContent).toContain("No encontramos lo que buscas.");
        expect([...state.querySelectorAll("button")]).toHaveLength(0);
        expect(
            [...state.querySelectorAll("a")]
                .find((a) => a.textContent.includes("Volver a cuentas"))
                ?.getAttribute("href"),
        ).toBe("/cuentas");
        expect(env.el.querySelector("h1")).toBeNull();
    });

    it("500 muestra error con «Reintentar» que repite la petición y recupera", async () => {
        const env = setup();
        env.http
            .expectOne(URL)
            .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "x" });
        await settle(env.fixture);
        const retry = [...env.el.querySelectorAll("zx-error-state button")].find(
            (b) => b.textContent.trim() === "Reintentar",
        ) as HTMLButtonElement;
        expect(retry).toBeTruthy();
        retry.click();
        env.fixture.detectChanges();
        env.http.expectOne(URL).flush(summary({ name: "Nómina BBVA" }));
        await settle(env.fixture);
        expect(query(env.el, "h1").textContent.trim()).toBe("Nómina BBVA");
        expect(env.el.querySelector("zx-error-state")).toBeNull();
    });

    it("error de red muestra zx-error-state con «Reintentar»", async () => {
        const env = setup();
        env.http.expectOne(URL).error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(query(env.el, "zx-error-state").textContent).toContain("No hay conexión");
    });
});

describe("AccountDetailPageComponent: acciones", () => {
    const actions = (el: HTMLElement) => ({
        edit: [...el.querySelectorAll("a")].find((a) => a.textContent.includes("Editar")),
        remove: [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Eliminar")),
    });

    const clickRemove = (el: HTMLElement) => {
        const button = actions(el).remove;
        if (!button) {
            throw new Error("Sin botón Eliminar");
        }
        button.click();
    };

    it("Editar enlaza a /cuentas/:id/editar y Eliminar está disponible", async () => {
        const { el } = await open(summary());
        expect(actions(el).edit?.getAttribute("href")).toBe(`/cuentas/${ID}/editar`);
        expect(actions(el).remove?.classList.contains("min-h-11")).toBe(true);
        expect(actions(el).remove?.classList.contains("border-outline-variant")).toBe(true);
    });

    it("un lector no ve Editar ni Eliminar", async () => {
        const { el } = await open(summary(), "READER");
        expect(actions(el).edit).toBeUndefined();
        expect(actions(el).remove).toBeUndefined();
    });

    it("eliminar: cancelar no llama a la API", async () => {
        const env = await open(summary(), "MEMBER", false);
        clickRemove(env.el);
        await settle(env.fixture);
        env.http.expectNone(`/api/v1/accounts/${ID}`);
        expect(env.confirm).toHaveBeenCalledOnce();
    });

    it("eliminar: 204 vuelve a /cuentas con «Cuenta eliminada.»", async () => {
        const env = await open(summary());
        const navigate = vi.spyOn(env.router, "navigate").mockResolvedValue(true);
        clickRemove(env.el);
        await settle(env.fixture);
        env.http.expectOne(`/api/v1/accounts/${ID}`).flush(null, { status: 204, statusText: "No Content" });
        await settle(env.fixture);
        expect(navigate).toHaveBeenCalledWith(["/cuentas"], { replaceUrl: true });
        expect(env.toasts.toasts().map((t) => t.message)).toEqual(["Cuenta eliminada."]);
    });

    it("eliminar: 409 muestra el aviso y se queda en el detalle", async () => {
        const env = await open(summary({ name: "Nómina BBVA" }));
        const navigate = vi.spyOn(env.router, "navigate").mockResolvedValue(true);
        clickRemove(env.el);
        await settle(env.fixture);
        env.http
            .expectOne(`/api/v1/accounts/${ID}`)
            .flush({ error: { code: "conflict", message: "x" } }, { status: 409, statusText: "x" });
        await settle(env.fixture);
        expect(env.toasts.toasts().map((t) => [t.variant, t.message])).toEqual([
            [
                "error",
                "No se puede eliminar «Nómina BBVA»: tiene movimientos, compras a meses, pagos recurrentes o saldo distinto de cero.",
            ],
        ]);
        expect(navigate).not.toHaveBeenCalled();
        expect(query(env.el, "h1").textContent.trim()).toBe("Nómina BBVA");
    });

    it("eliminar: 404 avisa «La cuenta ya no existe.» y vuelve a /cuentas", async () => {
        const env = await open(summary());
        const navigate = vi.spyOn(env.router, "navigate").mockResolvedValue(true);
        clickRemove(env.el);
        await settle(env.fixture);
        env.http
            .expectOne(`/api/v1/accounts/${ID}`)
            .flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "x" });
        await settle(env.fixture);
        expect(env.toasts.toasts().map((t) => t.message)).toEqual(["La cuenta ya no existe."]);
        expect(navigate).toHaveBeenCalledWith(["/cuentas"], { replaceUrl: true });
    });
});

describe("AccountDetailPageComponent: movimientos", () => {
    it("muestra la sección «Movimientos de {nombre}» con las filas, debajo de lo que ya había", async () => {
        const { el, text } = await open(summary({ name: "Nómina BBVA" }));
        expect(query(el, "zx-movements-section h2").textContent.trim()).toBe("Movimientos de Nómina BBVA");
        expect(text()).toContain("Súper");
        const sections = [...el.querySelectorAll("section")];
        expect(sections.at(-1)?.getAttribute("aria-labelledby")).toBe("movements-title");
    });

    it("«Registrar movimiento» aparece para quien puede escribir y no para un lector", async () => {
        const writer = await open(summary());
        expect(writer.text()).toContain("Registrar movimiento");
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        const reader = await open(summary(), "READER");
        expect(reader.text()).not.toContain("Registrar movimiento");
        expect(reader.text()).toContain("Súper");
    });

    it("si la lista falla, las métricas siguen visibles y la sección muestra su propio error", async () => {
        const env = setup();
        env.http.expectOne(URL).flush(summary({ balanceInCents: 1_845_000 }));
        await settle(env.fixture);
        env.http
            .expectOne((r) => r.url === MOVEMENTS_URL)
            .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        await settle(env.fixture);
        expect(env.text()).toContain("$18,450.00");
        expect(query(env.el, "zx-movements-section zx-error-state").textContent).toContain("Reintentar");
        expect(env.el.querySelector("section[aria-labelledby='account-metrics']")).not.toBeNull();
    });
});

describe("AccountDetailPageComponent: resalte de cifras", () => {
    const balance = (el: HTMLElement) =>
        [...el.querySelectorAll("section[aria-labelledby='account-metrics'] p")].at(0) as HTMLElement;

    it("no resalta en la primera carga", async () => {
        const { el } = await open(summary({ balanceInCents: 1_845_000 }));
        expect(balance(el).classList.contains("zx-value-flash")).toBe(false);
    });

    it("al volver con otro saldo (movimiento registrado) resalta la cifra", async () => {
        const { el } = await open(summary({ balanceInCents: 1_845_000 }), "MEMBER", true, {
            [`${ID}:balance`]: 1_900_000,
        });
        expect(balance(el).classList.contains("zx-value-flash")).toBe(true);
    });

    it("al volver con el mismo saldo no resalta", async () => {
        const { el } = await open(summary({ balanceInCents: 1_845_000 }), "MEMBER", true, {
            [`${ID}:balance`]: 1_845_000,
        });
        expect(balance(el).classList.contains("zx-value-flash")).toBe(false);
    });

    it("en crédito resalta el crédito disponible cuando cambió", async () => {
        const { el } = await open(creditSummary(), "MEMBER", true, { [`${ID}:available`]: 3_000_000 });
        const available = [...el.querySelectorAll("section[aria-labelledby='account-metrics'] article")].find((a) =>
            a.textContent.includes("Crédito disponible"),
        );
        expect(available?.querySelector("p")?.classList.contains("zx-value-flash")).toBe(true);
    });
});

describe("AccountDetailPageComponent: enlaces a cortes y pagos", () => {
    const CARD = creditSummary({
        accountId: ID,
        balanceInCents: 88_000,
        nextCutOffDate: "2026-12-15",
        daysUntilCutOff: 9,
    });

    it("una tarjeta con corte ofrece «Ver ciclo» y «Pagar tarjeta» con origen=cuenta", async () => {
        const { el } = await open(CARD);
        expect(query(el, "[data-testid='view-cycle']").getAttribute("href")).toBe(`/cortes/${ID}`);
        const pay = query(el, "[data-testid='pay-card']");
        expect(pay.getAttribute("href")).toBe(`/cortes/${ID}/pagar?origen=cuenta`);
        expect(spacedText(pay)).toBe("Pagar tarjeta");
    });

    it("sin deuda cargada no ofrece «Pagar tarjeta» pero sí «Ver ciclo»", async () => {
        const { el } = await open({ ...CARD, balanceInCents: 0 });
        expect(el.querySelector("[data-testid='pay-card']")).toBeNull();
        expect(el.querySelector("[data-testid='view-cycle']")).not.toBeNull();
    });

    it("sin día de corte no hay «Ver ciclo»", async () => {
        const { el } = await open({ ...CARD, cutOffDay: null, nextCutOffDate: null, daysUntilCutOff: null });
        expect(el.querySelector("[data-testid='view-cycle']")).toBeNull();
    });

    it("un lector ve «Ver ciclo» pero no «Pagar tarjeta»", async () => {
        const { el } = await open(CARD, "READER");
        expect(el.querySelector("[data-testid='pay-card']")).toBeNull();
        expect(el.querySelector("[data-testid='view-cycle']")).not.toBeNull();
    });

    it("una cuenta de débito no ofrece ninguno de los dos", async () => {
        const { el } = await open(summary());
        expect(el.querySelector("[data-testid='pay-card']")).toBeNull();
        expect(el.querySelector("[data-testid='view-cycle']")).toBeNull();
    });
});

describe("AccountDetailPageComponent: eliminar un movimiento", () => {
    it("tras borrar recarga la lista y el resumen sin parpadeo, con el saldo nuevo", async () => {
        const env = await open(summary({ balanceInCents: 1_000_000 }));
        const section = query(env.el, "zx-movements-section");
        query(env.el, "[data-testid='delete-movement']").click();
        await settle(env.fixture);
        expect(env.confirm).toHaveBeenCalledWith(expect.objectContaining({ destructive: true }));
        env.http.expectOne(`${MOVEMENTS_URL}/${movement().id}`).flush(null, { status: 204, statusText: "No Content" });
        await settle(env.fixture);
        env.http.expectOne(URL).flush(summary({ balanceInCents: 1_125_000 }));
        env.http.expectOne((r) => r.url === MOVEMENTS_URL).flush(movementPage([]));
        await settle(env.fixture);
        expect(query(env.el, "zx-movements-section")).toBe(section);
        expect(env.el.querySelector("zx-skeleton[kind='card']")).toBeNull();
        expect(env.text()).toContain("$11,250.00");
        expect(env.toasts.toasts().map((toast) => toast.message)).toContain("Movimiento eliminado.");
    });
});

describe("AccountDetailPageComponent: lo que te deben y tu parte", () => {
    const CARD_OWED = creditSummary({
        accountId: ID,
        name: "Tarjeta Oro",
        totalDebtInCents: 20_000,
        owedToMeInCents: 5_000,
        ownShareInCents: 15_000,
    });
    const metrics = (el: HTMLElement) => [...el.querySelectorAll("section[aria-labelledby='account-metrics'] article")];
    const card = (el: HTMLElement, label: string) => metrics(el).find((a) => a.textContent.includes(label));

    const spaced = (element: Element | undefined) => spacedText(element ?? document.createElement("div"));

    it("crédito con por cobrar: «Te deben de esto», «Tu parte» con su nota y «Deuda total» intacta", async () => {
        const { el } = await open(CARD_OWED);
        expect(spaced(card(el, "Te deben de esto"))).toContain("$50.00");
        expect(spaced(card(el, "Tu parte"))).toBe("Tu parte $150.00 Deuda total menos lo que te deben");
        expect(spaced(card(el, "Deuda total"))).toContain("$200.00");
        expect(el.querySelector("[data-testid='nobody-owes']")).toBeNull();
    });

    it("el enlace lleva a las deudas de la cuenta y nombra la cuenta", async () => {
        const { el } = await open(CARD_OWED);
        const link = query(el, "[data-testid='owed-debts-link']");
        expect(link.getAttribute("href")).toBe(`/personas/deudas?cuenta=${ID}`);
        expect(spacedText(link)).toBe("Ver las deudas de esta cuenta (Tarjeta Oro)");
        expect(link.classList.contains("min-h-11")).toBe(true);
    });

    it("un lector también ve el enlace", async () => {
        const { el } = await open(CARD_OWED, "READER");
        expect(el.querySelector("[data-testid='owed-debts-link']")).not.toBeNull();
    });

    it("crédito con 0 por cobrar: «Nadie te debe de esta tarjeta» y sin las dos tarjetas ni enlace", async () => {
        const { el, text } = await open(creditSummary({ owedToMeInCents: 0, ownShareInCents: 1_380_000 }));
        expect(text()).toContain("Nadie te debe de esta tarjeta");
        expect(card(el, "Te deben de esto")).toBeUndefined();
        expect(card(el, "Tu parte")).toBeUndefined();
        expect(el.querySelector("[data-testid='owed-debts-link']")).toBeNull();
    });

    it.each(["DEBIT", "CASH"] as const)("%s con por cobrar: solo «Te deben de esta cuenta» y su nota", async (type) => {
        const { el, text } = await open(summary({ type, balanceInCents: 1_000_000, owedToMeInCents: 30_000 }));
        expect(spaced(card(el, "Te deben de esta cuenta"))).toContain(
            "$300.00 Préstamos y deudas activas ligadas a esta cuenta",
        );
        expect(text()).not.toContain("Tu parte");
        expect(text()).not.toContain("Nadie te debe");
        expect(metrics(el)).toHaveLength(2);
        expect(el.querySelector("[data-testid='owed-debts-link']")).not.toBeNull();
    });

    it("débito con 0 por cobrar no muestra nada nuevo", async () => {
        const { el, text } = await open(summary({ owedToMeInCents: 0 }));
        expect(metrics(el)).toHaveLength(1);
        expect(text()).not.toContain("Te deben");
        expect(text()).not.toContain("Nadie te debe");
    });

    it("un backend anterior sin los campos no rompe ni muestra nada nuevo", async () => {
        const old = { ...creditSummary() } as Partial<AccountSummary>;
        delete old.owedToMeInCents;
        delete old.ownShareInCents;
        const { el, text } = await open(old as AccountSummary);
        expect(text()).toContain("Deuda total");
        expect(text()).not.toContain("Te deben");
        expect(text()).not.toContain("Nadie te debe");
        expect(card(el, "Tu parte")).toBeUndefined();
    });

    it("resalta las cifras nuevas cuando cambiaron desde la última vez", async () => {
        const { el } = await open(CARD_OWED, "MEMBER", true, { [`${ID}:owed`]: 1_000, [`${ID}:own`]: 14_000 });
        expect(card(el, "Te deben de esto")?.querySelector("p")?.classList.contains("zx-value-flash")).toBe(true);
        expect(card(el, "Tu parte")?.querySelector("p")?.classList.contains("zx-value-flash")).toBe(true);
        expect(card(el, "Te deben de esto")?.classList.contains("zx-content-in")).toBe(true);
    });
});
