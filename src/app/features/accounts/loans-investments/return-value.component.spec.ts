import { TestBed } from "@angular/core/testing";
import { ReturnValueComponent } from "./return-value.component";

function render(amount: number): HTMLElement {
    const fixture = TestBed.createComponent(ReturnValueComponent);
    fixture.componentRef.setInput("amount", amount);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
}

describe("ReturnValueComponent: color del rendimiento", () => {
    it.each([
        [500, "text-success"],
        [-500, "text-error"],
        [0, "text-on-surface"],
    ])("con %i centavos usa %s", (amount, tone) => {
        const host = render(amount);
        expect(host.classList.contains(tone)).toBe(true);
        expect(host.classList.contains("text-primary")).toBe(false);
    });
});
