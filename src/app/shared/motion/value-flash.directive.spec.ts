import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { SeenValues, ValueFlashDirective } from "./value-flash.directive";

@Component({
    imports: [ValueFlashDirective],
    template: `<p [zxValueFlash]="value()" [zxValueFlashKey]="key()">{{ value() }}</p>`,
})
class HostComponent {
    readonly value = signal(100);
    readonly key = signal<string | undefined>(undefined);
}

function setup(key?: string, value = 100) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.value.set(value);
    fixture.componentInstance.key.set(key);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        host: fixture.componentInstance,
        flashing: () => query(el, "p").classList.contains("zx-value-flash"),
        p: query(el, "p"),
    };
}

describe("ValueFlashDirective", () => {
    it("no resalta en la primera carga", () => {
        expect(setup().flashing()).toBe(false);
    });

    it("resalta cuando el valor cambia y deja de resaltar al terminar la animación", () => {
        const { fixture, host, flashing, p } = setup();
        host.value.set(250);
        fixture.detectChanges();
        expect(flashing()).toBe(true);
        p.dispatchEvent(new Event("animationend"));
        expect(flashing()).toBe(false);
    });

    it("no resalta si el valor se reasigna igual", () => {
        const { fixture, host, flashing } = setup();
        host.value.set(100);
        fixture.detectChanges();
        expect(flashing()).toBe(false);
    });

    it("con clave, una pantalla nueva resalta si el valor difiere del visto antes", () => {
        TestBed.inject(SeenValues).remember("a:balance", 100);
        expect(setup("a:balance", 80).flashing()).toBe(true);
    });

    it("con clave y el mismo valor visto antes no resalta, y sin recuerdo previo tampoco", () => {
        TestBed.inject(SeenValues).remember("a:balance", 100);
        expect(setup("a:balance", 100).flashing()).toBe(false);
        expect(setup("b:balance", 100).flashing()).toBe(false);
    });

    it("con clave recuerda el último valor visto", () => {
        const { fixture, host } = setup("c:balance");
        host.value.set(5);
        fixture.detectChanges();
        expect(TestBed.inject(SeenValues).get("c:balance")).toBe(5);
    });
});
