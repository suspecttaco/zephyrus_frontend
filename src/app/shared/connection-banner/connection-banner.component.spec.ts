import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { CONNECTION_TEXTS, ConnectionMonitor, type ConnectionPhase } from "@app/core/connection";
import { query } from "@app/testing/dom";
import { ConnectionBannerComponent } from "./connection-banner.component";

const OFFSET = "--zx-connection-offset";

function setup() {
    const phase = signal<ConnectionPhase>("ok");
    const waking = signal(false);
    const slow = signal(false);
    const monitor = { phase, waking, slow, manualRetry: vi.fn(), reloadView: vi.fn() };
    TestBed.configureTestingModule({ providers: [{ provide: ConnectionMonitor, useValue: monitor }] });
    const fixture = TestBed.createComponent(ConnectionBannerComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const show = (next: ConnectionPhase) => {
        phase.set(next);
        fixture.detectChanges();
    };
    return { fixture, root, phase, waking, slow, monitor, show };
}

function wrapperOf(root: HTMLElement): HTMLElement {
    return query(root, ".zx-connection-in, .zx-connection-out");
}

class FakeResizeObserver {
    static instances: FakeResizeObserver[] = [];
    disconnected = false;
    constructor(readonly callback: () => void) {
        FakeResizeObserver.instances.push(this);
    }
    observe(): void {
        return;
    }
    disconnect(): void {
        this.disconnected = true;
    }
}

describe("ConnectionBannerComponent", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        document.documentElement.style.removeProperty(OFFSET);
        FakeResizeObserver.instances = [];
    });

    it("petición lenta: aviso «Despertando el servidor…» sin botón, y cede ante una fase de conexión", () => {
        const { fixture, root, slow, show } = setup();
        slow.set(true);
        fixture.detectChanges();
        const region = query(root, "[data-testid=connection-banner]");
        expect(region.getAttribute("data-phase")).toBe("slow");
        expect(region.textContent).toContain("Despertando el servidor…");
        expect(region.textContent).toContain("La primera vez puede tardar hasta un minuto.");
        expect(region.querySelector("button")).toBeNull();
        expect(region.querySelector(".zx-indeterminate")).not.toBeNull();
        expect(region.innerHTML).toContain("bg-warning-container");
        show("reconnecting");
        expect(region.getAttribute("data-phase")).toBe("reconnecting");
        show("ok");
        expect(region.getAttribute("data-phase")).toBe("slow");
        slow.set(false);
        fixture.detectChanges();
        expect(root.querySelector(".zx-connection-out")).not.toBeNull();
    });

    it("en ok no se renderiza nada", () => {
        const { root } = setup();
        expect(root.querySelector("[data-testid=connection-banner]")).toBeNull();
    });

    it("reconectando: región role=status aria-live=polite con título, aviso de guardado y botón Reintentar", () => {
        const { root, show } = setup();
        show("reconnecting");
        const region = query(root, "[data-testid=connection-banner]");
        expect(region.getAttribute("role")).toBe("status");
        expect(region.getAttribute("aria-live")).toBe("polite");
        expect(region.textContent).toContain("Reconectando con el servidor");
        expect(region.textContent).toContain("hasta un minuto");
        expect(region.textContent).toContain(
            "Si estabas guardando algo, puede haberse guardado aunque no veas la respuesta: revisa antes de repetirlo.",
        );
        expect(region.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("cloud_off");
        expect(query(root, "button").textContent).toContain("Reintentar");
        expect(root.querySelector("[role=alert]")).toBeNull();
    });

    it("base de datos caída: texto de base, tono de error, sin «datos temporales» y sigue como status", () => {
        const { root, show } = setup();
        show("database-down");
        const region = query(root, "[data-testid=connection-banner]");
        expect(region.textContent).toContain("Sin conexión con la base de datos");
        expect(region.textContent).toContain("Los cambios no se guardarán hasta que se recupere.");
        expect(region.textContent.toLowerCase()).not.toContain("temporal");
        expect(region.innerHTML).toContain("bg-error-container");
        expect(region.getAttribute("role")).toBe("status");
        expect(region.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("database");
    });

    it("gave-up: «No pudimos reconectar» con el aviso de guardado y Reintentar", () => {
        const { root, show } = setup();
        show("gave-up");
        const region = query(root, "[data-testid=connection-banner]");
        expect(region.textContent).toContain("No pudimos reconectar");
        expect(region.textContent).toContain("revisa antes de repetirlo");
        expect(query(root, "button").textContent).toContain("Reintentar");
    });

    it("recovered: «Conexión restablecida» con «Actualizar vista» que recarga", () => {
        const { root, show, monitor } = setup();
        show("recovered");
        expect(query(root, "[data-testid=connection-banner]").textContent).toContain("Conexión restablecida");
        const button = query(root, "button");
        expect(button.textContent).toContain("Actualizar vista");
        button.click();
        expect(monitor.reloadView).toHaveBeenCalledTimes(1);
        expect(monitor.manualRetry).not.toHaveBeenCalled();
    });

    it("Reintentar llama a manualRetry", () => {
        const { root, show, monitor } = setup();
        show("reconnecting");
        query(root, "button").click();
        expect(monitor.manualRetry).toHaveBeenCalledTimes(1);
    });

    it("waking: «Despertando el servidor…», progreso indeterminado y botón deshabilitado con aria-busy", () => {
        const { root, show, waking, fixture, monitor } = setup();
        show("reconnecting");
        expect(root.querySelector("[role=progressbar]")).toBeNull();
        waking.set(true);
        fixture.detectChanges();
        const region = query(root, "[data-testid=connection-banner]");
        expect(region.textContent).toContain("Despertando el servidor…");
        const bar = query(root, "[role=progressbar]");
        expect(bar.hasAttribute("aria-valuenow")).toBe(false);
        const button = query(root, "button") as HTMLButtonElement;
        expect(button.disabled).toBe(true);
        expect(button.getAttribute("aria-busy")).toBe("true");
        button.click();
        expect(monitor.manualRetry).not.toHaveBeenCalled();
    });

    it("el botón mide al menos 44 px (min-h-11)", () => {
        const { root, show } = setup();
        show("reconnecting");
        expect(query(root, "button").className).toContain("min-h-11");
    });

    it("el título se anuncia una vez por estado: la región no cambia con cada intento", () => {
        const { root, show, fixture } = setup();
        show("reconnecting");
        const region = query(root, "[data-testid=connection-banner]");
        const before = region.textContent;
        fixture.detectChanges();
        show("reconnecting");
        expect(query(root, "[data-testid=connection-banner]")).toBe(region);
        expect(region.textContent).toBe(before);
        show("database-down");
        expect(query(root, "[data-testid=connection-banner]").textContent).toContain(
            CONNECTION_TEXTS.databaseDown.title,
        );
    });

    it("la entrada usa la animación del sistema y la salida se completa con animationend", () => {
        const { root, show, fixture } = setup();
        show("reconnecting");
        const wrapper = wrapperOf(root);
        expect(wrapper.classList).toContain("zx-connection-in");
        expect(query(root, ".zx-error-msg")).toBeTruthy();
        show("ok");
        expect(wrapper.classList).toContain("zx-connection-out");
        expect(wrapper.classList).not.toContain("zx-connection-in");
        wrapper.dispatchEvent(new Event("animationend"));
        fixture.detectChanges();
        expect(root.querySelector("[data-testid=connection-banner]")).toBeNull();
    });

    it("una animación de un hijo no cierra la salida", () => {
        const { root, show, fixture } = setup();
        show("reconnecting");
        show("ok");
        query(root, ".zx-error-msg").dispatchEvent(new Event("animationend", { bubbles: true }));
        fixture.detectChanges();
        expect(root.querySelector("[data-testid=connection-banner]")).not.toBeNull();
    });

    it("si vuelve un fallo durante la salida, el aviso regresa sin quitarse", () => {
        const { root, show } = setup();
        show("recovered");
        show("ok");
        show("reconnecting");
        const wrapper = wrapperOf(root);
        expect(wrapper.classList).toContain("zx-connection-in");
        expect(wrapper.classList).not.toContain("zx-connection-out");
    });

    it("publica su altura en --zx-connection-offset y la deja en 0 al ocultarse o destruirse", () => {
        vi.stubGlobal("ResizeObserver", FakeResizeObserver);
        const { fixture, root, show } = setup();
        expect(document.documentElement.style.getPropertyValue(OFFSET)).toBe("0px");
        show("reconnecting");
        vi.spyOn(root, "getBoundingClientRect").mockReturnValue({ height: 96.4 } as DOMRect);
        FakeResizeObserver.instances[0]?.callback();
        expect(document.documentElement.style.getPropertyValue(OFFSET)).toBe("96px");
        show("ok");
        wrapperOf(root).dispatchEvent(new Event("animationend"));
        expect(document.documentElement.style.getPropertyValue(OFFSET)).toBe("0px");
        vi.spyOn(root, "getBoundingClientRect").mockReturnValue({ height: 50 } as DOMRect);
        FakeResizeObserver.instances[0]?.callback();
        fixture.destroy();
        expect(FakeResizeObserver.instances[0]?.disconnected).toBe(true);
        expect(document.documentElement.style.getPropertyValue(OFFSET)).toBe("0px");
    });

    it("el host es fijo arriba y por debajo de diálogos y avisos", () => {
        const { root } = setup();
        for (const name of ["fixed", "inset-x-0", "top-0", "z-40"]) {
            expect(root.classList).toContain(name);
        }
    });
});
