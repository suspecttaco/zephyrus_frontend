import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { account, creditAccount, creditSummary, summary } from "../account-fixtures";
import type { Account, AccountSummary } from "../account-model";
import { writeAccessGuard } from "../accounts.guards";
import { EFECTIVO_ID, NOMINA_ID, paymentResult, VISA_ID } from "./cutoff-fixtures";
import { unsavedPaymentChangesGuard } from "./cutoffs.guards";
import { PaymentFormPageComponent } from "./payment-form-page.component";

const API = "/api/v1";
const OTHER_CARD = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c99";

const VISA_SUMMARY = creditSummary({
    accountId: VISA_ID,
    name: "Visa",
    balanceInCents: 88_000,
    installmentDebtInCents: 300_000,
});
const NOMINA = account({ id: NOMINA_ID, name: "Nomina", balanceInCents: 450_000 });
const EFECTIVO = account({ id: EFECTIVO_ID, name: "Efectivo", type: "CASH", balanceInCents: 100_000 });
const VISA = creditAccount({ id: VISA_ID, name: "Visa", balanceInCents: 88_000 });

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 14; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

const fail = (status: number, code: string, details?: unknown[]) => ({
    body: { error: { code, message: "x", ...(details ? { details } : {}) } },
    init: { status, statusText: "e" },
});

