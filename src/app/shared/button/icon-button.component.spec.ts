import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { queryButton } from "@app/testing/dom";
import { IconButtonComponent } from "./icon-button.component";

@Component({
    imports: [IconButtonComponent],
    template: `<button zxIconButton type="button" label="Abrir menú"><span aria-hidden="true">menu</span></button>`,
})
class HostComponent {}

describe("IconButtonComponent", () => {
    it("lleva aria-label, mide 44×44 y conserva el foco visible", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        const button = queryButton(fixture.nativeElement as HTMLElement, "button");
        expect(button.getAttribute("aria-label")).toBe("Abrir menú");
        expect(button.classList.contains("h-11")).toBe(true);
        expect(button.classList.contains("w-11")).toBe(true);
        expect(button.classList.contains("focus-visible:ring-2")).toBe(true);
        expect(button.classList.contains("active:scale-[0.98]")).toBe(true);
        expect(button.classList.contains("motion-reduce:active:scale-100")).toBe(true);
        expect(button.classList.contains("border-outline-variant")).toBe(true);
    });

    it("el foco por teclado llega al botón", () => {
        const fixture = TestBed.createComponent(HostComponent);
        document.body.append(fixture.nativeElement as HTMLElement);
        fixture.detectChanges();
        const button = queryButton(fixture.nativeElement as HTMLElement, "button");
        button.focus();
        expect(document.activeElement).toBe(button);
        (fixture.nativeElement as HTMLElement).remove();
    });
});
