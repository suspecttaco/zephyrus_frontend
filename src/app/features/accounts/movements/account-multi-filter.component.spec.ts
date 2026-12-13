import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { AccountMultiFilterComponent, type AccountOption } from "./account-multi-filter.component";

@Component({
    imports: [AccountMultiFilterComponent],
    template: `<zx-account-multi-filter
        [accounts]="accounts()"
        [selected]="selected()"
        (selectedChange)="onChange($event)"
    />`,
})
class HostComponent {
    readonly accounts = signal<AccountOption[]>([]);
    readonly selected = signal<readonly string[]>([]);
    readonly emitted: (readonly string[])[] = [];

    onChange(ids: readonly string[]) {
        this.emitted.push(ids);
        this.selected.set(ids);
    }
}

const accountsOf = (count: number): AccountOption[] =>
    Array.from({ length: count }, (_, i) => ({ id: `id-${String(i)}`, name: `Cuenta ${String(i)}` }));

function setup(count: number, selected: string[] = []) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.accounts.set(accountsOf(count));
    fixture.componentInstance.selected.set(selected);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const boxes = () => [...el.querySelectorAll<HTMLInputElement>("input[type='checkbox']")];
    return {
        fixture,
        host: fixture.componentInstance,
        el,
        boxes,
        click(index: number) {
            boxes()[index].click();
            fixture.detectChanges();
        },
    };
}

describe("AccountMultiFilterComponent", () => {
    it("es un grupo con nombre «Cuentas» y una casilla por cuenta con 44 px", () => {
        const v = setup(3);
        const group = query(v.el, "[role='group']");
        expect(v.el.querySelector(`#${group.getAttribute("aria-labelledby") ?? ""}`)?.textContent.trim()).toBe(
            "Cuentas",
        );
        expect(v.boxes()).toHaveLength(3);
        for (const label of v.el.querySelectorAll("label")) {
            expect(label.classList.contains("min-h-11")).toBe(true);
        }
    });

    it("con pocas cuentas y sin selección todas aparecen marcadas", () => {
        const v = setup(3);
        expect(v.boxes().map((box) => box.checked)).toEqual([true, true, true]);
    });

    it("desmarcar una emite la selección parcial con las demás", () => {
        const v = setup(3);
        v.click(1);
        expect(v.host.emitted.at(-1)).toEqual(["id-0", "id-2"]);
        expect(v.boxes().map((box) => box.checked)).toEqual([true, false, true]);
    });

    it("marcar todas equivale a ninguna: emite una lista vacía", () => {
        const v = setup(3, ["id-0", "id-2"]);
        v.click(1);
        expect(v.host.emitted.at(-1)).toEqual([]);
        expect(v.boxes().every((box) => box.checked)).toBe(true);
    });

    it("una selección parcial marca solo las elegidas", () => {
        const v = setup(3, ["id-1"]);
        expect(v.boxes().map((box) => box.checked)).toEqual([false, true, false]);
    });

    it("con más de 20 cuentas parte de ninguna marcada y avisa que sin selección se ven todas", () => {
        const v = setup(25);
        expect(v.boxes().every((box) => !box.checked)).toBe(true);
        expect(v.el.textContent).toContain("Sin selección se muestran todas las cuentas.");
    });

    it("con 21 cuentas, al marcar 20 las demás se deshabilitan con «Puedes elegir hasta 20 cuentas»", () => {
        const twenty = accountsOf(20).map((account) => account.id);
        const v = setup(21, twenty);
        const boxes = v.boxes();
        expect(boxes.slice(0, 20).every((box) => box.checked && !box.disabled)).toBe(true);
        expect(boxes[20].disabled).toBe(true);
        expect(v.el.querySelector("[role='status']")?.textContent.trim()).toBe("Puedes elegir hasta 20 cuentas");
    });

    it("al marcar la vigésima cuenta aparece el aviso y se bloquean las restantes", () => {
        const nineteen = accountsOf(19).map((account) => account.id);
        const v = setup(25, nineteen);
        expect(v.el.querySelector("[role='status']")).toBeNull();
        v.click(19);
        expect(v.host.emitted.at(-1)).toHaveLength(20);
        expect(v.boxes()[24].disabled).toBe(true);
        expect(v.el.querySelector("[role='status']")?.textContent.trim()).toBe("Puedes elegir hasta 20 cuentas");
    });

    it("quitar una de las 20 libera las demás", () => {
        const twenty = accountsOf(20).map((account) => account.id);
        const v = setup(25, twenty);
        v.click(0);
        expect(v.boxes()[24].disabled).toBe(false);
        expect(v.el.querySelector("[role='status']")).toBeNull();
    });
});
