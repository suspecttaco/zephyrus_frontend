import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AuthService, type RestorePhase } from "@app/core/auth";
import { query, spacedText } from "@app/testing/dom";
import { SessionGateComponent } from "./session-gate.component";

function setup(initial: RestorePhase = "restoring") {
    const phase = signal<RestorePhase>(initial);
    const retryRestore = vi.fn(() => Promise.resolve());
    TestBed.configureTestingModule({
        providers: [{ provide: AuthService, useValue: { restorePhase: phase, retryRestore } }],
    });
    const fixture = TestBed.createComponent(SessionGateComponent);
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const go = (next: RestorePhase) => {
        phase.set(next);
        fixture.detectChanges();
    };
    return { fixture, root, go, retryRestore };
}

describe("SessionGateComponent", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("muestra marca e indicador desde el principio y a los 2 s avisa del despertar", () => {
        const { fixture, root } = setup();
        expect(spacedText(root)).toContain("Zaldeo");
        expect(spacedText(root)).toContain("Abriendo Zaldeo…");
        expect(root.querySelector("zx-brand-mark svg")?.getAttribute("width")).toBe("32");
        expect(root.querySelector('[role="progressbar"] .zx-indeterminate')).not.toBeNull();
        const status = query(root, '[role="status"]');
        expect(status.getAttribute("aria-live")).toBe("polite");
        vi.advanceTimersByTime(1999);
        fixture.detectChanges();
        expect(spacedText(root)).not.toContain("Despertando el servidor…");
        vi.advanceTimersByTime(1);
        fixture.detectChanges();
        expect(spacedText(status)).toContain("Despertando el servidor…");
        expect(spacedText(status)).toContain("La primera vez puede tardar hasta un minuto.");
        fixture.destroy();
        root.remove();
    });

    it("sin conexión ofrece «Reintentar» con el foco y al reintentar vuelve a la espera", () => {
        const { fixture, root, go, retryRestore } = setup();
        go("unreachable");
        TestBed.tick();
        expect(spacedText(root)).toContain("No pudimos conectar con el servidor");
        expect(spacedText(root)).toContain("Tu sesión sigue guardada. Revisa tu conexión e inténtalo de nuevo.");
        const button = query(root, "button");
        expect(button.textContent.trim()).toBe("Reintentar");
        expect(document.activeElement).toBe(button);
        button.click();
        expect(retryRestore).toHaveBeenCalledOnce();
        go("restoring");
        expect(spacedText(root)).toContain("Abriendo Zaldeo…");
        expect(root.querySelector("button")).toBeNull();
        fixture.destroy();
        root.remove();
    });
});
