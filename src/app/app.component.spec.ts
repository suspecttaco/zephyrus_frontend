import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { AuthService, type RestorePhase } from "@app/core/auth";
import { ConnectionMonitor } from "@app/core/connection";
import { AppComponent, SESSION_GATE_LOADER } from "./app.component";

function setup(initial: RestorePhase) {
    const phase = signal<RestorePhase>(initial);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: AuthService, useValue: { restorePhase: phase, retryRestore: vi.fn() } },
        ],
    });
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement, phase };
}

describe("AppComponent", () => {
    it("monta el aviso de conexión junto al contenedor de rutas y los avisos", () => {
        const { root } = setup("done");
        expect(root.querySelector("zx-connection-banner")).not.toBeNull();
        expect(root.querySelector("router-outlet")).not.toBeNull();
        expect(root.querySelector("zx-toast-host")).not.toBeNull();
        expect(root.querySelector("zx-session-gate")).toBeNull();
    });

    it("mientras restaura muestra la pantalla de espera en lugar del aviso y la quita al terminar", async () => {
        const { fixture, root, phase } = setup("restoring");
        expect(root.textContent).toContain("Abriendo Zephyrus…");
        expect(root.querySelector("zx-connection-banner")).toBeNull();
        await vi.waitFor(() => {
            fixture.detectChanges();
            expect(root.querySelector("zx-session-gate")).not.toBeNull();
        });
        phase.set("unreachable");
        fixture.detectChanges();
        expect(root.querySelectorAll("zx-session-gate")).toHaveLength(1);
        phase.set("done");
        fixture.detectChanges();
        expect(root.querySelector("zx-session-gate")).toBeNull();
        expect(root.querySelector("zx-connection-banner")).not.toBeNull();
    });

    it("si la pantalla de espera no se puede descargar ofrece «Reintentar», que recarga la vista", async () => {
        const reloadView = vi.fn();
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                { provide: AuthService, useValue: { restorePhase: signal<RestorePhase>("restoring") } },
                { provide: ConnectionMonitor, useValue: { reloadView } },
                { provide: SESSION_GATE_LOADER, useValue: () => Promise.reject(new Error("chunk")) },
            ],
        });
        const fixture = TestBed.createComponent(AppComponent);
        document.body.appendChild(fixture.nativeElement as HTMLElement);
        const root = fixture.nativeElement as HTMLElement;
        await vi.waitFor(() => {
            fixture.detectChanges();
            expect(root.querySelector("button")).not.toBeNull();
        });
        TestBed.tick();
        const button = root.querySelector("button");
        expect(root.textContent).toContain("No pudimos conectar con el servidor");
        expect(root.textContent).not.toContain("Abriendo Zephyrus…");
        expect(button?.textContent.trim()).toBe("Reintentar");
        expect(document.activeElement).toBe(button);
        button?.click();
        expect(reloadView).toHaveBeenCalledOnce();
        root.remove();
    });
});
