import { Component, computed, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { HeaderRefresh } from "@app/shared";
import { HeaderRefreshComponent } from "./header-refresh.component";

@Component({ imports: [HeaderRefreshComponent], template: `<zx-header-refresh />` })
class HostComponent {}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const refresh = TestBed.inject(HeaderRefresh);
    const busy = signal(false);
    const run = vi.fn();
    const connect = () =>
        refresh.connect({ run, busy, label: computed(() => (busy() ? "Actualizando…" : "Actualizar")) });
    return { fixture, refresh, busy, run, connect, root: fixture.nativeElement as HTMLElement };
}

describe("HeaderRefreshComponent y HeaderRefresh", () => {
    it("sin vista conectada no pinta el botón", () => {
        const { root } = setup();
        expect(root.querySelector("button")).toBeNull();
    });

    it("conectada una vista pinta un botón de 44 px con su etiqueta y ejecuta su acción al pulsar", () => {
        const { fixture, root, connect, run } = setup();
        connect();
        fixture.detectChanges();
        const button = root.querySelector("button");
        expect(button?.getAttribute("aria-label")).toBe("Actualizar");
        expect(button?.classList.contains("h-11")).toBe(true);
        expect(button?.classList.contains("w-11")).toBe(true);
        expect(button?.getAttribute("aria-disabled")).toBeNull();
        button?.click();
        expect(run).toHaveBeenCalledTimes(1);
    });

    it("ocupado: nombre «Actualizando…», aria-disabled, aria-busy e icono girando", () => {
        const { fixture, root, connect, busy } = setup();
        connect();
        busy.set(true);
        fixture.detectChanges();
        const button = root.querySelector("button");
        expect(button?.getAttribute("aria-label")).toBe("Actualizando…");
        expect(button?.getAttribute("aria-disabled")).toBe("true");
        expect(button?.getAttribute("aria-busy")).toBe("true");
        expect(button?.querySelector(".animate-spin")).not.toBeNull();
    });

    it("al desconectar la vista el botón desaparece y desconectar una acción vieja no quita la nueva", () => {
        const { fixture, root, connect, refresh } = setup();
        const first = connect();
        const second = refresh.connect({ run: vi.fn(), busy: signal(false), label: signal("Otra") });
        first();
        fixture.detectChanges();
        expect(root.querySelector("button")?.getAttribute("aria-label")).toBe("Otra");
        second();
        fixture.detectChanges();
        expect(root.querySelector("button")).toBeNull();
        expect(refresh.available()).toBe(false);
    });
});
