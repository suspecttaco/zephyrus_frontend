import { silenceCategories } from "@app/testing/categories-stub";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import {
    ConfirmDialogService,
    HeaderContext,
    ModalOutcome,
    NOW,
    SeenValues,
    TIME_ZONE,
    ToastService,
} from "@app/shared";
import { of } from "rxjs";
import { query, spacedText } from "@app/testing/dom";
import { creditSummary, ID, summary } from "./account-fixtures";
import type { CardCutoff } from "./cutoffs/cutoff-model";
import { cutoffWithStatement, cycleView, totals } from "./cutoffs/cutoff-fixtures";
import type { AccountSummary } from "./account-model";
import { AccountDetailPageComponent } from "./account-detail-page.component";
import { movement, movementPage } from "./movements/movement-fixtures";

const URL = `/api/v1/cuentas/${ID}/resumen`;
const MOVEMENTS_URL = `/api/v1/cuentas/${ID}/movimientos`;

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
    ] as const)(
        "%s muestra «Saldo disponible» con el importe en pesos y sin las métricas de crédito",
        async (type, label) => {
            const { el, text } = await open(summary({ type, balanceInCents: 1_845_000 }));
            expect(text()).toContain(label);
            expect(query(el, "[data-testid='balance-card']").textContent).toContain("Saldo disponible");
            expect(query(el, "[data-testid='balance-card']").textContent).toContain("$18,450.00");
            expect(el.querySelector("section[aria-labelledby='account-metrics']")).toBeNull();
            expect(el.querySelector("zx-account-installments")).toBeNull();
            expect(text()).not.toContain("Próximas parcialidades");
            expect(text()).not.toContain("Crédito disponible");
        },
    );

    it("débito: el enlace «Volver a cuentas» solo se ve desde 768 px (en móvil va en la cabecera del shell)", async () => {
        const { el } = await open(summary());
        const back = [...el.querySelectorAll("a")].find((a) => a.textContent.includes("Volver a cuentas"));
        expect(back?.parentElement?.classList.contains("hidden")).toBe(true);
        expect(back?.parentElement?.classList.contains("md:block")).toBe(true);
        for (const name of ["font-label", "text-label-md", "text-on-surface-variant", "gap-gutter-xs"]) {
            expect(back?.classList.contains(name)).toBe(true);
        }
    });

    it("débito: el contenido mide 69 rem como máximo y comparte columna con la sección de movimientos", async () => {
        const { el } = await open(summary());
        const column = query(el, "zx-plain-account-summary").parentElement;
        for (const name of ["mx-auto", "max-w-[69rem]", "flex", "flex-col", "gap-gutter-lg"]) {
            expect(column?.classList.contains(name)).toBe(true);
        }
        expect(column?.querySelector("zx-movements-section")).not.toBeNull();
    });
});

describe("AccountDetailPageComponent: cabecera móvil", () => {
    it("débito y efectivo publican el nombre y el regreso a /cuentas en la cabecera del shell", async () => {
        await open(summary({ name: "Nómina Ana" }));
        expect(TestBed.inject(HeaderContext).value()).toEqual({
            title: "Nómina Ana",
            backLabel: "Volver a cuentas",
            backLink: "/cuentas",
        });
    });

    it("al salir de la vista la cabecera vuelve a la de siempre", async () => {
        const env = await open(summary());
        env.fixture.destroy();
        expect(TestBed.inject(HeaderContext).value()).toBeNull();
    });

    it("mientras carga y con error no hay cabecera de detalle", () => {
        setup();
        expect(TestBed.inject(HeaderContext).value()).toBeNull();
    });
});

