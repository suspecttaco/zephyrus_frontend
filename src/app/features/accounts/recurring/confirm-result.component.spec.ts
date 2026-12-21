import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import { ConfirmResultComponent } from "./confirm-result.component";
import { confirmation, DEBITO_ID, INTERNET_ID, posting, VISA_ID } from "./recurring-fixtures";
import { resultFromConfirmation, type ConfirmResultView } from "./recurring-model";
import type { ConfirmOrigin } from "./recurring-params";
import { MX, settle, TODAY_NOW } from "./recurring-testing";

const VISA = creditAccount({ id: VISA_ID, name: "Visa" });
const NOMINA = account({ id: DEBITO_ID, name: "Nómina" });

async function setup(
    result: ConfirmResultView,
    options: { account?: Account | null; canWrite?: boolean; origin?: ConfirmOrigin | null } = {},
) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: NOW, useValue: () => TODAY_NOW },
            { provide: TIME_ZONE, useValue: MX },
        ],
    });
    const fixture = TestBed.createComponent(ConfirmResultComponent);
    fixture.componentRef.setInput("result", result);
    fixture.componentRef.setInput("paymentId", INTERNET_ID);
    fixture.componentRef.setInput("account", options.account === undefined ? VISA : options.account);
    fixture.componentRef.setInput("canWrite", options.canWrite ?? true);
    fixture.componentRef.setInput("origin", options.origin ?? null);
    document.body.append(fixture.nativeElement as HTMLElement);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        text: () => spacedText(el),
        link: (name: string) => [...el.querySelectorAll("a")].find((a) => spacedText(a) === name),
        button: (name: string) => [...el.querySelectorAll("button")].find((b) => spacedText(b) === name),
    };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("ConfirmResultComponent", () => {
    it("el caso real: en proceso, corte del 15 ene, límite del 4 feb y aviso de ciclo siguiente", async () => {
        const v = await setup(resultFromConfirmation(confirmation(), "2026-12-12"));
        expect(spacedText(query(v.el, "h2"))).toBe("Pago confirmado");
        expect(v.text()).toContain("$599.00");
        expect(v.text()).toContain("En proceso");
        expect(v.text()).toContain("Pagaste el 12 dic 2026");
        expect(query(v.el, "[data-testid='posted-line']").textContent.trim()).toBe("Se asienta el 16 dic 2026");
        const cycle = spacedText(query(v.el, "[data-testid='cycle-block']"));
        expect(cycle).toContain("Contará en el corte del 15 ene 2027");
        expect(cycle).toContain("Fecha límite de pago: 4 feb 2027");
        expect(query(v.el, "[data-testid='shift-notice']").textContent.trim()).toBe(
            "Con la fecha en que pagaste habría contado en el corte del 15 dic 2026; como el banco lo asienta después, pasa al ciclo siguiente.",
        );
        expect(v.text()).toContain("Si tu banco ya lo asentó antes, corrige la fecha de asiento.");
    });

    it("el título recibe el foco al aparecer", async () => {
        const v = await setup(resultFromConfirmation(confirmation(), "2026-12-12"));
        expect(document.activeElement).toBe(query(v.el, "#confirm-result-title"));
    });

    it("sin demora no hay aviso y aparece «Asentado» con las cifras de crédito disponible", async () => {
        const result = resultFromConfirmation(
            confirmation({
                posting: posting({
                    status: "POSTED",
                    postedDate: "2026-12-12",
                    statement: {
                        cutOffDate: "2026-12-15",
                        paymentDueDate: null,
                        paidDateCutOffDate: "2026-12-15",
                        shiftedToNextCycle: false,
                    },
                }),
            }),
            "2026-12-12",
        );
        const v = await setup(result);
        expect(v.text()).toContain("Asentado");
        expect(v.el.querySelector("[data-testid='shift-notice']")).toBeNull();
        expect(v.text()).not.toContain("Fecha límite de pago");
        expect(query(v.el, "[data-testid='result-figure']").textContent.trim()).toBe("$19,401.00");
        expect(v.text()).toContain("Visa · Crédito · Crédito disponible ahora:");
        expect(v.button("Corregir asiento")).toBeDefined();
    });

    it("débito sin ciclo: no hay bloque de corte ni «Ver ciclo» y muestra el saldo", async () => {
        const result = resultFromConfirmation(
            confirmation({
                posting: posting({ status: "POSTED", postedDate: "2026-12-12", statement: null }),
                account: { accountId: DEBITO_ID, balanceInCents: 41_000, availableCreditInCents: null },
            }),
            "2026-12-12",
        );
        const v = await setup(result, { account: NOMINA });
        expect(v.el.querySelector("[data-testid='cycle-block']")).toBeNull();
        expect(v.link("Ver ciclo")).toBeUndefined();
        expect(query(v.el, "[data-testid='result-figure']").textContent.trim()).toBe("$410.00");
        expect(v.text()).toContain("Saldo ahora:");
    });

    it("recuperado tras un error muestra el aviso y, sin cifras, no inventa saldo", async () => {
        const v = await setup({
            ...resultFromConfirmation(confirmation(), "2026-12-12"),
            recovered: true,
            figures: null,
        });
        expect(v.text()).toContain("Tu pago sí se confirmó");
        expect(v.el.querySelector("[data-testid='result-figure']")).toBeNull();
    });

    it("sin cuenta cargada dice «Cuenta no disponible»", async () => {
        const v = await setup(resultFromConfirmation(confirmation(), "2026-12-12"), { account: null });
        expect(v.text()).toContain("Cuenta no disponible");
    });

    it("«Ver ciclo» enlaza a la tarjeta con ?corte= y los otros enlaces dependen del origen", async () => {
        const v = await setup(resultFromConfirmation(confirmation(), "2026-12-12"), { origin: "inicio" });
        expect(v.link("Ver ciclo")?.getAttribute("href")).toBe(`/cuentas/${VISA_ID}?corte=2027-01-15`);
        expect(v.link("Ver el pago")?.getAttribute("href")).toBe(`/pagos-recurrentes/${INTERNET_ID}`);
        expect(v.link("Volver")?.getAttribute("href")).toBe("/");
    });

    it("un lector no ve «Corregir asiento»", async () => {
        const v = await setup(resultFromConfirmation(confirmation(), "2026-12-12"), { canWrite: false });
        expect(v.text()).not.toContain("Corregir asiento");
    });

    it("«Corregir asiento» del aviso abre el formulario de corrección con la fecha actual", async () => {
        const v = await setup(resultFromConfirmation(confirmation(), "2026-12-12"));
        v.button("Corregir asiento")?.click();
        await settle(v.fixture);
        expect(v.button("Corregir asiento")?.getAttribute("aria-expanded")).toBe("true");
        expect((query(v.el, "zx-posting-fix input") as HTMLInputElement).value).toBe("2026-12-16");
    });
});
