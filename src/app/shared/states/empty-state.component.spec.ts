import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import { EmptyStateComponent } from "./empty-state.component";

@Component({
    imports: [EmptyStateComponent],
    template: `
        <zx-empty-state icon="dashboard" title="Sin nada" message="Aquí aparecerá algo.">
            <button type="button">Crear</button>
        </zx-empty-state>
    `,
})
class HostComponent {}

describe("EmptyStateComponent", () => {
    it("muestra icono decorativo, título, mensaje y la acción proyectada", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        const icon = query(root, ".material-symbols-outlined");
        expect(icon.textContent).toBe("dashboard");
        expect(icon.parentElement?.getAttribute("aria-hidden")).toBe("true");
        expect(query(root, "h2").textContent.trim()).toBe("Sin nada");
        expect(query(root, "p").textContent.trim()).toBe("Aquí aparecerá algo.");
        expect(query(root, "button").textContent.trim()).toBe("Crear");
        expect(query(root, "zx-empty-state").classList.contains("max-w-sm")).toBe(true);
        expect(query(root, "zx-empty-state").classList.contains("p-gutter-xl")).toBe(true);
    });
});