async function open(url = `/cortes/${VISA_ID}/pagar`, role: GlobalRole = "MEMBER", confirm = true) {
    const confirmFn = vi.fn().mockResolvedValue(confirm);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "", children: [] },
                { path: "cuentas", children: [] },
                { path: "cuentas/:id", children: [] },
                { path: "cortes", children: [] },
                { path: "cortes/:id", children: [] },
                {
                    path: "cortes/:id/pagar",
                    component: PaymentFormPageComponent,
                    canActivate: [writeAccessGuard],
                    canDeactivate: [unsavedPaymentChangesGuard],
                },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role: signal(role) } },
            { provide: ConfirmDialogService, useValue: { confirm: confirmFn } },
            { provide: NOW, useValue: () => new Date("2026-12-14T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const navigation = harness.navigateByUrl(url);
    const el = harness.fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const view = {
        harness,
        http,
        el,
        router,
        confirm: confirmFn,
        text: () => el.textContent.replace(/\s+/g, " "),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        summaryReq: (id = VISA_ID) => http.expectOne({ method: "GET", url: `${API}/cuentas/${id}/resumen` }),
        accountsReq: () => http.expectOne({ method: "GET", url: `${API}/accounts` }),
        postReqs: () => http.match({ method: "POST", url: `${API}/cuentas/${VISA_ID}/pagos` }),
        ready: () => navigation,
        async load(data: AccountSummary = VISA_SUMMARY, accounts: Account[] = [NOMINA, VISA]) {
            await navigation;
            view.summaryReq().flush(data);
            view.accountsReq().flush(accounts);
            await settle(harness.fixture);
        },
        amount: () => query(el, "zx-money-field input") as HTMLInputElement,
        date: () => query(el, "zx-date-field input") as HTMLInputElement,
        description: () => query(el, "zx-text-field input") as HTMLInputElement,
        type(input: HTMLInputElement, value: string) {
            input.value = value;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            harness.fixture.detectChanges();
        },
        pickOrigin(index: number) {
            [...el.querySelectorAll<HTMLElement>("zx-account-picker [role='radio']")][index].click();
            harness.fixture.detectChanges();
        },
        async submit() {
            query(el, "form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
            await settle(harness.fixture);
        },
        link: (name: string) => [...el.querySelectorAll("a")].find((a) => spacedText(a).startsWith(name)),
        preview: () => el.querySelector("[data-testid='preview-panel'] section"),
    };
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("PaymentFormPageComponent: carga y campos", () => {
    it("pide el resumen y las cuentas a la vez y muestra el título, el nombre y la deuda cargada", async () => {
        const view = await open();
        await view.load();
        expect(query(view.el, "h1").textContent.trim()).toBe("Pagar tarjeta");
        expect(view.text()).toContain("Visa · Deuda cargada: $880.00");
        expect(view.text()).toContain("Máximo: $880.00");
    });

    it("el origen solo ofrece cuentas DEBIT y CASH, nunca una tarjeta de crédito", async () => {
        const view = await open();
        await view.load(VISA_SUMMARY, [NOMINA, EFECTIVO, VISA, creditAccount({ id: OTHER_CARD, name: "Oro" })]);
        const names = [...view.el.querySelectorAll("zx-account-picker [role='radio']")].map((b) => spacedText(b));
        expect(names).toHaveLength(2);
        expect(names[0]).toContain("Nomina");
        expect(names[1]).toContain("Efectivo");
        expect(names.join(" ")).not.toContain("Oro");
    });

    it("preselecciona la única cuenta de origen y no preselecciona con varias", async () => {
        const one = await open();
        await one.load();
        expect(one.el.querySelector("zx-account-picker [aria-checked='true']")).not.toBeNull();
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const two = await open();
        await two.load(VISA_SUMMARY, [NOMINA, EFECTIVO, VISA]);
        expect(two.el.querySelector("zx-account-picker [aria-checked='true']")).toBeNull();
    });

    it("la fecha es hoy por defecto y la descripción queda vacía", async () => {
        const view = await open();
        await view.load();
        expect(view.date().value).toBe("2026-12-14");
        expect(view.description().value).toBe("");
    });

    it("el atajo «Pagar toda la deuda cargada» escribe 880.00 con una deuda de 88000", async () => {
        const view = await open();
        await view.load();
        [...view.el.querySelectorAll("button")]
            .find((b) => b.textContent.includes("Pagar toda la deuda cargada"))
            ?.click();
        view.harness.fixture.detectChanges();
        expect(view.amount().value).toBe("880.00");
    });

    it("el aviso de la reserva aparece solo con installmentDebtInCents > 0", async () => {
        const reserved = await open();
        await reserved.load();
        expect(reserved.text()).toContain(
            "La reserva de $3,000.00 de tus compras a meses no se paga aquí: cada mensualidad se cobra completa en su corte.",
        );
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const plain = await open();
        await plain.load({ ...VISA_SUMMARY, installmentDebtInCents: 0 });
        expect(plain.text()).not.toContain("La reserva de");
    });

    it("la vista previa calcula deuda y saldo del origen con enteros y desaparece con un monto no válido", async () => {
        const view = await open();
        await view.load();
        expect(view.preview()).toBeNull();
        view.type(view.amount(), "500");
        await settle(view.harness.fixture);
        expect(query(view.el, "[data-testid='preview-debt']").textContent.trim()).toBe("$380.00");
        expect(query(view.el, "[data-testid='preview-origin']").textContent.trim()).toBe("$4,000.00");
        expect(view.text()).toContain("Deuda cargada tras el pago: $380.00");
        expect(view.text()).toContain("Saldo de Nomina tras el pago: $4,000.00");
    });

    it("el selector de tarjeta no aparece con una sola y con dos reemplaza la URL y reinicia el monto", async () => {
        const single = await open();
        await single.load();
        expect(single.el.querySelector("zx-select-field")).toBeNull();
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const view = await open(`/cortes/${VISA_ID}/pagar?origen=inicio`);
        const oro = creditAccount({ id: OTHER_CARD, name: "Oro", balanceInCents: 31_000 });
        await view.load(VISA_SUMMARY, [NOMINA, VISA, oro]);
        const options = [...view.el.querySelectorAll("zx-select-field option")].map((o) => o.textContent.trim());
        expect(options).toEqual(["Oro (Deuda: $310.00)", "Visa (Deuda: $880.00)"]);
        view.type(view.amount(), "100");
        const select = query(view.el, "zx-select-field select") as HTMLSelectElement;
        select.value = OTHER_CARD;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        await settle(view.harness.fixture);
        expect(view.router.url).toBe(`/cortes/${OTHER_CARD}/pagar?origen=inicio`);
        expect(view.confirm).not.toHaveBeenCalled();
        view.summaryReq(OTHER_CARD).flush(
            creditSummary({ accountId: OTHER_CARD, name: "Oro", balanceInCents: 31_000 }),
        );
        view.accountsReq().flush([NOMINA, VISA, oro]);
        await settle(view.harness.fixture);
        expect(view.amount().value).toBe("");
        expect(view.text()).toContain("Máximo: $310.00");
    });
});

describe("PaymentFormPageComponent: estados", () => {
    it("una tarjeta sin deuda muestra el estado, no el formulario, y los enlaces", async () => {
        const view = await open();
        await view.load({ ...VISA_SUMMARY, balanceInCents: 0 });
        expect(view.text()).toContain("Esta tarjeta no tiene deuda cargada");
        expect(view.text()).toContain("Los pagos se aplican al saldo ya cargado");
        expect(view.el.querySelector("form")).toBeNull();
        expect(view.link("Ver ciclo")?.getAttribute("href")).toBe(`/cuentas/${VISA_ID}`);
        expect(view.link("Ver compras a plazos")?.getAttribute("href")).toBe(`/tarjetas?cuenta=${VISA_ID}`);
    });

    it("sin reserva de compras a meses no ofrece el enlace a plazos", async () => {
        const view = await open();
        await view.load({ ...VISA_SUMMARY, balanceInCents: 0, installmentDebtInCents: 0 });
        expect(view.link("Ver compras a plazos")).toBeUndefined();
    });

    it("sin cuentas de origen pide crear una cuenta", async () => {
        const view = await open();
        await view.load(VISA_SUMMARY, [VISA]);
        expect(view.text()).toContain("Necesitas una cuenta de débito o efectivo para pagar");
        expect(view.link("Crear cuenta")?.getAttribute("href")).toBe("/cuentas/nueva");
        expect(view.el.querySelector("form")).toBeNull();
    });

    it("una cuenta que no es de crédito muestra el estado de «solo tarjetas»", async () => {
        const view = await open();
        await view.load(summary({ accountId: VISA_ID, name: "Nomina" }), [NOMINA]);
        expect(view.text()).toContain("Solo las tarjetas de crédito tienen cortes y pagos");
    });

    it("el 404 del resumen es un estado sin reintento con enlace a /cortes", async () => {
        const view = await open();
        await view.ready();
        const err = fail(404, "not_found");
        view.summaryReq().flush(err.body, err.init);
        view.accountsReq().flush([NOMINA]);
        await settle(view.harness.fixture);
        expect(view.text()).toContain("No encontramos lo que buscas");
        expect(view.link("Volver a cortes")?.getAttribute("href")).toBe("/cortes");
        expect([...view.el.querySelectorAll("button")].some((b) => b.textContent.includes("Reintentar"))).toBe(false);
    });

    it("un error de carga ofrece «Reintentar» y vuelve a pedir ambas llamadas", async () => {
        const view = await open();
        await view.ready();
        const err = fail(500, "internal_server_error");
        view.summaryReq().flush(err.body, err.init);
        view.accountsReq().flush([NOMINA]);
        await settle(view.harness.fixture);
        [...view.el.querySelectorAll("button")].find((b) => b.textContent.includes("Reintentar"))?.click();
        await settle(view.harness.fixture);
        view.summaryReq().flush(VISA_SUMMARY);
        view.accountsReq().flush([NOMINA]);
        await settle(view.harness.fixture);
        expect(view.el.querySelector("form")).not.toBeNull();
    });

    it("un lector es redirigido a /cuentas por writeAccessGuard", async () => {
        const view = await open(`/cortes/${VISA_ID}/pagar`, "READER");
        await view.ready();
        expect(view.router.url).toBe("/cuentas");
        expect(view.el.querySelector("zx-payment-form-page")).toBeNull();
    });
});

describe("PaymentFormPageComponent: validación", () => {
    it("sin datos muestra los mensajes de origen y de monto, no envía y lleva el foco al primer campo inválido", async () => {
        const view = await open();
        await view.load(VISA_SUMMARY, [NOMINA, EFECTIVO, VISA]);
        await view.submit();
        expect(view.text()).toContain("Elige la cuenta de origen.");
        expect(view.text()).toContain("Escribe un monto mayor que cero, por ejemplo 1,250.50.");
        expect(view.postReqs()).toHaveLength(0);
        expect(view.el.querySelector("form")?.contains(document.activeElement)).toBe(true);
    });

    it("con origen elegido el primer inválido es el monto y recibe el foco", async () => {
        const view = await open();
        await view.load();
        await view.submit();
        expect(view.text()).toContain("Escribe un monto mayor que cero");
        expect(document.activeElement).toBe(view.amount());
    });

    it("un monto igual a la deuda es válido y una unidad mayor se bloquea sin petición", async () => {
        const view = await open();
        await view.load();
        view.type(view.amount(), "880.01");
        await view.submit();
        expect(view.text()).toContain("El monto es mayor que la deuda cargada ($880.00).");
        expect(view.postReqs()).toHaveLength(0);
        view.type(view.amount(), "880.00");
        await view.submit();
        const [post] = view.postReqs();
        expect(post.request.body).toEqual({ sourceAccountId: NOMINA_ID, amountInCents: 88_000 });
        post.flush(paymentResult({ balanceInCents: 0 }));
        await settle(view.harness.fixture);
    });

    it("una fecha no válida y una descripción de más de 1000 caracteres se rechazan en el cliente", async () => {
        const view = await open();
        await view.load();
        view.type(view.amount(), "10");
        view.type(view.date(), "");
        view.type(view.description(), "x".repeat(1001));
        await view.submit();
        expect(view.text()).toContain("Escribe una fecha válida.");
        expect(view.text()).toContain("La descripción admite hasta 1000 caracteres.");
        expect(view.postReqs()).toHaveLength(0);
    });
});

describe("PaymentFormPageComponent: envío y errores", () => {
    async function ready(url?: string) {
        const view = await open(url);
        await view.load();
        view.type(view.amount(), "500");
        return view;
    }

    it("dos pulsaciones envían un solo POST con el cuerpo exacto y el botón dice «Registrando…»", async () => {
        const view = await ready();
        view.type(view.description(), " Parcial ");
        view.type(view.date(), "2026-12-20");
        const first = view.submit();
        const second = view.submit();
        await Promise.all([first, second]);
        const posts = view.postReqs();
        expect(posts).toHaveLength(1);
        expect(posts[0].request.body).toEqual({
            sourceAccountId: NOMINA_ID,
            amountInCents: 50_000,
            description: "Parcial",
            date: "2026-12-20T12:00:00-06:00",
        });
        expect(spacedText(query(view.el, "button[type='submit']"))).toBe("Registrando…");
        expect(query(view.el, "button[type='submit']").getAttribute("aria-busy")).toBe("true");
        posts[0].flush(paymentResult());
        await settle(view.harness.fixture);
    });

    it("insufficient_funds con el disponible muestra el aviso literal, el error del campo y refresca las cuentas", async () => {
        const view = await ready();
        const send = view.submit();
        await settle(view.harness.fixture);
        const err = fail(409, "insufficient_funds", [
            { field: "amountInCents", message: "Insufficient funds.", availableInCents: 450_000 },
        ]);
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.harness.fixture);
        await send;
        view.accountsReq().flush([{ ...NOMINA, balanceInCents: 450_000 }, VISA]);
        await settle(view.harness.fixture);
        expect(view.text()).toContain("Saldo insuficiente en «Nomina». Disponible: $4,500.00.");
        expect(view.text()).toContain("El monto es mayor que el saldo disponible.");
        expect(view.amount().value).toBe("500");
        expect(view.text()).toContain("Deuda cargada: $880.00");
    });

    it("insufficient_funds sin details no inventa el «Disponible»", async () => {
        const view = await ready();
        void view.submit();
        await settle(view.harness.fixture);
        const err = fail(409, "insufficient_funds");
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.harness.fixture);
        view.accountsReq().flush([NOMINA, VISA]);
        await settle(view.harness.fixture);
        expect(view.text()).toContain("Saldo insuficiente en «Nomina».");
        expect(view.text()).not.toContain("Disponible: $");
    });

    it("conflict muestra un texto distinto, sin «saldo insuficiente», y refresca el resumen para actualizar el tope", async () => {
        const view = await ready();
        void view.submit();
        await settle(view.harness.fixture);
        const err = fail(409, "conflict");
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.harness.fixture);
        expect(view.text()).toContain(
            "No se pudo registrar el pago: la tarjeta ya no tiene deuda cargada o el monto supera lo que debe. Revisa la deuda e inténtalo de nuevo.",
        );
        expect(view.text()).toContain("El monto supera la deuda cargada.");
        expect(view.text().toLowerCase()).not.toContain("saldo insuficiente");
        view.http.expectNone(`${API}/accounts`);
        view.summaryReq().flush({ ...VISA_SUMMARY, balanceInCents: 30_000 });
        await settle(view.harness.fixture);
        expect(view.text()).toContain("Máximo: $300.00");
        expect(view.amount().value).toBe("500");
    });

    it("conflict con la deuda refrescada en cero pasa al estado «sin deuda»", async () => {
        const view = await ready();
        void view.submit();
        await settle(view.harness.fixture);
        const err = fail(409, "conflict");
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.harness.fixture);
        view.summaryReq().flush({ ...VISA_SUMMARY, balanceInCents: 0 });
        await settle(view.harness.fixture);
        expect(view.text()).toContain("Esta tarjeta no tiene deuda cargada");
        expect(view.el.querySelector("form")).toBeNull();
    });

    it("404 avisa que la tarjeta o la cuenta ya no existe y refresca; si la tarjeta desapareció vuelve a /cortes", async () => {
        const view = await ready();
        void view.submit();
        await settle(view.harness.fixture);
        const err = fail(404, "not_found");
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.harness.fixture);
        expect(view.text()).toContain("La tarjeta o la cuenta de origen ya no existe.");
        view.accountsReq().flush([VISA, EFECTIVO]);
        await settle(view.harness.fixture);
        const gone = fail(404, "not_found");
        view.summaryReq().flush(gone.body, gone.init);
        await settle(view.harness.fixture);
        expect(view.router.url).toBe("/cortes");
    });

    it("403 muestra el texto central de permiso y conserva los datos", async () => {
        const view = await ready();
        void view.submit();
        await settle(view.harness.fixture);
        const err = fail(403, "forbidden");
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.harness.fixture);
        expect(view.text()).toContain("No tienes permiso para hacer esto.");
        expect(view.amount().value).toBe("500");
    });

    it.each([
        ["la red", undefined],
        ["un 500", fail(500, "internal_server_error")],
    ])("%s deja el resultado desconocido con enlace al historial, sin refresco y con los datos", async (_name, err) => {
        const view = await ready();
        void view.submit();
        await settle(view.harness.fixture);
        if (err) {
            view.postReqs()[0].flush(err.body, err.init);
        } else {
            view.postReqs()[0].error(new ProgressEvent("error"));
        }
        await settle(view.harness.fixture);
        expect(view.text()).toContain(
            "No pudimos confirmar si el pago se registró. Revisa el historial de pagos antes de volver a intentarlo.",
        );
        expect(view.link("Ver historial")?.getAttribute("href")).toBe(`/cortes/${VISA_ID}?vista=pagos`);
        expect(view.amount().value).toBe("500");
        view.http.expectNone(`${API}/accounts`);
        view.http.expectNone(`${API}/cuentas/${VISA_ID}/resumen`);
    });

    it("un 400 con Invalid format. en date lo muestra en el campo y conserva lo escrito", async () => {
        const view = await ready();
        view.type(view.description(), "Parcial");
        void view.submit();
        await settle(view.harness.fixture);
        const err = fail(400, "invalid_request", [{ field: "date", message: "Invalid format." }]);
        view.postReqs()[0].flush(err.body, err.init);
        await settle(view.harness.fixture);
        expect(query(view.el, "zx-date-field").textContent).toContain("Escribe una fecha válida.");
        expect(view.amount().value).toBe("500");
        expect(view.description().value).toBe("Parcial");
    });
});

