import { TestBed } from "@angular/core/testing";
import { BROWSER_WINDOW } from "./browser-window";
import { SERVICE_WORKER_ENABLED, registerServiceWorker } from "./register-service-worker";

interface Options {
    enabled?: boolean;
    supported?: boolean;
    readyState?: DocumentReadyState;
    register?: () => Promise<unknown>;
}

function run(options: Options = {}) {
    const register = vi.fn(options.register ?? (() => Promise.resolve({})));
    const view = Object.assign(new EventTarget(), {
        navigator: options.supported === false ? {} : { serviceWorker: { register } },
        document: { readyState: options.readyState ?? "complete" },
    });
    TestBed.configureTestingModule({
        providers: [
            { provide: BROWSER_WINDOW, useValue: view },
            ...(options.enabled === undefined ? [] : [{ provide: SERVICE_WORKER_ENABLED, useValue: options.enabled }]),
        ],
    });
    TestBed.runInInjectionContext(registerServiceWorker);
    return { view, register };
}

describe("registerServiceWorker", () => {
    it("en desarrollo, que es el valor por omisión en pruebas, no registra (R7)", () => {
        expect(run().register).not.toHaveBeenCalled();
    });

    it("sin soporte no hace nada (R7)", () => {
        expect(() => run({ enabled: true, supported: false })).not.toThrow();
    });

    it("en producción registra /sw.js (R7)", () => {
        expect(run({ enabled: true }).register).toHaveBeenCalledWith("/sw.js");
    });

    it("antes de que termine la carga espera al evento load (R7)", () => {
        const { view, register } = run({ enabled: true, readyState: "loading" });
        expect(register).not.toHaveBeenCalled();
        view.dispatchEvent(new Event("load"));
        view.dispatchEvent(new Event("load"));
        expect(register).toHaveBeenCalledTimes(1);
    });

    it("un registro rechazado no deja ningún error (R7)", async () => {
        const rejected = vi.fn();
        process.on("unhandledRejection", rejected);
        const { register } = run({ enabled: true, register: () => Promise.reject(new Error("blocked")) });
        await new Promise((resolve) => setTimeout(resolve, 0));
        process.off("unhandledRejection", rejected);
        expect(register).toHaveBeenCalledTimes(1);
        expect(rejected).not.toHaveBeenCalled();
    });
});
