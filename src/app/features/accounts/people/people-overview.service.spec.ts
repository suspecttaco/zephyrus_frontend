import { ModalOutcome } from "@app/shared";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { RealtimeClient } from "@app/core/realtime";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { fakeRealtime } from "@app/core/realtime/realtime-testing";
import { emptySummary, summary } from "./people-fixtures";
import { PeopleOverview } from "./people-overview.service";

const SUMMARY = "/api/v1/deudas-personales/resumen";

function setup() {
    const user = signal<{ id: string } | null>({ id: "u1" });
    const realtime = fakeRealtime();
    TestBed.configureTestingModule({
        providers: [
            PeopleOverview,
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { user, role: signal("MEMBER") } },
            { provide: RealtimeClient, useValue: realtime.client },
        ],
    });
    return { overview: TestBed.inject(PeopleOverview), http: TestBed.inject(HttpTestingController), user, realtime };
}

afterEach(() => {
    TestBed.resetTestingModule();
});

describe("PeopleOverview", () => {
    it("load pide el resumen y lo deja listo", () => {
        const { overview, http } = setup();
        overview.load();
        http.expectOne(SUMMARY).flush(summary());
        expect(overview.summary.state().status).toBe("ready");
        expect(overview.summary.state().data?.count).toBe(3);
    });

    it("refreshAll no repite mientras carga y sube el contador cuando sí", () => {
        const { overview, http } = setup();
        overview.load();
        overview.refreshAll();
        expect(overview.refreshes()).toBe(0);
        http.expectOne(SUMMARY).flush(summary());
        overview.refreshAll();
        expect(overview.refreshes()).toBe(1);
        http.expectOne(SUMMARY).flush(emptySummary());
    });

    it.each(["contact-saved", "personal-debt-saved"] as const)(
        "%s del modal recarga el resumen y avisa a las listas",
        (type) => {
            const { overview, http } = setup();
            overview.load();
            http.expectOne(SUMMARY).flush(summary());
            TestBed.inject(ModalOutcome).emit({ type: "group-saved", id: "g" });
            http.expectNone(SUMMARY);
            TestBed.inject(ModalOutcome).emit({ type, id: "x" });
            expect(overview.refreshes()).toBe(1);
            http.expectOne(SUMMARY).flush(emptySummary());
        },
    );

    it("refreshSilently conserva lo mostrado si falla", () => {
        const { overview, http } = setup();
        overview.load();
        http.expectOne(SUMMARY).flush(summary());
        overview.refreshSilently();
        http.expectOne(SUMMARY).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
        expect(overview.summary.state().status).toBe("ready");
        expect(overview.summary.state().data?.count).toBe(3);
    });

    it("un cobro de cuota en vivo recarga el resumen una sola vez", () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        try {
            const { overview, http, realtime } = setup();
            overview.load();
            http.expectOne(SUMMARY).flush(summary());
            realtime.emit(REAL_MESSAGES.installmentCharged);
            realtime.emit(REAL_MESSAGES.installmentPaid);
            vi.advanceTimersByTime(500);
            http.expectOne(SUMMARY).flush(summary({ count: 9 }));
            expect(overview.summary.state().data?.count).toBe(9);
            vi.advanceTimersByTime(5000);
            http.expectNone(SUMMARY);
        } finally {
            vi.useRealTimers();
        }
    });

    it("al cambiar de usuario descarta el resumen anterior y vuelve a pedir", () => {
        const { overview, http, user } = setup();
        overview.load();
        http.expectOne(SUMMARY).flush(summary());
        user.set({ id: "u2" });
        TestBed.tick();
        expect(overview.summary.state().data).toBeNull();
        http.expectOne(SUMMARY).flush(emptySummary());
        expect(overview.summary.state().data?.count).toBe(0);
    });
});
