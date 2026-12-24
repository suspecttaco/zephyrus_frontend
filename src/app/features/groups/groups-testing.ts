import { vi } from "vitest";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal, type EnvironmentProviders, type Provider, type Type } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import { HOUSEHOLD_STORAGE } from "@app/core/groups";
import { ANA_ID, groupPage } from "@app/core/groups/group-fixtures";
import type { Group } from "@app/core/groups";
import { ConfirmDialogService, ModalSession } from "@app/shared";
import { queryInput } from "@app/testing/dom";

export const API = "/api/v1";
export const GROUPS_URL = `${API}/grupohogares`;

export function testAuth(role: GlobalRole = "MEMBER", id = ANA_ID, name = "Ana Gómez") {
    const user = signal<SessionUser>({
        id,
        name,
        email: "ana@example.com",
        role,
        createdAt: "2026-12-01T00:00:00.000Z",
        emailVerified: true,
    });
    return {
        user,
        role: signal<GlobalRole>(role),
        status: signal("authenticated"),
    };
}

export function baseProviders(auth: object, confirm: () => unknown): (Provider | EnvironmentProviders)[] {
    return [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth },
        { provide: ConfirmDialogService, useValue: { confirm } },
        { provide: HOUSEHOLD_STORAGE, useValue: null },
    ];
}

export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

export function failure(
    status: number,
    code = "conflict",
    details?: { field: string; message: string; reason?: string }[],
) {
    return {
        body: { error: { code, message: "backend text in english", ...(details ? { details } : {}) } },
        init: { status, statusText: "e" },
    };
}

export async function flushActive(http: HttpTestingController, groups: Group[]): Promise<void> {
    TestBed.tick();
    const [request] = http.match((r) => r.url === GROUPS_URL && r.params.get("limit") === "100");
    request.flush(groupPage(groups));
    await Promise.resolve();
}

export function resetBody(): void {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
}

export function formView(fixture: ComponentFixture<unknown>) {
    const el = fixture.nativeElement as HTMLElement;
    const field = (label: string) => {
        const found = [...el.querySelectorAll("label")].find((l) => l.textContent.trim() === label);
        if (!found) {
            throw new Error(`Sin campo ${label}`);
        }
        return queryInput(el, `#${found.htmlFor}`);
    };
    return {
        el,
        field,
        has: (label: string) => [...el.querySelectorAll("label")].some((l) => l.textContent.trim() === label),
        type(label: string, value: string) {
            const input = field(label);
            input.value = value;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            fixture.detectChanges();
        },
        choose(label: string, value: string) {
            const select = field(label);
            select.value = value;
            select.dispatchEvent(new Event("change"));
            fixture.detectChanges();
        },
        async submit() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        errors: (label: string) => {
            const describedBy = field(label).getAttribute("aria-describedby") ?? "";
            return [...el.querySelectorAll("ul li")]
                .filter((li) => describedBy.split(" ").includes(li.parentElement?.id ?? "-"))
                .map((li) => li.textContent.replace("error", "").trim());
        },
        alert: () => el.querySelector("zx-alert")?.textContent.trim() ?? null,
    };
}

// Monta un diálogo de formulario dentro de un marco de modal simulado: la sesión expone `requestClose` y `complete` como espías.
export function mountDialog<T>(
    component: Type<T>,
    params: Record<string, string> = {},
    role: GlobalRole = "MEMBER",
    providers: (Provider | EnvironmentProviders)[] = [],
) {
    const requestClose = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const session = new ModalSession(convertToParamMap(params), "xl", "t", "d", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            ...baseProviders(testAuth(role), vi.fn()),
            { provide: DIALOG_DATA, useValue: { session } },
            ...providers,
        ],
    });
    const fixture = TestBed.createComponent(component);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    return {
        fixture,
        session,
        requestClose,
        complete,
        http: TestBed.inject(HttpTestingController),
        ...formView(fixture),
    };
}
