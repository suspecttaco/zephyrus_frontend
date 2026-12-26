import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService, ModalOutcome, ToastService } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "./account-fixtures";
import { cutoff } from "./cutoffs/cutoff-fixtures";
import type { CardCutoff } from "./cutoffs/cutoff-model";
import type { Account } from "./account-model";
import { AccountsPageComponent } from "./accounts-page.component";

const A = account({ id: "a", name: "Nómina BBVA" });
const B = creditAccount({ id: "b", name: "Tarjeta Oro" });

function setup(role: GlobalRole = "MEMBER", answer = true) {
    const confirm = vi.fn().mockResolvedValue(answer);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { role: signal(role) } },
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    const fixture = TestBed.createComponent(AccountsPageComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        confirm,
        http: TestBed.inject(HttpTestingController),
        toasts: TestBed.inject(ToastService),
        names: () => [...el.querySelectorAll("h3")].map((heading) => heading.textContent.trim()),
        sections: () =>
            [...el.querySelectorAll("section[data-testid^='type-section-']")].map(
                (section) =>
                    `${(section.querySelector("[data-testid='section-title-long']") ?? query(section, "h2")).textContent.trim()} ${countText(section.querySelectorAll("zx-account-card").length)}`,
            ),
        text: () => el.textContent.replace(/\s+/g, " "),
    };
}

const countText = (count: number) => (count === 1 ? "1 cuenta" : `${String(count)} cuentas`);

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

const CUTOFFS_URL = "/api/v1/cuentas/cortes";