describe("AccountDetailPageComponent: estados", () => {
    it("mientras carga muestra el esqueleto del detalle, anunciado y sin encabezados", () => {
        const { el, http } = setup();
        const skeleton = query(el, "zx-account-detail-skeleton");
        expect(skeleton.getAttribute("role")).toBe("status");
        expect(skeleton.getAttribute("aria-busy")).toBe("true");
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

describe("AccountDetailPageComponent: resultado del modal", () => {
    it("al guardar la edición de esta cuenta vuelve a pedir el resumen sin pasar por el esqueleto", async () => {
        const env = await open(summary());
        TestBed.inject(ModalOutcome).emit({ type: "account-saved", id: ID });
        const request = env.http.expectOne(URL);
        request.flush(summary({ name: "Renombrada" }));
        await settle(env.fixture);
        expect(env.el.querySelector("zx-account-detail-skeleton")).toBeNull();
        expect(query(env.el, "h1").textContent).toContain("Renombrada");
    });

    it("el guardado de otra cuenta no recarga", async () => {
        const env = await open(summary());
        TestBed.inject(ModalOutcome).emit({ type: "account-saved", id: "otra" });
        env.http.expectNone(URL);
    });

    it("al pagar esta tarjeta vuelve a pedir el resumen y pagar otra no recarga", async () => {
        const env = await open(summary());
        TestBed.inject(ModalOutcome).emit({ type: "card-paid", id: "otra" });
        env.http.expectNone(URL);
        TestBed.inject(ModalOutcome).emit({ type: "card-paid", id: ID });
        env.http.expectOne(URL).flush(summary({ name: "Tras pagar" }));
        await settle(env.fixture);
        expect(env.el.querySelector("zx-account-detail-skeleton")).toBeNull();
        expect(query(env.el, "h1").textContent).toContain("Tras pagar");
    });
});

describe("AccountDetailPageComponent: acciones", () => {
    const actions = (el: HTMLElement) => ({
        edit: el.querySelector<HTMLAnchorElement>("a[aria-label^='Editar ']") ?? undefined,
        remove: el.querySelector<HTMLButtonElement>("button[aria-label^='Eliminar ']") ?? undefined,
    });

    const clickRemove = (el: HTMLElement) => {
        const button = actions(el).remove;
        if (!button) {
            throw new Error("Sin botón Eliminar");
        }
        button.click();
    };

    it("Editar abre el modal sobre el detalle y Eliminar está disponible", async () => {
        const { el } = await open(summary());
        expect(actions(el).edit?.getAttribute("href")).toBe(`/(modal:cuenta/${ID}/editar)`);
        expect(actions(el).edit?.getAttribute("aria-label")).toBe("Editar Nómina BBVA");
        expect(actions(el).remove?.getAttribute("aria-label")).toBe("Eliminar Nómina BBVA");
        for (const control of [actions(el).edit, actions(el).remove]) {
            expect(control?.classList.contains("h-11")).toBe(true);
            expect(control?.classList.contains("w-11")).toBe(true);
        }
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
        env.http.expectNone(`/api/v1/cuentas/${ID}`);
        expect(env.confirm).toHaveBeenCalledOnce();
    });

    it("eliminar: 204 vuelve a /cuentas con «Cuenta eliminada.»", async () => {
        const env = await open(summary());
        const navigate = vi.spyOn(env.router, "navigate").mockResolvedValue(true);
        clickRemove(env.el);
        await settle(env.fixture);
        env.http.expectOne(`/api/v1/cuentas/${ID}`).flush(null, { status: 204, statusText: "No Content" });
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
            .expectOne(`/api/v1/cuentas/${ID}`)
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
            .expectOne(`/api/v1/cuentas/${ID}`)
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

    it("«Registrar movimiento» vive en la cabecera y «Transferir» se queda en la sección de movimientos", async () => {
        const { el } = await open(summary());
        const register = el.querySelectorAll("[data-testid='register-movement']");
        expect(register).toHaveLength(1);
        expect(register[0].closest("zx-plain-account-summary")).not.toBeNull();
        expect(register[0].getAttribute("href")).toContain(`(modal:movimiento/nuevo;cuenta=${ID};fija=1)`);
        expect(query(el, "zx-movements-section [data-testid='transfer-movement']").getAttribute("href")).toContain(
            `(modal:movimiento/nuevo;cuenta=${ID};fija=1;tipo=TRANSFERENCIA)`,
        );
        expect(el.querySelector("zx-movements-section [data-testid='register-movement']")).toBeNull();
    });

    it("«Registrar movimiento» aparece para quien puede escribir y no para un lector", async () => {
        const writer = await open(summary());
        expect(writer.text()).toContain("Registrar movimiento");
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        silenceCategories();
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
        expect(env.el.querySelector("[data-testid='balance-card']")).not.toBeNull();
    });
});

describe("AccountDetailPageComponent: resalte de cifras", () => {
    const balance = (el: HTMLElement) => query(el, "[data-testid='balance-card'] span.font-mono");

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
        expect(env.el.querySelector("zx-account-detail-skeleton")).toBeNull();
        expect(env.text()).toContain("$11,250.00");
        expect(env.toasts.toasts().map((toast) => toast.message)).toContain("Movimiento eliminado.");
    });
});

describe("AccountDetailPageComponent: lo que te deben (débito y efectivo)", () => {
    const spaced = (element: Element | undefined) => spacedText(element ?? document.createElement("div"));

    it.each(["DEBIT", "CASH"] as const)("%s con por cobrar: solo «Te deben de esta cuenta» y su nota", async (type) => {
        const { el, text } = await open(summary({ type, balanceInCents: 1_000_000, owedToMeInCents: 30_000 }));
        expect(spaced(query(el, "[data-testid='owed-card']"))).toBe(
            "Te deben de esta cuenta $300.00 Préstamos y deudas activas ligadas a esta cuenta. Ver las deudas de esta cuenta (Nómina BBVA)",
        );
        expect(text()).not.toContain("Tu parte");
        expect(text()).not.toContain("Nadie te debe");
        expect(el.querySelectorAll("[data-testid='balance-card'], [data-testid='owed-card']")).toHaveLength(2);
        expect(el.querySelector("[data-testid='owed-debts-link']")).not.toBeNull();
    });

    it("débito con 0 por cobrar no muestra nada nuevo", async () => {
        const { el, text } = await open(summary({ owedToMeInCents: 0 }));
        expect(el.querySelector("[data-testid='balance-card']")).not.toBeNull();
        expect(el.querySelector("[data-testid='owed-card']")).toBeNull();
        expect(text()).not.toContain("Te deben");
        expect(text()).not.toContain("Nadie te debe");
    });
});

describe("AccountDetailPageComponent: tarjeta de crédito", () => {
    const CARDS_URL = "/api/v1/cuentas/cortes";
    const CYCLE_URL = `/api/v1/cuentas/${ID}/ciclos`;

    async function openCard(data: AccountSummary, rows: CardCutoff[] = [cutoffWithStatement({ accountId: ID })]) {
        const env = setup();
        env.http.expectOne(URL).flush(data);
        await settle(env.fixture);
        env.http.expectOne(CARDS_URL).flush(rows);
        await settle(env.fixture);
        env.http.expectOne(tabCycle).flush(cycleView({ accountId: ID }));
        await settle(env.fixture);
        return env;
    }

    // La pestaña pide 20 movimientos; «Tu parte» pide 1 y se distingue por eso.
    const tabCycle = (r: { url: string; params: { get(name: string): string | null } }) =>
        r.url === CYCLE_URL && r.params.get("limit") !== "1";
    const ownCycle = (r: { url: string; params: { get(name: string): string | null } }) =>
        r.url === CYCLE_URL && r.params.get("limit") === "1";

    async function answerOwn(
        env: ReturnType<typeof setup>,
        current: number,
        closed: number,
        payable: number,
        next = 0,
    ) {
        const view = (owedFromChargesInCents: number, payableInCents: number | null = null) =>
            cycleView({ accountId: ID, totals: totals({ owedFromChargesInCents, payableInCents }) });
        const at = (cutOffDate: string | null) => (r: Parameters<typeof ownCycle>[0]) =>
            ownCycle(r) && r.params.get("cutOffDate") === cutOffDate;
        env.http.expectOne(at(null)).flush(view(current));
        await settle(env.fixture);
        env.http.expectOne(at("2026-11-15")).flush(view(closed, payable));
        env.http.expectOne(at("2027-01-15")).flush(view(next));
        await settle(env.fixture);
    }

    const ownAmount = (el: HTMLElement) => el.querySelector("[data-testid='own-amount']")?.textContent.trim() ?? null;

    it("«Tu parte» aparece al llegar los tres ciclos, sin cifra provisional antes", async () => {
        const env = await openCard(creditSummary({ accountId: ID, balanceInCents: 300_000 }));
        expect(ownAmount(env.el)).toBeNull();
        await answerOwn(env, 50_000, 40_000, 100_000, 10_000);
        expect(ownAmount(env.el)).toBe("$2,000.00");
    });

    it("si falla el ciclo de «Tu parte» no hay fila ni aviso y la vista sigue", async () => {
        const env = await openCard(creditSummary({ accountId: ID, owedToMeInCents: 5_000 }));
        env.http.expectOne(ownCycle).flush({}, { status: 500, statusText: "Error" });
        await settle(env.fixture);
        expect(ownAmount(env.el)).toBeNull();
        expect(env.el.querySelector("zx-error-state")).toBeNull();
        expect(env.el.querySelector("[data-testid='owed-debts-link']")).not.toBeNull();
    });

    it("sin día de corte no pide el ciclo de «Tu parte»", async () => {
        const env = setup();
        env.http.expectOne(URL).flush(creditSummary({ accountId: ID, cutOffDay: null }));
        await settle(env.fixture);
        env.http.expectOne(CARDS_URL).flush([]);
        env.http.expectNone(ownCycle);
        expect(ownAmount(env.el)).toBeNull();
    });

    it.each(["movement-saved", "card-paid", "purchase-created", "personal-debt-saved"] as const)(
        "tras `%s` recalcula «Tu parte» sin recargar",
        async (type) => {
            const env = await openCard(creditSummary({ accountId: ID, balanceInCents: 300_000 }));
            await answerOwn(env, 50_000, 0, 0);
            expect(ownAmount(env.el)).toBe("$2,500.00");
            TestBed.inject(ModalOutcome).emit({ type, id: type === "purchase-created" ? "p-9" : ID });
            await settle(env.fixture);
            expect(ownAmount(env.el)).toBeNull();
            env.http.expectOne(URL).flush(creditSummary({ accountId: ID, balanceInCents: 120_000 }));
            await settle(env.fixture);
            await answerOwn(env, 20_000, 0, 0);
            expect(ownAmount(env.el)).toBe("$1,000.00");
        },
    );

    it("monta la vista unificada con un solo h1, las tres pestañas y la del ciclo activa", async () => {
        const { el } = await openCard(creditSummary({ accountId: ID }));
        expect(el.querySelector("zx-card-detail")).not.toBeNull();
        expect(el.querySelectorAll("h1")).toHaveLength(1);
        const tabs = [...el.querySelectorAll("[role='tab']")];
        expect(tabs.map((tab) => spacedText(tab))).toEqual([
            "Ciclo y movimientos",
            "Compras a plazos (0)",
            "Historial de pagos",
        ]);
        expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
        expect(el.querySelector("zx-account-installments, zx-account-metrics, zx-account-detail-header")).toBeNull();
    });

    it("el estado cerrado sale de la fila de la cuenta en /cuentas/cortes", async () => {
        const { el } = await openCard(creditSummary({ accountId: ID }));
        expect(query(el, "[data-testid='statement-payable']").textContent).toContain("$");
        expect(el.querySelector("[data-testid='statement-due']")).not.toBeNull();
    });

    it("si /cuentas/cortes falla la vista sigue sin el bloque del estado", async () => {
        const env = setup();
        env.http.expectOne(URL).flush(creditSummary({ accountId: ID }));
        await settle(env.fixture);
        env.http.expectOne(CARDS_URL).flush({}, { status: 500, statusText: "Error" });
        await settle(env.fixture);
        expect(env.el.querySelector("zx-card-detail")).not.toBeNull();
        expect(env.el.querySelector("[data-testid='statement']")).toBeNull();
        env.http.expectOne(tabCycle).flush(cycleView({ accountId: ID }));
    });

    it("publica el nombre y el regreso a /cuentas en la cabecera móvil", async () => {
        await openCard(creditSummary({ accountId: ID, name: "Tarjeta Oro" }));
        expect(TestBed.inject(HeaderContext).value()).toEqual({
            title: "Tarjeta Oro",
            backLabel: "Volver a cuentas",
            backLink: "/cuentas",
        });
    });
});

describe("AccountDetailPageComponent: movimientos guardados en el modal", () => {
    it("`recurring-confirmed` también recarga la lista y el resumen: confirmar un pago crea un egreso", async () => {
        const env = await open(summary());
        TestBed.inject(ModalOutcome).emit({ type: "recurring-confirmed", id: "p1" });
        await settle(env.fixture);
        env.http.expectOne((r) => r.url === MOVEMENTS_URL).flush(movementPage([movement({ description: "Internet" })]));
        await settle(env.fixture);
        env.http.expectOne(URL).flush(summary({ balanceInCents: 1_000 }));
        await settle(env.fixture);
        expect(env.text()).toContain("Internet");
    });

    it("en una cuenta común recarga la lista y, al avisar `changed`, vuelve a pedir el resumen", async () => {
        const env = await open(summary());
        TestBed.inject(ModalOutcome).emit({ type: "movement-saved", id: "m9" });
        await settle(env.fixture);
        env.http.expectOne((r) => r.url === MOVEMENTS_URL).flush(movementPage([movement({ description: "Nuevo" })]));
        await settle(env.fixture);
        env.http.expectOne(URL).flush(summary({ balanceInCents: 1_000 }));
        await settle(env.fixture);
        expect(env.el.querySelector("zx-account-detail-skeleton")).toBeNull();
        expect(env.text()).toContain("Nuevo");
    });

    it("`movement-removed` no recarga: quien elimina ya recargó por su cuenta", async () => {
        const env = await open(summary());
        TestBed.inject(ModalOutcome).emit({ type: "movement-removed", id: "m9" });
        await settle(env.fixture);
        env.http.expectNone((r) => r.url === MOVEMENTS_URL);
        env.http.expectNone(URL);
    });
});
