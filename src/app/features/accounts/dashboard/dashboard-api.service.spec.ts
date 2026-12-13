import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { authInterceptor, AuthService } from "@app/core/auth";
import { DashboardApi } from "./dashboard-api.service";
import { emptySummary } from "./dashboard-fixtures";

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { accessToken: () => "aaa.bbb.ccc", handleUnauthorized: vi.fn() } },
        ],
    });
    return { api: TestBed.inject(DashboardApi), http: TestBed.inject(HttpTestingController) };
}

describe("DashboardApi", () => {
    it.each([7, 30, 90] as const)("get(%i) envía GET /tablero con recentLimit=10 y upcomingDays", (days) => {
        const { api, http } = setup();
        let received: unknown;
        api.get(days).subscribe((value) => (received = value));
        const req = http.expectOne((r) => r.url === "/api/v1/tablero");
        expect(req.request.method).toBe("GET");
        expect(req.request.params.get("recentLimit")).toBe("10");
        expect(req.request.params.get("upcomingDays")).toBe(String(days));
        expect(req.request.params.keys().sort()).toEqual(["recentLimit", "upcomingDays"]);
        expect(req.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
        req.flush(emptySummary());
        expect(received).toEqual(emptySummary());
        http.verify();
    });
});
