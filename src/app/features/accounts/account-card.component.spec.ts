import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query } from "@app/testing/dom";
import { account, creditAccount, ID } from "./account-fixtures";
import type { Account, DueBadge } from "./account-model";
import { AccountCardComponent } from "./account-card.component";

@Component({
    imports: [AccountCardComponent],
    template: `<zx-account-card
        [account]="data()"
        [canWrite]="canWrite()"
        [due]="due()"
        (remove)="removed.push($event)"
    />`,
})
class HostComponent {
    readonly data = signal<Account>(account());
    readonly canWrite = signal(true);
    readonly due = signal<DueBadge | null>(null);
    readonly removed: Account[] = [];
}

function setup(data: Account = account(), canWrite = true, due: DueBadge | null = null) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.data.set(data);
    fixture.componentInstance.canWrite.set(canWrite);
    fixture.componentInstance.due.set(due);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, el, text: () => el.textContent.replace(/\s+/g, " ") };
}

describe("AccountCardComponent", () => {
    it("débito: etiqueta, nombre, saldo en pesos y leyenda «Saldo disponible»", () => {
        const { el, text } = setup();
        expect(text()).toContain("Débito");
        expect(query(el, "h3").textContent.trim()).toBe("Nómina BBVA");
        expect(text()).toContain("$18,450.00");
        expect(text()).toContain("Saldo disponible");
        expect(el.querySelector("zx-progress-bar")).toBeNull();
    });

    it("efectivo: etiqueta «Efectivo» con su saldo", () => {
        const { text } = setup(account({ type: "CASH", name: "Cartera", balanceInCents: 50_000 }));
        expect(text()).toContain("Efectivo");
        expect(text()).toContain("$500.00");
        expect(text()).toContain("Saldo disponible");
    });

    it("crédito: deuda cargada, barra con 31 %, límite y «Corte día 18 · Disponible $27,700.00»", () => {
        const { el, text } = setup(creditAccount());
        expect(text()).toContain("Crédito");
        expect(text()).toContain("$12,300.00");
        expect(text()).toContain("Deuda cargada");
        expect(text()).toContain("Uso del límite (31 %)");
        expect(text()).toContain("$40,000.00");
        expect(text()).toContain("Corte día 18 · Disponible $27,700.00");
        const bar = query(el, "[role='progressbar']");
        expect(bar.getAttribute("aria-valuenow")).toBe("31");
        expect(bar.getAttribute("aria-label")).toBe("Uso del límite");
    });

    it("crédito con saldo negativo muestra «Saldo a favor» con el importe positivo", () => {
        const { text } = setup(creditAccount({ balanceInCents: -25_000, availableCreditInCents: 4_025_000 }));
        expect(text()).toContain("Saldo a favor");
        expect(text()).toContain("$250.00");
        expect(text()).not.toContain("-$250.00");
        expect(text()).not.toContain("Deuda cargada");
    });

    it("crédito sin día de corte omite «Corte día»", () => {
        const { text } = setup(creditAccount({ cutOffDay: null }));
        expect(text()).toContain("Disponible $27,700.00");
        expect(text()).not.toContain("Corte día");
    });

    it("crédito sin deuda ni uso: 0 % y $0.00", () => {
        const { el, text } = setup(creditAccount({ balanceInCents: 0, availableCreditInCents: 4_000_000 }));
        expect(text()).toContain("$0.00");
        expect(query(el, "[role='progressbar']").getAttribute("aria-valuenow")).toBe("0");
    });

    it("las acciones llevan el nombre de la cuenta y el detalle enlaza a /cuentas/:id", () => {
        const { el } = setup();
        const edit = query(el, "a[aria-label='Editar Nómina BBVA']");
        expect(edit.getAttribute("href")).toBe(`/cuentas/${ID}/editar`);
        expect(query(el, "button[aria-label='Eliminar Nómina BBVA']")).toBeTruthy();
        const detail = [...el.querySelectorAll("a")].find((link) => link.textContent.includes("Ver detalle"));
        expect(detail?.getAttribute("href")).toBe(`/cuentas/${ID}`);
    });

    it("«Eliminar» emite la cuenta", () => {
        const { el, host } = setup();
        query(el, "button[aria-label='Eliminar Nómina BBVA']").click();
        expect(host.removed.map((item) => item.id)).toEqual([ID]);
    });

    it("sin permiso de escritura no hay «Editar» ni «Eliminar» pero sí «Ver detalle»", () => {
        const { el, text } = setup(account(), false);
        expect(el.querySelector("[aria-label^='Editar']")).toBeNull();
        expect(el.querySelector("[aria-label^='Eliminar']")).toBeNull();
        expect(text()).toContain("Ver detalle");
    });

    it("los botones de icono miden 44 px (h-11 w-11)", () => {
        const { el } = setup();
        const button = query(el, "button[aria-label^='Eliminar']");
        expect(button.classList.contains("h-11")).toBe(true);
        expect(button.classList.contains("w-11")).toBe(true);
    });

    describe("enlace a cortes y pagos", () => {
        const link = (el: HTMLElement) => el.querySelector<HTMLAnchorElement>("[data-testid='account-cutoffs-link']");

        it("una tarjeta con día de corte enlaza «Cortes y pagos» al ciclo con nombre accesible", () => {
            const { el } = setup(creditAccount({ id: ID }));
            expect(link(el)?.getAttribute("href")).toBe(`/cortes/${ID}`);
            expect(link(el)?.textContent.replace(/\s+/g, " ").trim()).toBe("Cortes y pagos de Tarjeta Oro");
        });

        it("una tarjeta sin día de corte enlaza a la lista /cortes", () => {
            const { el } = setup(creditAccount({ cutOffDay: null }));
            expect(link(el)?.getAttribute("href")).toBe("/cortes");
        });

        it("débito y efectivo no ofrecen el enlace", () => {
            expect(link(setup(account()).el)).toBeNull();
            TestBed.resetTestingModule();
            expect(link(setup(account({ type: "CASH" })).el)).toBeNull();
        });

        it("un lector también ve el enlace", () => {
            expect(link(setup(creditAccount(), false).el)).not.toBeNull();
        });
    });

    describe("insignia de vencimiento", () => {
        const DUE: DueBadge = { text: "Pago vence en 2 días", tone: "warning", icon: "notifications_active" };

        it("una tarjeta con vencimiento muestra la insignia con icono, texto y tono de aviso", () => {
            const { el } = setup(creditAccount(), true, DUE);
            const wrap = query(el, "[data-testid='due-badge']");
            expect(wrap.classList.contains("zx-content-in")).toBe(true);
            const badge = query(wrap, "zx-badge");
            expect(badge.textContent).toContain("Pago vence en 2 días");
            expect(badge.classList.contains("bg-warning-container")).toBe(true);
            expect(badge.querySelector("[aria-hidden='true']")?.textContent).toBe("notifications_active");
        });

        it("sin vencimiento no hay insignia", () => {
            expect(setup(creditAccount()).el.querySelector("[data-testid='due-badge']")).toBeNull();
        });

        it("la insignia no sustituye ninguna cifra ni acción de la tarjeta", () => {
            const { el, text } = setup(creditAccount({ id: ID }), true, DUE);
            for (const expected of [
                "Tarjeta Oro",
                "$12,300.00",
                "Deuda cargada",
                "Uso del límite (31 %)",
                "$40,000.00",
            ]) {
                expect(text()).toContain(expected);
            }
            expect(text()).toContain("Corte día 18 · Disponible $27,700.00");
            expect(text()).toContain("Cortes y pagos");
            expect(text()).toContain("Ver detalle");
            expect(el.querySelector("a[aria-label='Editar Tarjeta Oro']")).not.toBeNull();
            expect(el.querySelector("button[aria-label='Eliminar Tarjeta Oro']")).not.toBeNull();
        });
    });

    describe("tarjeta compacta de débito y efectivo", () => {
        it.each([
            ["débito", account()],
            ["efectivo", account({ type: "CASH", name: "Cartera" })],
        ])("%s: sin altura de relleno y el pie con una sola acción", (_name, data) => {
            const { el } = setup(data);
            const article = query(el, "article");
            expect(article.classList.contains("justify-between")).toBe(false);
            expect(article.classList.contains("h-full")).toBe(true);
            const footer = query(el, "footer");
            expect(footer.classList.contains("justify-end")).toBe(true);
            expect(footer.classList.contains("mt-auto")).toBe(true);
            expect(
                [...footer.querySelectorAll("a")].map((link) => link.textContent.replace(/\s+/g, " ").trim()),
            ).toEqual(["Ver detalle de " + data.name]);
        });
    });
});
