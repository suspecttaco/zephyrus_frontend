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
    it("débito: nombre, «Saldo disponible» y el saldo en pesos, sin barra ni etiqueta de tipo", () => {
        const { el, text } = setup();
        expect(query(el, "h3").textContent.trim()).toBe("Nómina BBVA");
        expect(text()).toContain("$18,450.00");
        expect(text()).toContain("Saldo disponible");
        expect(el.querySelector("zx-progress-bar")).toBeNull();
        expect(el.querySelector("zx-badge")).toBeNull();
    });

    it("efectivo con su saldo", () => {
        const { text } = setup(account({ type: "CASH", name: "Cartera", balanceInCents: 50_000 }));
        expect(text()).toContain("Cartera");
        expect(text()).toContain("$500.00");
        expect(text()).toContain("Saldo disponible");
    });

    it("débito negativo se pinta de error y positivo de éxito", () => {
        expect(query(setup().el, "[data-testid='account-amount']").className).toContain("text-success");
        TestBed.resetTestingModule();
        expect(
            query(setup(account({ balanceInCents: -500 })).el, "[data-testid='account-amount']").className,
        ).toContain("text-error");
    });

    it("crédito: la columna del importe tiene ancho fijo para que una deuda enorme no mueva la barra", () => {
        const v = setup(creditAccount({ creditLimitInCents: 200_000_000 }));
        const grid = v.el.querySelector("article")?.className ?? "";
        expect(grid).toContain("lg:grid-cols-12");
        const spans = [...v.el.querySelectorAll("article [class*='lg:col-span-']")].map(
            (el) => /lg:col-span-(\d+)/.exec(el.className)?.[1],
        );
        expect(spans).toEqual(["4", "2", "4", "2"]);
    });

    it("crédito: la barra de uso mide 8 px de alto como la lista del diseño", () => {
        const v = setup(creditAccount());
        const track = query(v.el, "[role='progressbar']");
        expect(track.classList.contains("h-2")).toBe(true);
        expect(track.querySelector(".rounded-full")).not.toBeNull();
    });

    it("crédito: deuda cargada, barra con 31 %, límite y «Corte día 18 · Disponible $27,700.00»", () => {
        const { el, text } = setup(creditAccount());
        expect(text()).toContain("$12,300.00");
        expect(text()).toContain("Deuda cargada");
        expect(text()).toContain("Uso del límite (31 %)");
        expect(text()).toContain("$40,000.00");
        expect(text()).toContain("Corte día 18 · Disponible $27,700.00");
        const bar = query(el, "[role='progressbar']");
        expect(bar.getAttribute("aria-valuenow")).toBe("31");
        expect(bar.getAttribute("aria-label")).toBe("Uso del límite");
        expect(query(el, "[data-testid='account-amount']").className).toContain("text-error");
    });

    it("crédito al 92 % del límite avisa con el color de aviso en el texto y en la barra", () => {
        const { el } = setup(
            creditAccount({
                balanceInCents: 1_840_000,
                availableCreditInCents: 160_000,
                creditLimitInCents: 2_000_000,
            }),
        );
        const label = [...el.querySelectorAll("span")].find((span) =>
            span.textContent.includes("Uso del límite (92 %)"),
        );
        expect(label?.className).toContain("text-warning");
        expect(query(el, "[role='progressbar'] > div").className).toContain("bg-warning");
    });

    it("crédito al 100 % marca la barra como excedida", () => {
        const { el } = setup(creditAccount({ balanceInCents: 4_000_000, availableCreditInCents: 0 }));
        expect(query(el, "[role='progressbar']").className).toContain("bg-error-container");
    });

    it("crédito con saldo negativo muestra «Saldo a favor» con el importe positivo", () => {
        const { text, el } = setup(creditAccount({ balanceInCents: -25_000, availableCreditInCents: 4_025_000 }));
        expect(text()).toContain("Saldo a favor");
        expect(text()).toContain("$250.00");
        expect(text()).not.toContain("-$250.00");
        expect(text()).not.toContain("Deuda cargada");
        expect(query(el, "[data-testid='account-amount']").className).toContain("text-success");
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
        expect(query(el, "[data-testid='account-amount']").className).toContain("text-on-surface");
    });

    it("el título lleva id estable y tabindex -1 para recibir el foco tras guardar", () => {
        const { el } = setup();
        const title = query(el, "h3");
        expect(title.id).toBe(`zx-account-${ID}`);
        expect(title.getAttribute("tabindex")).toBe("-1");
        expect(query(el, "article").getAttribute("aria-labelledby")).toBe(title.id);
    });

    describe("acciones", () => {
        it("«Detalle» enlaza a /cuentas/:id con nombre accesible «Ver detalle de {nombre}»", () => {
            const { el } = setup();
            const detail = query(el, "a[aria-label='Ver detalle de Nómina BBVA']");
            expect(detail.getAttribute("href")).toBe(`/cuentas/${ID}`);
            expect(detail.textContent.trim()).toBe("Detalle");
        });

        it("«Editar» abre el modal auxiliar sobre la vista actual y conserva la query", () => {
            const { el } = setup();
            const edit = query(el, "a[aria-label='Editar Nómina BBVA']");
            expect(edit.getAttribute("href")).toBe(`/(modal:cuenta/${ID}/editar)`);
        });

        it("«Eliminar» emite la cuenta", () => {
            const { el, host } = setup();
            query(el, "button[aria-label='Eliminar Nómina BBVA']").click();
            expect(host.removed.map((item) => item.id)).toEqual([ID]);
        });

        it("sin permiso de escritura no hay «Editar» ni «Eliminar» pero sí «Detalle»", () => {
            const { el } = setup(account(), false);
            expect(el.querySelector("[aria-label^='Editar']")).toBeNull();
            expect(el.querySelector("[aria-label^='Eliminar']")).toBeNull();
            expect(query(el, "a[aria-label^='Ver detalle']")).toBeTruthy();
        });

        it("los iconos de editar y eliminar miden 44 px en móvil y 36 px desde md, como el mockup, y el enlace de texto al menos 44 px de alto", () => {
            const { el } = setup();
            for (const selector of ["a[aria-label^='Editar']", "button[aria-label^='Eliminar']"]) {
                const control = query(el, selector);
                expect(control.classList.contains("h-11")).toBe(true);
                expect(control.classList.contains("w-11")).toBe(true);
                expect(control.classList.contains("md:h-9")).toBe(true);
                expect(control.classList.contains("md:w-9")).toBe(true);
            }
            expect(query(el, "a[aria-label^='Ver detalle']").classList.contains("min-h-11")).toBe(true);
        });
    });

    describe("enlaces de la fila de crédito", () => {
        const cutoffs = (el: HTMLElement) =>
            el.querySelector<HTMLAnchorElement>("[data-testid='account-cutoffs-link']");
        const pay = (el: HTMLElement) => el.querySelector("[data-testid='account-pay-link']");

        it("crédito con deuda: «Cortes» y «Detalle», sin «Pagar»", () => {
            const { el } = setup(creditAccount({ id: ID }));
            expect(pay(el)).toBeNull();
            expect(cutoffs(el)?.getAttribute("href")).toBe(`/cortes/${ID}`);
            expect(cutoffs(el)?.textContent.trim()).toBe("Cortes");
            expect(query(el, "a[aria-label^='Ver detalle']").textContent.trim()).toBe("Detalle");
        });

        it("«Cortes» y «Detalle» de crédito no llevan relleno lateral; el «Detalle» de débito sí", () => {
            const { el } = setup(creditAccount({ id: ID }));
            expect(query(el, "[data-testid='account-cutoffs-link']").classList.contains("px-gutter-xs")).toBe(false);
            expect(query(el, "a[aria-label^='Ver detalle']").classList.contains("px-gutter-xs")).toBe(false);
            TestBed.resetTestingModule();
            expect(query(setup().el, "a[aria-label^='Ver detalle']").classList.contains("px-gutter-xs")).toBe(true);
        });

        it("la celda de acciones es una sola fila sin envolver, con los dos iconos juntos", () => {
            const { el } = setup(creditAccount({ id: ID }));
            const cell = query(el, "[data-testid='account-actions']");
            expect(cell.classList.contains("flex")).toBe(true);
            expect(cell.classList.contains("flex-wrap")).toBe(false);
            expect(cell.children).toHaveLength(2);
            expect(cell.querySelectorAll("a, button")).toHaveLength(4);
        });

        it("débito y efectivo: Detalle, editar y eliminar en una sola fila sin envolver", () => {
            const { el } = setup(account());
            const cell = query(el, "[data-testid='account-actions']");
            expect(cell.classList.contains("flex-wrap")).toBe(false);
            expect(cell.classList.contains("flex-col")).toBe(false);
            expect(cell.querySelectorAll("a, button")).toHaveLength(3);
        });

        it("crédito sin deuda: «Cortes» al ciclo con nombre accesible", () => {
            const { el } = setup(creditAccount({ id: ID, balanceInCents: 0, availableCreditInCents: 4_000_000 }));
            expect(pay(el)).toBeNull();
            expect(cutoffs(el)?.getAttribute("href")).toBe(`/cortes/${ID}`);
            expect(cutoffs(el)?.textContent.trim()).toBe("Cortes");
            expect(cutoffs(el)?.getAttribute("aria-label")).toBe("Ver cortes de Tarjeta Oro");
        });

        it("un lector con deuda también ve «Cortes»", () => {
            const { el } = setup(creditAccount(), false);
            expect(cutoffs(el)).not.toBeNull();
        });

        it("una tarjeta sin día de corte enlaza a la lista /cortes", () => {
            const { el } = setup(creditAccount({ cutOffDay: null, balanceInCents: 0 }));
            expect(cutoffs(el)?.getAttribute("href")).toBe("/cortes");
        });

        it("débito y efectivo no ofrecen ninguno de los dos", () => {
            const { el } = setup(account());
            expect(pay(el)).toBeNull();
            expect(cutoffs(el)).toBeNull();
            TestBed.resetTestingModule();
            const cash = setup(account({ type: "CASH" }));
            expect(pay(cash.el)).toBeNull();
            expect(cutoffs(cash.el)).toBeNull();
        });
    });

    describe("insignia de vencimiento", () => {
        const DUE: DueBadge = { text: "Vence en 2 días", tone: "warning", icon: "notifications_active" };

        it("una tarjeta con vencimiento muestra el texto en una píldora sin icono, label-sm y tono de aviso", () => {
            const { el } = setup(creditAccount(), true, DUE);
            const badge = query(el, "[data-testid='due-badge']");
            expect(badge.classList.contains("zx-content-in")).toBe(true);
            expect(badge.textContent.trim()).toBe("Vence en 2 días");
            expect(badge.classList.contains("text-label-sm")).toBe(true);
            expect(badge.classList.contains("bg-warning-container")).toBe(true);
            expect(badge.querySelector("[aria-hidden='true']")).toBeNull();
        });

        it("sin tono de aviso la píldora es la neutra del mockup", () => {
            const { el } = setup(creditAccount(), true, { ...DUE, tone: "neutral" });
            const badge = query(el, "[data-testid='due-badge']");
            expect(badge.classList.contains("bg-surface-container")).toBe(true);
            expect(badge.classList.contains("text-on-surface-variant")).toBe(true);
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
            expect(text()).not.toContain("Pagar");
            expect(text()).toContain("Detalle");
            expect(el.querySelector("a[aria-label='Editar Tarjeta Oro']")).not.toBeNull();
            expect(el.querySelector("button[aria-label='Eliminar Tarjeta Oro']")).not.toBeNull();
        });
    });

    describe("fila de débito y efectivo", () => {
        it.each([
            ["débito", account()],
            ["efectivo", account({ type: "CASH", name: "Cartera" })],
        ])("%s: editar y eliminar se ocultan bajo 768 px; «Detalle» queda siempre", (_name, data) => {
            const { el } = setup(data);
            const icons = query(el, "[data-testid='account-icon-actions']");
            expect(icons.classList.contains("max-md:hidden")).toBe(true);
            expect(icons.querySelectorAll("a, button")).toHaveLength(2);
            expect(
                query(el, "a[aria-label^='Ver detalle']").closest("[data-testid='account-icon-actions']"),
            ).toBeNull();
        });

        it("el crédito conserva editar y eliminar en móvil, como cuentas_m_vil", () => {
            const { el } = setup(creditAccount({ id: ID }));
            expect(el.querySelector("[data-testid='account-icon-actions']")).toBeNull();
            expect(query(el, "[data-testid='account-actions']").querySelectorAll("a, button")).toHaveLength(4);
        });

        it.each([
            ["débito", account()],
            ["efectivo", account({ type: "CASH", name: "Cartera" })],
        ])("%s: fila compacta con nombre, leyenda, importe y las tres acciones", (_name, data) => {
            const { el } = setup(data);
            const article = query(el, "article");
            expect(article.className).toContain("justify-between");
            expect(article.className).not.toContain("lg:grid");
            expect([...el.querySelectorAll("a, button")].map((control) => control.getAttribute("aria-label"))).toEqual([
                `Ver detalle de ${data.name}`,
                `Editar ${data.name}`,
                `Eliminar ${data.name}`,
            ]);
        });
    });
});
