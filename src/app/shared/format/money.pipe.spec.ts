import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { setFormat } from "./format-settings";
import { MoneyPipe } from "./money.pipe";

@Component({
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe],
    template: `<span>{{ 123456 | zxMoney }}</span>`,
})
class HostComponent {}

describe("MoneyPipe", () => {
    const pipe = new MoneyPipe();

    it.each([null, undefined])("%s muestra —", (value) => {
        expect(pipe.transform(value)).toBe("—");
    });

    it("delega en formatMoney con MXN por defecto", () => {
        expect(pipe.transform(123456)).toBe("$1,234.56");
        expect(pipe.transform(0)).toBe("$0.00");
    });

    it("acepta currency y sign", () => {
        expect(pipe.transform(12345, "JPY")).toBe("JPY 123");
        expect(pipe.transform(100, undefined, "always")).toBe("+$1.00");
    });

    it("propaga el RangeError de una moneda inválida", () => {
        expect(() => pipe.transform(100, "mxn")).toThrow(RangeError);
    });

    it("es impuro y una plantilla OnPush cambia con la preferencia sin markForCheck", async () => {
        const fixture = TestBed.createComponent(HostComponent);
        await fixture.whenStable();
        const text = () => (fixture.nativeElement as HTMLElement).textContent;
        expect(text()).toBe("$1,234.56");
        setFormat({ locale: "es-ES", currency: "EUR" });
        await fixture.whenStable();
        expect(text()).toContain("1234,56");
        expect(text()).toContain("€");
        setFormat({ locale: "en-US", currency: "USD" });
        await fixture.whenStable();
        expect(text()).toBe("$1,234.56");
    });
});