describe("PaymentFormPageComponent: éxito, retorno y guarda", () => {
    async function pay(url: string) {
        const view = await open(url);
        await view.load();
        view.type(view.amount(), "180");
        void view.submit();
        await settle(view.harness.fixture);
        view.postReqs()[0].flush(paymentResult());
        await settle(view.harness.fixture);
        return view;
    }

    it("avisa con las cifras de la respuesta y por omisión vuelve al historial de la tarjeta", async () => {
        const view = await pay(`/cortes/${VISA_ID}/pagar`);
        expect(view.toasts()).toEqual(["Pago de $500.00 registrado. Deuda cargada de «Visa»: $700.00."]);
        expect(view.router.url).toBe(`/cortes/${VISA_ID}?vista=pagos`);
        expect(view.confirm).not.toHaveBeenCalled();
    });

    it("con origen=inicio vuelve a / y con origen=cuenta al detalle de la cuenta", async () => {
        const inicio = await pay(`/cortes/${VISA_ID}/pagar?origen=inicio`);
        expect(inicio.router.url).toBe("/");
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const cuenta = await pay(`/cortes/${VISA_ID}/pagar?origen=cuenta`);
        expect(cuenta.router.url).toBe(`/cuentas/${VISA_ID}`);
    });

    it.each([
        ["", `/cortes/${VISA_ID}?vista=pagos`],
        ["?origen=inicio", "/"],
        ["?origen=cuenta", `/cuentas/${VISA_ID}`],
        ["?origen=otro", `/cortes/${VISA_ID}?vista=pagos`],
    ])("«Cancelar» con «%s» apunta a %s", async (query, expected) => {
        const view = await open(`/cortes/${VISA_ID}/pagar${query}`);
        await view.load();
        expect(view.link("Cancelar")?.getAttribute("href")).toBe(expected);
    });

    it("pregunta antes de salir con datos escritos y no pregunta sin cambios ni tras el éxito", async () => {
        const clean = await open();
        await clean.load();
        await clean.router.navigateByUrl("/cortes");
        expect(clean.confirm).not.toHaveBeenCalled();
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const dirty = await open(`/cortes/${VISA_ID}/pagar`, "MEMBER", false);
        await dirty.load();
        dirty.type(dirty.amount(), "10");
        await dirty.router.navigateByUrl("/cortes");
        expect(dirty.confirm).toHaveBeenCalledTimes(1);
        expect(dirty.router.url).toBe(`/cortes/${VISA_ID}/pagar`);
    });
});
