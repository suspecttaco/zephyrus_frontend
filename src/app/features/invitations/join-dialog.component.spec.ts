import { DIALOG_DATA } from "@angular/cdk/dialog";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter, Router } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { HOUSEHOLD_STORAGE } from "@app/core/groups";
import { INVITATION_STORAGE_KEY } from "@app/core/invitations/pending-code";
import { ModalSession } from "@app/shared";
import { query, queryInput } from "@app/testing/dom";
import { vi } from "vitest";
import { JoinDialogComponent } from "./join-dialog.component";

const auth = {
    ready: Promise.resolve(),
    isAuthenticated: signal(true),
    user: signal({ id: "u1" }),
    role: signal("READER"),
};

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

function setup() {
    const requestClose = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const session = new ModalSession(convertToParamMap({}), "md", "t", "d", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: HOUSEHOLD_STORAGE, useValue: null },
            { provide: DIALOG_DATA, useValue: { session } },
            { provide: AuthService, useValue: auth },
        ],
    });
    const fixture = TestBed.createComponent(JoinDialogComponent);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.detectChanges();
    return {
        fixture,
        el,
        requestClose,
        complete,
        http: TestBed.inject(HttpTestingController),
        type(value: string) {
            const input = queryInput(el, "input");
            input.value = value;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            fixture.detectChanges();
        },
        async submit() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
    };
}

beforeEach(() => {
    sessionStorage.clear();
});

afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
});

describe("JoinDialogComponent", () => {
    it("abre con el campo vacío y sin consultar nada", async () => {
        const v = setup();
        await settle(v.fixture);
        expect(query(v.el, "h2").textContent.trim()).toBe("Unirme con un código");
        expect(queryInput(v.el, "input").value).toBe("");
        v.http.expectNone(() => true);
    });

    it("con un código guardado llega relleno y solo consulta al continuar", async () => {
        sessionStorage.setItem(INVITATION_STORAGE_KEY, JSON.stringify({ code: "ABCD", savedAt: Date.now() }));
        const v = setup();
        await settle(v.fixture);
        expect(queryInput(v.el, "input").value).toBe("ABCD");
        v.http.expectNone(() => true);
        await v.submit();
        expect(v.http.expectOne("/api/v1/invitaciones/consultar").request.body).toEqual({ code: "ABCD" });
    });

    it("«Ahora no» cierra el modal y olvida el código", async () => {
        const v = setup();
        await settle(v.fixture);
        v.type("ABCD");
        await v.submit();
        v.http.expectOne("/api/v1/invitaciones/consultar").flush({
            household: { name: "Casa" },
            invitedBy: { name: "Ana" },
            role: "READER",
            expiresAt: "2027-01-05T12:00:00.000Z",
            alreadyMember: false,
        });
        await settle(v.fixture);
        expect(query(v.el, "h3").textContent.trim()).toBe("Te invitaron a Casa");
        expect(v.el.textContent).toContain("Lector: solo consulta.");
        const dismiss = [...v.el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Ahora no");
        dismiss?.click();
        expect(v.requestClose).toHaveBeenCalledTimes(1);
        expect(sessionStorage.getItem(INVITATION_STORAGE_KEY)).toBeNull();
    });

    it("al aceptar cierra el modal y lleva al grupo", async () => {
        const v = setup();
        const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
        await settle(v.fixture);
        v.type("ABCD");
        await v.submit();
        v.http.expectOne("/api/v1/invitaciones/consultar").flush({
            household: { name: "Casa" },
            invitedBy: { name: "Ana" },
            role: "MEMBER",
            expiresAt: "2027-01-05T12:00:00.000Z",
            alreadyMember: false,
        });
        await settle(v.fixture);
        [...v.el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Aceptar y unirme")?.click();
        v.http.expectOne("/api/v1/invitaciones/aceptar").flush({ id: "g1", name: "Casa" });
        await settle(v.fixture);
        expect(v.complete).toHaveBeenCalledTimes(1);
        expect(navigate).toHaveBeenCalledWith(["/grupo", "g1"]);
    });
});
