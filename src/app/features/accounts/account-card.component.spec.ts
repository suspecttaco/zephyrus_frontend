import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query } from "@app/testing/dom";
import { account, creditAccount, ID } from "./account-fixtures";
import type { Account } from "./account-model";
import { AccountCardComponent } from "./account-card.component";

@Component({
    imports: [AccountCardComponent],
    template: `<zx-account-card [account]="data()" [canWrite]="canWrite()" (remove)="removed.push($event)" />`,
})
class HostComponent {
    readonly data = signal<Account>(account());
    readonly canWrite = signal(true);
    readonly removed: Account[] = [];
}

function setup(data: Account = account(), canWrite = true) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.data.set(data);
    fixture.componentInstance.canWrite.set(canWrite);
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
});
