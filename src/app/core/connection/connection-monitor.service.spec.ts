import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { DOCUMENT } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { ConnectionMonitor } from "./connection-monitor.service";
import { connectionInterceptor } from "./connection.interceptor";

const HEALTH = "/api/v1/health";
const OK = { status: "ok", timestamp: "t", services: { database: "up" } };
const WAITS = [2000, 4000, 8000, 16000, 30000];
const waitFor = (attempt: number): number => WAITS[Math.min(attempt - 1, WAITS.length - 1)] ?? 30_000;
const DEGRADED = { status: "degraded", timestamp: "t", services: { database: "down" } };

function fakeDocument() {
    const listeners = new Set<() => void>();
    const reload = vi.fn();
    const doc = {
        visibilityState: "visible" as "visible" | "hidden",
        defaultView: { location: { reload } },
        addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
        show(): void {
            doc.visibilityState = "visible";
            listeners.forEach((listener) => {
                listener();
            });
        },
        hide(): void {
            doc.visibilityState = "hidden";
            listeners.forEach((listener) => {
                listener();
            });
        },
        listeners,
        reload,
    };
    return doc;
}

function setup() {
    const doc = fakeDocument();
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([connectionInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: DOCUMENT, useValue: doc },
        ],
    });
    return { doc, monitor: TestBed.inject(ConnectionMonitor), http: TestBed.inject(HttpTestingController) };
}

function down(request: TestRequest): void {
    request.error(new ProgressEvent("error"), { status: 0 });
}

function gateway(request: TestRequest, status = 502): void {
    request.flush("<html>bad gateway</html>", { status, statusText: "Bad Gateway" });
}

