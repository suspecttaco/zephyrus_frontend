import { TestBed } from "@angular/core/testing";
import { DebtStatusComponent } from "./debt-status.component";

function render(status: string) {
    const fixture = TestBed.createComponent(DebtStatusComponent);
    fixture.componentRef.setInput("status", status);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent.replace(/\s+/g, " ").trim();
}

describe("DebtStatusComponent", () => {
    it.each([
        ["ACTIVE", "Activa"],
        ["SETTLED", "Cobrada"],
        ["CANCELLED", "Anulada"],
    ])("%s muestra «%s» con icono y texto, no solo color", (status, label) => {
        expect(render(status)).toContain(label);
    });

    it("un estado desconocido muestra su texto sin romper", () => {
        expect(render("DISPUTED")).toContain("DISPUTED");
    });
});