async function load(env: ReturnType<typeof setup>, list: Account[], cutoffs: CardCutoff[] | "error" = []) {
    if (cutoffs === "error") {
        env.http
            .expectOne(CUTOFFS_URL)
            .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "err" });
    } else {
        env.http.expectOne(CUTOFFS_URL).flush(cutoffs);
    }
    env.http.expectOne("/api/v1/accounts").flush(list);
    await settle(env.fixture);
}

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("AccountsPageComponent", () => {
    it("muestra el título «Mis cuentas privadas» con el subtítulo de privacidad", async () => {
        const env = setup();
        await load(env, [A]);
        expect(query(env.el, "h1").textContent.trim()).toBe("Mis cuentas privadas");
        expect(env.text()).toContain("Tus cuentas personales nunca aparecen en las vistas compartidas del grupo.");
    });

    describe("estados", () => {
        it("mientras la respuesta está pendiente muestra el esqueleto", () => {
            const { el, http } = setup();
            expect(el.querySelector("zx-accounts-skeleton")).not.toBeNull();
            expect(el.querySelector("zx-account-card")).toBeNull();
            http.expectOne("/api/v1/accounts");
            http.expectOne(CUTOFFS_URL);
        });

        it("sin cuentas muestra «Todavía no tienes cuentas» con la acción «Nueva cuenta»", async () => {
            const env = setup();
            await load(env, []);
            expect(env.el.querySelector("zx-accounts-skeleton")).toBeNull();
            const empty = query(env.el, "[data-testid='accounts-empty']");
            expect(query(empty, "h2").textContent).toContain("Todavía no tienes cuentas");
            expect(empty.textContent).toContain("Crea tu primera cuenta para empezar a registrar tu dinero.");
            expect(query(empty, "a").getAttribute("href")).toBe("/(modal:cuenta/nueva)");
            expect(query(empty, "a").textContent).toContain("Nueva cuenta");
            expect(env.el.querySelector("zx-account-summary-strip")).toBeNull();
            expect(env.el.querySelector("[data-testid^='type-section-']")).toBeNull();
            expect(env.el.querySelector("[data-testid='accounts-kicker']")).toBeNull();
        });

        it.each([
            ["500", { status: 500, statusText: "err" }, { error: { code: "internal_server_error", message: "x" } }],
            ["red", { status: 0, statusText: "" }, new ProgressEvent("error")],
        ])(
            "con error (%s) muestra zx-error-state y «Reintentar» repite GET /accounts y /cuentas/cortes",
            async (_n, init, body) => {
                const env = setup();
                env.http.expectOne(CUTOFFS_URL).flush([]);
                env.http.expectOne("/api/v1/accounts").flush(body, init);
                await settle(env.fixture);
                const state = query(env.el, "zx-error-state");
                expect(state).toBeTruthy();
                const retry = [...state.querySelectorAll("button")].find((b) => b.textContent.trim() === "Reintentar");
                expect(retry).toBeTruthy();
                retry?.click();
                env.fixture.detectChanges();
                expect(env.el.querySelector("zx-accounts-skeleton")).not.toBeNull();
                await load(env, [A]);
                expect(env.names()).toEqual(["Nómina BBVA"]);
                expect(env.el.querySelector("zx-error-state")).toBeNull();
            },
        );
    });

    it("las tarjetas entran escalonadas y salen con animación de elemento", async () => {
        const env = setup();
        await load(env, [account({ id: "1", name: "A" }), account({ id: "2", name: "B" })]);
        const cards = [...env.el.querySelectorAll<HTMLElement>("zx-account-card")];
        expect(cards.every((card) => card.classList.contains("zx-item-in"))).toBe(true);
        expect(cards.map((card) => card.style.getPropertyValue("--zx-index"))).toEqual(["0", "1"]);
        expect(query(env.el, ".zx-content-in").contains(cards[0] ?? null)).toBe(true);
    });

    it("la cabecera ofrece «Nueva cuenta» como modal sobre la lista, con objetivo de 44 px", async () => {
        const env = setup();
        await load(env, [A]);
        const link = query(env.el, "[data-testid='new-account']");
        expect(link.textContent).toContain("Nueva cuenta");
        expect(link.getAttribute("href")).toBe("/(modal:cuenta/nueva)");
        expect(link.className).toContain("min-h-11");
    });

    it("la línea superior cuenta las cuentas y el único h1 es «Mis cuentas privadas»", async () => {
        const env = setup();
        await load(env, [A, B]);
        expect(query(env.el, "[data-testid='accounts-kicker']").textContent.trim()).toBe(
            "2 cuentas privadas · Solo visibles para ti",
        );
        expect(env.el.querySelectorAll("h1")).toHaveLength(1);
    });

    describe("franja y subtotales", () => {
        it("calcula liquidez, deuda y crédito disponible sobre la lista y los repite en la franja", async () => {
            const env = setup();
            const debit = account({ id: "d", balanceInCents: 1_200_000 });
            const cash = account({ id: "c", type: "CASH", name: "Efectivo", balanceInCents: 80_000 });
            const card = creditAccount({ id: "t", balanceInCents: 200_000, availableCreditInCents: 3_800_000 });
            await load(env, [debit, cash, card]);
            const strip = query(env.el, "zx-account-summary-strip");
            expect(spacedText(query(strip, "[data-testid='strip-liquidity']"))).toContain("$12,800.00");
            expect(spacedText(query(strip, "[data-testid='strip-debt']"))).toContain("$2,000.00");
            expect(spacedText(query(strip, "[data-testid='strip-available']"))).toContain("$38,000.00");
        });

        it("sin tarjetas la franja solo trae la liquidez", async () => {
            const env = setup();
            await load(env, [A]);
            expect(env.el.querySelector("[data-testid='strip-debt']")).toBeNull();
            expect(env.el.querySelector("[data-testid='strip-available']")).toBeNull();
            expect(env.el.querySelector("[data-testid='strip-liquidity']")).not.toBeNull();
        });

        it("cada sección trae su dato de cabecera: límite total en crédito y subtotal en débito y efectivo", async () => {
            const env = setup();
            const cash = account({ id: "c", type: "CASH", name: "Efectivo", balanceInCents: 80_000 });
            await load(env, [A, B, cash]);
            const figure = (type: string) =>
                query(env.el, `[data-testid='type-section-${type}'] [data-testid='section-figure']`).textContent.trim();
            expect(figure("CREDIT")).toBe("Límite total $40,000.00");
            expect(figure("DEBIT")).toBe("$18,450.00");
            expect(figure("CASH")).toBe("$800.00");
        });
    });

    describe("agregar efectivo", () => {
        it("la sección de efectivo ofrece «+ Agregar efectivo» que abre el alta con el tipo preseleccionado", async () => {
            const env = setup();
            await load(env, [A, account({ id: "c", type: "CASH", name: "Efectivo" })]);
            const section = query(env.el, "[data-testid='type-section-CASH']");
            expect(section.textContent).toContain("¿Quieres registrar otra cartera o caja chica?");
            const add = query(section, "[data-testid='add-cash']");
            expect(add.textContent.trim()).toBe("+ Agregar efectivo");
            expect(add.getAttribute("href")).toBe("/(modal:cuenta/nueva;tipo=CASH)");
            expect(add.className).toContain("min-h-11");
        });

        it("un lector no ve la invitación y sin sección de efectivo tampoco aparece", async () => {
            const reader = setup("READER");
            await load(reader, [A, account({ id: "c", type: "CASH", name: "Efectivo" })]);
            expect(reader.el.querySelector("[data-testid='add-cash']")).toBeNull();
            TestBed.resetTestingModule();
            const env = setup();
            await load(env, [A]);
            expect(env.el.querySelector("[data-testid='add-cash']")).toBeNull();
        });
    });

    describe("resultado del modal", () => {
        it("tras guardar se actualiza en su sitio sin volver al esqueleto y la cuenta guardada recibe el foco", async () => {
            const env = setup();
            await load(env, [A]);
            const saved = account({ id: "nueva", name: "Cartera nueva", type: "CASH" });
            TestBed.inject(ModalOutcome).emit({ type: "account-saved", id: "nueva" });
            env.fixture.detectChanges();
            expect(env.el.querySelector("zx-accounts-skeleton")).toBeNull();
            expect(env.names()).toEqual(["Nómina BBVA"]);
            await load(env, [A, saved]);
            await settle(env.fixture);
            expect(env.names()).toEqual(["Nómina BBVA", "Cartera nueva"]);
            expect(document.activeElement).toBe(query(env.el, "#zx-account-nueva"));
        });

        it("si la recarga falla se queda la lista que había", async () => {
            const env = setup();
            await load(env, [A]);
            TestBed.inject(ModalOutcome).emit({ type: "account-saved", id: "a" });
            env.http.expectOne(CUTOFFS_URL).flush([]);
            env.http
                .expectOne("/api/v1/accounts")
                .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "err" });
            await settle(env.fixture);
            expect(env.names()).toEqual(["Nómina BBVA"]);
            expect(env.el.querySelector("zx-error-state")).toBeNull();
        });

        it("tras pagar una tarjeta se actualiza en su sitio y la tarjeta pagada recibe el foco", async () => {
            const visa = creditAccount({ id: "visa", name: "Visa Oro", balanceInCents: 88_000 });
            const env = setup();
            await load(env, [A, visa]);
            TestBed.inject(ModalOutcome).emit({ type: "card-paid", id: "visa" });
            env.fixture.detectChanges();
            expect(env.el.querySelector("zx-accounts-skeleton")).toBeNull();
            await load(env, [A, { ...visa, balanceInCents: 38_000 }]);
            await settle(env.fixture);
            expect(document.activeElement).toBe(query(env.el, "#zx-account-visa"));
        });

        it.each([
            "movement-saved",
            "movement-removed",
            "purchase-created",
            "recurring-confirmed",
            "personal-debt-saved",
        ] as const)("%s actualiza los saldos en su sitio, sin esqueleto y sin mover el foco", async (type) => {
            const env = setup();
            await load(env, [A]);
            (document.activeElement as HTMLElement | null)?.blur();
            TestBed.inject(ModalOutcome).emit({ type, id: "m1" });
            env.fixture.detectChanges();
            expect(env.el.querySelector("zx-accounts-skeleton")).toBeNull();
            await load(env, [{ ...A, balanceInCents: 1_000 }]);
            await settle(env.fixture);
            expect(env.el.textContent).toContain("$10.00");
            expect(document.activeElement).not.toBe(query(env.el, "#zx-account-a"));
        });

        it("otros eventos del modal no recargan la lista", async () => {
            const env = setup();
            await load(env, [A]);
            TestBed.inject(ModalOutcome).emit({ type: "contact-saved", id: "x" });
            env.http.expectNone("/api/v1/accounts");
        });
    });

    describe("secciones por tipo y orden", () => {
        const VISA = creditAccount({ id: "visa", name: "Visa Oro" });
        const AMEX = creditAccount({ id: "amex", name: "Amex Gold", balanceInCents: 0 });
        const BANORTE = creditAccount({ id: "ban", name: "Banorte Platino" });
        const CASH = account({ id: "cash", name: "Efectivo", type: "CASH" });
        const AHORRO = account({ id: "aho", name: "Ahorro viaje" });
        const NOMINA = account({ id: "nom", name: "Nómina BBVA" });
        const ALTA = [CASH, VISA, NOMINA, BANORTE, AHORRO, AMEX];
        const DUES = [
            cutoff({
                accountId: "visa",
                name: "Visa Oro",
                currentPaymentDueDate: null,
                nextPaymentDueDate: "2027-01-09",
                daysUntilCutOff: 30,
            }),
            cutoff({
                accountId: "ban",
                name: "Banorte Platino",
                currentPaymentDueDate: "2026-12-27",
                daysUntilPaymentDue: 9,
                daysUntilCutOff: 30,
            }),
            cutoff({
                accountId: "amex",
                name: "Amex Gold",
                currentPaymentDueDate: null,
                nextPaymentDueDate: "2027-01-16",
                daysUntilCutOff: 30,
            }),
        ];

        it("divide la lista en secciones Crédito, Débito y Efectivo con su número de cuentas", async () => {
            const env = setup();
            await load(env, ALTA, DUES);
            expect(env.sections()).toEqual([
                "Tarjetas de crédito 3 cuentas",
                "Cuentas de débito 2 cuentas",
                "Efectivo en mano 1 cuenta",
            ]);
        });

        it("ordena las tarjetas por fecha límite y el resto por nombre aunque lleguen en otro orden", async () => {
            const env = setup();
            await load(env, ALTA, DUES);
            expect(env.names()).toEqual([
                "Banorte Platino",
                "Visa Oro",
                "Amex Gold",
                "Ahorro viaje",
                "Nómina BBVA",
                "Efectivo",
            ]);
        });

        it("los encabezados son h2 con el nombre accesible del tipo y cada sección apunta a su encabezado", async () => {
            const env = setup();
            await load(env, ALTA, DUES);
            const sections = [...env.el.querySelectorAll("section[data-testid^='type-section-']")];
            expect(sections.map((section) => section.getAttribute("data-testid"))).toEqual([
                "type-section-CREDIT",
                "type-section-DEBIT",
                "type-section-CASH",
            ]);
            for (const section of sections) {
                const heading = query(section, "h2");
                expect(section.getAttribute("aria-labelledby")).toBe(heading.id);
                expect(section.classList.contains("zx-content-in")).toBe(true);
            }
        });

        it("un tipo sin cuentas no muestra sección", async () => {
            const env = setup();
            await load(env, [NOMINA, CASH]);
            expect(env.sections()).toEqual(["Cuentas de débito 1 cuenta", "Efectivo en mano 1 cuenta"]);
            expect(env.el.querySelector("[data-testid='type-section-CREDIT']")).toBeNull();
        });

        it("crédito ocupa todo el ancho y débito y efectivo van en dos columnas; si falta uno, el otro ocupa todo", async () => {
            const env = setup();
            await load(env, ALTA, DUES);
            const section = (type: string) => query(env.el, `[data-testid='type-section-${type}']`);
            expect(section("CREDIT").className).toContain("lg:col-span-2");
            expect(section("DEBIT").className).not.toContain("lg:col-span-2");
            expect(section("CASH").className).not.toContain("lg:col-span-2");
            expect(section("DEBIT").parentElement?.className).toContain("lg:grid-cols-2");
            TestBed.resetTestingModule();
            const alone = setup();
            await load(alone, [NOMINA]);
            expect(query(alone.el, "[data-testid='type-section-DEBIT']").className).toContain("lg:col-span-2");
        });

        it("las filas entran escalonadas de corrido", async () => {
            const env = setup();
            await load(env, ALTA, DUES);
            const cards = [...env.el.querySelectorAll<HTMLElement>("zx-account-card")];
            expect(cards.map((card) => card.style.getPropertyValue("--zx-index"))).toEqual([
                "0",
                "1",
                "2",
                "3",
                "4",
                "5",
            ]);
        });

        it("muestra la insignia de pago solo en la tarjeta con deuda y fecha límite", async () => {
            const env = setup();
            await load(env, ALTA, DUES);
            const badges = (id: string) =>
                [...env.el.querySelectorAll("zx-account-card")]
                    .filter((card) => card.querySelector(`#zx-account-${id}`))
                    .map((card) => {
                        const badge = card.querySelector("[data-testid='due-badge']");
                        return badge === null ? null : spacedText(badge);
                    });
            expect(badges("ban")).toEqual(["Vence en 9 días"]);
            expect(badges("amex")).toEqual([null]);
            expect(env.el.querySelector("[data-testid='due-unavailable']")).toBeNull();
        });

        it("con /cuentas/cortes fallido ordena las tarjetas por deuda, avisa con role status y sin insignias", async () => {
            const env = setup();
            const small = creditAccount({ id: "small", name: "Alfa", balanceInCents: 1000 });
            const big = creditAccount({ id: "big", name: "Zeta", balanceInCents: 900_000 });
            await load(env, [small, big, NOMINA], "error");
            expect(env.names()).toEqual(["Zeta", "Alfa", "Nómina BBVA"]);
            const notice = query(env.el, "[data-testid='due-unavailable']");
            expect(notice.getAttribute("role")).toBe("status");
            expect(notice.textContent).toContain(
                "No pudimos cargar los vencimientos; las tarjetas se ordenan por deuda.",
            );
            expect(env.el.querySelector("[data-testid='due-badge']")).toBeNull();
        });

        it("el fallo de vencimientos sin tarjetas no muestra aviso", async () => {
            const env = setup();
            await load(env, [NOMINA, CASH], "error");
            expect(env.el.querySelector("[data-testid='due-unavailable']")).toBeNull();
            expect(env.sections()).toEqual(["Cuentas de débito 1 cuenta", "Efectivo en mano 1 cuenta"]);
        });

        it("una tarjeta sin corte configurado va al final de crédito", async () => {
            const env = setup();
            const sinCorte = creditAccount({ id: "sin", name: "Aaa sin corte", cutOffDay: null });
            await load(env, [sinCorte, VISA, AMEX], [DUES[0], DUES[2]]);
            expect(env.names()).toEqual(["Visa Oro", "Amex Gold", "Aaa sin corte"]);
        });

        it("eliminar conserva el orden de las demás y quita la sección que queda vacía", async () => {
            const env = setup();
            await load(env, ALTA, DUES);
            query(env.el, "button[aria-label='Eliminar Efectivo']").click();
            await settle(env.fixture);
            env.http.expectOne("/api/v1/accounts/cash").flush(null, { status: 204, statusText: "No Content" });
            await settle(env.fixture);
            expect(env.names()).toEqual(["Banorte Platino", "Visa Oro", "Amex Gold", "Ahorro viaje", "Nómina BBVA"]);
            expect(env.el.querySelector("[data-testid='type-section-CASH']")).toBeNull();
            env.http.expectNone(CUTOFFS_URL);
        });
    });

    describe("lector", () => {
        it("no ve «Nueva cuenta», «Editar» ni «Eliminar» y conserva «Detalle»", async () => {
            const env = setup("READER");
            await load(env, [A, B]);
            expect(env.text()).not.toContain("Nueva cuenta");
            expect(env.el.querySelector("a[aria-label^='Ver detalle']")).not.toBeNull();
            expect(env.el.querySelector("[aria-label^='Editar']")).toBeNull();
            expect(env.el.querySelector("[aria-label^='Eliminar']")).toBeNull();
            expect(env.names()).toHaveLength(2);
        });

        it("con lista vacía ve el texto sin acción", async () => {
            const env = setup("READER");
            await load(env, []);
            const empty = query(env.el, "[data-testid='accounts-empty']");
            expect(empty.textContent).toContain("Todavía no tienes cuentas");
            expect(empty.textContent).toContain("Cuando haya cuentas, aparecerán aquí.");
            expect(empty.querySelector("a")).toBeNull();
            expect(env.el.querySelector("[data-testid='new-account']")).toBeNull();
        });
    });

    describe("baja", () => {
        const remove = (env: ReturnType<typeof setup>, name: string) => {
            query(env.el, `button[aria-label='Eliminar ${name}']`).click();
        };

        it("cancelar no llama a la API y la tarjeta sigue", async () => {
            const env = setup("MEMBER", false);
            await load(env, [A, B]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            expect(env.confirm).toHaveBeenCalledExactlyOnceWith({
                title: '¿Eliminar "Nómina BBVA"?',
                message:
                    "Solo se pueden eliminar cuentas sin movimientos, sin compras a meses ni pagos recurrentes y con saldo en cero. Esta acción no se puede deshacer.",
                confirmLabel: "Eliminar cuenta",
                destructive: true,
                icon: "delete",
            });
            env.http.expectNone("/api/v1/accounts/a");
            expect(env.names()).toHaveLength(2);
        });

        it("204 retira la tarjeta, avisa «Cuenta eliminada.» y mueve el foco al encabezado de la lista", async () => {
            const env = setup();
            await load(env, [A, B]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            const req = env.http.expectOne("/api/v1/accounts/a");
            expect(req.request.method).toBe("DELETE");
            req.flush(null, { status: 204, statusText: "No Content" });
            await settle(env.fixture);
            expect(env.names()).toEqual(["Tarjeta Oro"]);
            expect(env.toasts.toasts().map((t) => [t.variant, t.message])).toEqual([["success", "Cuenta eliminada."]]);
            expect(document.activeElement).toBe(query(env.el, "#accounts-list-heading"));
        });

        it("retirar la última cuenta deja el estado vacío", async () => {
            const env = setup();
            await load(env, [A]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            env.http.expectOne("/api/v1/accounts/a").flush(null, { status: 204, statusText: "No Content" });
            await settle(env.fixture);
            expect(env.el.querySelector("[data-testid='accounts-empty']")).not.toBeNull();
        });

        it("409 muestra el aviso literal y la tarjeta sigue", async () => {
            const env = setup();
            await load(env, [A, B]);
            remove(env, "Tarjeta Oro");
            await settle(env.fixture);
            env.http
                .expectOne("/api/v1/accounts/b")
                .flush({ error: { code: "conflict", message: "x" } }, { status: 409, statusText: "Conflict" });
            await settle(env.fixture);
            expect(env.toasts.toasts().map((t) => [t.variant, t.message])).toEqual([
                [
                    "error",
                    "No se puede eliminar «Tarjeta Oro»: tiene movimientos, compras a meses, pagos recurrentes o saldo distinto de cero.",
                ],
            ]);
            expect(env.names()).toHaveLength(2);
        });

        it("404 informa «La cuenta ya no existe.» y retira la tarjeta", async () => {
            const env = setup();
            await load(env, [A, B]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            env.http
                .expectOne("/api/v1/accounts/a")
                .flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "Not Found" });
            await settle(env.fixture);
            expect(env.toasts.toasts().map((t) => t.message)).toEqual(["La cuenta ya no existe."]);
            expect(env.names()).toEqual(["Tarjeta Oro"]);
        });

        it("error de red muestra describeApiError y conserva la tarjeta", async () => {
            const env = setup();
            await load(env, [A]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            env.http.expectOne("/api/v1/accounts/a").error(new ProgressEvent("error"));
            await settle(env.fixture);
            expect(env.toasts.toasts().map((t) => [t.variant, t.message])).toEqual([
                ["error", "No hay conexión con el servidor. Revisa tu red."],
            ]);
            expect(env.names()).toEqual(["Nómina BBVA"]);
        });

        it("403 muestra «No tienes permiso para hacer esto.»", async () => {
            const env = setup();
            await load(env, [A]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            env.http
                .expectOne("/api/v1/accounts/a")
                .flush({ error: { code: "forbidden", message: "x" } }, { status: 403, statusText: "Forbidden" });
            await settle(env.fixture);
            expect(env.toasts.toasts().map((t) => t.message)).toEqual(["No tienes permiso para hacer esto."]);
        });
    });
});