describe("ConnectionMonitor", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(Math, "random").mockReturnValue(0.5);
    });

    afterEach(() => {
        TestBed.inject(ConnectionMonitor).ngOnDestroy();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("empieza en ok y no sondea", () => {
        const { monitor, http } = setup();
        vi.advanceTimersByTime(120_000);
        expect(monitor.phase()).toBe("ok");
        expect(monitor.waking()).toBe(false);
        http.expectNone(HEALTH);
        expect(vi.getTimerCount()).toBe(0);
    });

    it("sin respuesta pasa a reconnecting y sondea a 2, 4, 8, 16 y 30 s fijos", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        expect(monitor.phase()).toBe("reconnecting");
        let elapsed = 0;
        for (const wait of [2000, 4000, 8000, 16000, 30000, 30000]) {
            vi.advanceTimersByTime(wait - 1);
            http.expectNone(HEALTH);
            vi.advanceTimersByTime(1);
            down(http.expectOne(HEALTH));
            elapsed += wait;
        }
        expect(elapsed).toBe(90_000);
        expect(monitor.phase()).toBe("reconnecting");
    });

    it("la variación de ±20 % se aplica a la espera", () => {
        vi.spyOn(Math, "random").mockReturnValue(1);
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2399);
        http.expectNone(HEALTH);
        vi.advanceTimersByTime(1);
        http.expectOne(HEALTH);
    });

    it("varios fallos seguidos no duplican sondeo ni temporizador", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        monitor.report({ kind: "unreachable" });
        monitor.report({ kind: "unreachable" });
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersByTime(2000);
        const probe = http.expectOne(HEALTH);
        monitor.report({ kind: "unreachable" });
        http.expectNone(HEALTH);
        down(probe);
        expect(vi.getTimerCount()).toBe(1);
    });

    it("cada intento tiene tiempo límite de 15 s y se cancela", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        const probe = http.expectOne(HEALTH);
        vi.advanceTimersByTime(14_999);
        expect(probe.cancelled).toBe(false);
        vi.advanceTimersByTime(1);
        expect(probe.cancelled).toBe(true);
        vi.advanceTimersByTime(4000);
        http.expectOne(HEALTH);
    });

    it("el sondeo no se realimenta: su fallo no reabre el aviso ni cambia la fase", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        gateway(http.expectOne(HEALTH), 504);
        expect(monitor.phase()).toBe("reconnecting");
    });

    it("un /health ok pasa a recovered, se oculta a los 6 s y no quedan temporizadores", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH).flush(OK);
        expect(monitor.phase()).toBe("recovered");
        vi.advanceTimersByTime(5999);
        expect(monitor.phase()).toBe("recovered");
        vi.advanceTimersByTime(1);
        expect(monitor.phase()).toBe("ok");
        expect(vi.getTimerCount()).toBe(0);
        http.verify();
    });

    it("la recuperación automática no recarga la página", () => {
        const { monitor, http, doc } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH).flush(OK);
        vi.advanceTimersByTime(6000);
        expect(doc.reload).not.toHaveBeenCalled();
    });

    it("una respuesta viva de otra ruta oculta «Reconectando» sin esperar al sondeo", () => {
        const { monitor } = setup();
        monitor.report({ kind: "unreachable" });
        monitor.report({ kind: "alive" });
        expect(monitor.phase()).toBe("recovered");
        expect(vi.getTimerCount()).toBe(1);
    });

    it("un fallo durante recovered vuelve a reconnecting y reinicia el sondeo", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        monitor.report({ kind: "alive" });
        vi.advanceTimersByTime(3000);
        monitor.report({ kind: "unreachable" });
        expect(monitor.phase()).toBe("reconnecting");
        vi.advanceTimersByTime(6000);
        expect(monitor.phase()).toBe("reconnecting");
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH);
    });

    it("/health degraded con base caída muestra database-down y sigue sondeando", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH).flush(DEGRADED);
        expect(monitor.phase()).toBe("database-down");
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH).flush(DEGRADED);
        expect(monitor.phase()).toBe("database-down");
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersByTime(3999);
        http.expectNone(HEALTH);
        vi.advanceTimersByTime(1);
        http.expectOne(HEALTH);
    });

    it("la base caída también respeta el tope de 12 intentos", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH).flush(DEGRADED);
        for (let attempt = 1; attempt <= 12; attempt++) {
            vi.advanceTimersByTime(waitFor(attempt));
            http.expectOne(HEALTH).flush(DEGRADED);
        }
        expect(monitor.phase()).toBe("gave-up");
        expect(vi.getTimerCount()).toBe(0);
    });

    it("con la base caída una respuesta de otra ruta no oculta el aviso; solo /health con base distinta de down", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH).flush(DEGRADED);
        monitor.report({ kind: "alive" });
        expect(monitor.phase()).toBe("database-down");
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH).flush({ ...OK, services: { database: "disabled" } });
        expect(monitor.phase()).toBe("recovered");
    });

    it("un cuerpo que no es Health (HTML con 200) cuenta como fallo de sondeo", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH).flush("<html>waking</html>");
        expect(monitor.phase()).toBe("reconnecting");
        vi.advanceTimersByTime(3999);
        http.expectNone(HEALTH);
        vi.advanceTimersByTime(1);
        http.expectOne(HEALTH);
    });

    it("un 429 en el sondeo es servidor vivo: recupera sin contar intento", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH).flush("", {
            status: 429,
            statusText: "Too Many Requests",
            headers: { "Retry-After": "10" },
        });
        expect(monitor.phase()).toBe("recovered");
    });

    it("un 429 con la base caída espera Retry-After y no cuenta como intento", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH).flush(DEGRADED);
        vi.advanceTimersByTime(2000);
        http.expectOne(HEALTH).flush("", {
            status: 429,
            statusText: "Too Many Requests",
            headers: { "Retry-After": "10" },
        });
        expect(monitor.phase()).toBe("database-down");
        vi.advanceTimersByTime(9999);
        http.expectNone(HEALTH);
        vi.advanceTimersByTime(1);
        http.expectOne(HEALTH);
    });

    it("tras 12 intentos fallidos pasa a gave-up y no queda ningún temporizador", () => {
        const { monitor, http, doc } = setup();
        monitor.report({ kind: "unreachable" });
        for (let attempt = 1; attempt <= 12; attempt++) {
            vi.advanceTimersByTime(waitFor(attempt));
            down(http.expectOne(HEALTH));
        }
        expect(monitor.phase()).toBe("gave-up");
        expect(vi.getTimerCount()).toBe(0);
        expect(doc.listeners.size).toBe(0);
        vi.advanceTimersByTime(300_000);
        http.expectNone(HEALTH);
    });

    it("con la pestaña oculta pausa, al volver sondea de inmediato y retoma desde 2 s", () => {
        const { monitor, http, doc } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        down(http.expectOne(HEALTH));
        doc.hide();
        vi.advanceTimersByTime(120_000);
        http.expectNone(HEALTH);
        expect(vi.getTimerCount()).toBe(0);
        doc.show();
        down(http.expectOne(HEALTH));
        vi.advanceTimersByTime(1999);
        http.expectNone(HEALTH);
        vi.advanceTimersByTime(1);
        http.expectOne(HEALTH);
        expect(monitor.phase()).toBe("reconnecting");
    });

    it("503 con cuerpo del backend lanza un sondeo silencioso sin mostrar «Reconectando»", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "alive-error" });
        expect(monitor.phase()).toBe("ok");
        http.expectOne(HEALTH).flush(OK);
        expect(monitor.phase()).toBe("ok");
        expect(vi.getTimerCount()).toBe(0);
    });

    it("el sondeo silencioso que falla activa «Reconectando» y el que ve la base caída activa la alerta", () => {
        const first = setup();
        first.monitor.report({ kind: "alive-error" });
        down(first.http.expectOne(HEALTH));
        expect(first.monitor.phase()).toBe("reconnecting");
        first.monitor.ngOnDestroy();
        TestBed.resetTestingModule();
        const second = setup();
        second.monitor.ping();
        second.http.expectOne(HEALTH).flush(DEGRADED);
        expect(second.monitor.phase()).toBe("database-down");
    });

    it("ping() lanza una sola petición aunque se pida varias veces", () => {
        const { monitor, http } = setup();
        monitor.ping();
        monitor.ping();
        http.expectOne(HEALTH);
    });

    it("al ocultarse el aviso se cancelan la espera y el sondeo en curso", () => {
        const { monitor, http } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        const probe = http.expectOne(HEALTH);
        monitor.report({ kind: "alive" });
        expect(probe.cancelled).toBe(true);
        vi.advanceTimersByTime(6000);
        expect(monitor.phase()).toBe("ok");
        expect(vi.getTimerCount()).toBe(0);
    });

    it("ngOnDestroy cancela temporizadores, sondeo y oyentes", () => {
        const { monitor, http, doc } = setup();
        monitor.report({ kind: "unreachable" });
        vi.advanceTimersByTime(2000);
        const probe = http.expectOne(HEALTH);
        monitor.ngOnDestroy();
        expect(probe.cancelled).toBe(true);
        expect(vi.getTimerCount()).toBe(0);
        expect(doc.listeners.size).toBe(0);
    });

    describe("manualRetry", () => {
        it("lanza de inmediato un solo /health, marca waking y una segunda activación no duplica", () => {
            const { monitor, http } = setup();
            monitor.report({ kind: "unreachable" });
            monitor.manualRetry();
            expect(monitor.waking()).toBe(true);
            monitor.manualRetry();
            vi.advanceTimersByTime(60_000);
            http.expectOne(HEALTH);
        });

        it("con éxito recarga la vista una sola vez", () => {
            const { monitor, http, doc } = setup();
            monitor.report({ kind: "unreachable" });
            monitor.manualRetry();
            http.expectOne(HEALTH).flush(OK);
            expect(doc.reload).toHaveBeenCalledTimes(1);
            expect(monitor.waking()).toBe(false);
        });

        it("espera hasta 90 s antes de darse por vencido", () => {
            const { monitor, http } = setup();
            monitor.report({ kind: "unreachable" });
            monitor.manualRetry();
            const probe = http.expectOne(HEALTH);
            vi.advanceTimersByTime(89_999);
            expect(probe.cancelled).toBe(false);
            vi.advanceTimersByTime(1);
            expect(probe.cancelled).toBe(true);
            expect(monitor.waking()).toBe(false);
        });

        it("si falla vuelve el aviso, no recarga y el sondeo automático se reanuda desde 2 s", () => {
            const { monitor, http, doc } = setup();
            monitor.report({ kind: "unreachable" });
            vi.advanceTimersByTime(2000);
            down(http.expectOne(HEALTH));
            monitor.manualRetry();
            down(http.expectOne(HEALTH));
            expect(monitor.phase()).toBe("reconnecting");
            expect(monitor.waking()).toBe(false);
            expect(doc.reload).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1999);
            http.expectNone(HEALTH);
            vi.advanceTimersByTime(1);
            http.expectOne(HEALTH);
        });

        it("desde gave-up un fallo reanuda el sondeo como reconnecting", () => {
            const { monitor, http } = setup();
            monitor.report({ kind: "unreachable" });
            for (let attempt = 1; attempt <= 12; attempt++) {
                vi.advanceTimersByTime(waitFor(attempt));
                down(http.expectOne(HEALTH));
            }
            expect(monitor.phase()).toBe("gave-up");
            monitor.manualRetry();
            down(http.expectOne(HEALTH));
            expect(monitor.phase()).toBe("reconnecting");
            vi.advanceTimersByTime(2000);
            http.expectOne(HEALTH);
        });

        it("con la base caída un /health degraded no recarga y sigue en database-down", () => {
            const { monitor, http, doc } = setup();
            monitor.report({ kind: "unreachable" });
            vi.advanceTimersByTime(2000);
            http.expectOne(HEALTH).flush(DEGRADED);
            monitor.manualRetry();
            http.expectOne(HEALTH).flush(DEGRADED);
            expect(monitor.phase()).toBe("database-down");
            expect(doc.reload).not.toHaveBeenCalled();
            vi.advanceTimersByTime(2000);
            http.expectOne(HEALTH);
        });

        it("no hace nada si no hay aviso", () => {
            const { monitor, http } = setup();
            monitor.manualRetry();
            expect(monitor.waking()).toBe(false);
            http.expectNone(HEALTH);
        });
    });

    describe("reloadView y dismissRecovered", () => {
        it("reloadView recarga el documento actual", () => {
            const { monitor, doc } = setup();
            monitor.reloadView();
            expect(doc.reload).toHaveBeenCalledTimes(1);
        });

        it("dismissRecovered oculta el aviso recuperado y cancela su temporizador", () => {
            const { monitor } = setup();
            monitor.report({ kind: "unreachable" });
            monitor.report({ kind: "alive" });
            monitor.dismissRecovered();
            expect(monitor.phase()).toBe("ok");
            expect(vi.getTimerCount()).toBe(0);
        });
    });

    it("lastAliveAt se actualiza con cada respuesta viva", () => {
        const { monitor } = setup();
        vi.setSystemTime(new Date("2026-12-18T10:00:00Z"));
        monitor.report({ kind: "alive" });
        expect(monitor.lastAliveAt).toBe(Date.parse("2026-12-18T10:00:00Z"));
    });
});
