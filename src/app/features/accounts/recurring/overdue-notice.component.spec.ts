import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { OverdueNoticeComponent } from "./overdue-notice.component";
import { occurrence, occurrencePage } from "./recurring-fixtures";
import { API, failure, MX, settle, TODAY_NOW } from "./recurring-testing";

async function setup(respond: (http: HttpTestingController) => void) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: NOW, useValue: () => TODAY_NOW },
            { provide: TIME_ZONE, useValue: MX },
        ],
    });
    const fixture = TestBed.createComponent(OverdueNoticeComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    respond(http);
    await settle(fixture);
    return { fixture, el: fixture.nativeElement as HTMLElement, http };
}

const request = (http: HttpTestingController) =>
    http.expectOne((req) => req.url === `${API}/pagos-recurrentes/ocurrencias`);

describe("OverdueNoticeComponent", () => {
    it("pide 92 días atrás hasta hoy con límite 100 y avisa con el conteo y el enlace al mes del más antiguo", async () => {
        const v = await setup((http) => {
            const req = request(http);
            expect(req.request.params.get("from")).toBe("2026-09-13");
            expect(req.request.params.get("to")).toBe("2026-12-14");
            expect(req.request.params.get("limit")).toBe("100");
            req.flush(
                occurrencePage([
                    occurrence({ date: "2026-11-12", status: "OVERDUE" }),
                    occurrence({ date: "2026-12-12", status: "OVERDUE" }),
                    occurrence({ date: "2026-12-14", status: "UPCOMING" }),
                ]),
            );
        });
        expect(spacedText(v.el)).toContain("Tienes 2 pagos vencidos");
        const link = query(v.el, "a") as HTMLAnchorElement;
        expect(link.textContent.trim()).toBe("Ver vencidos");
        expect(link.getAttribute("href")).toBe("/pagos-recurrentes?vista=calendario&mes=2026-11&estado=pendientes");
    });

    it("con un solo vencido dice «1 pago vencido» y con varias páginas «al menos»", async () => {
        const one = await setup((http) => {
            request(http).flush(occurrencePage([occurrence({ date: "2026-12-12", status: "OVERDUE" })]));
        });
        expect(spacedText(one.el)).toContain("Tienes 1 pago vencido");
        TestBed.resetTestingModule();
        const many = await setup((http) => {
            request(http).flush(
                occurrencePage([occurrence({ date: "2026-12-12", status: "OVERDUE" })], { totalPages: 2 }),
            );
        });
        expect(spacedText(many.el)).toContain("Tienes al menos 1 pago vencido");
    });

    it("sin vencidos o con un error no pinta nada", async () => {
        const none = await setup((http) => {
            request(http).flush(occurrencePage([occurrence()]));
        });
        expect(none.el.querySelector("zx-alert")).toBeNull();
        TestBed.resetTestingModule();
        const failed = await setup((http) => {
            const err = failure(500, "unexpected_error");
            request(http).flush(err.body, err.init);
        });
        expect(failed.el.querySelector("zx-alert")).toBeNull();
    });
});
