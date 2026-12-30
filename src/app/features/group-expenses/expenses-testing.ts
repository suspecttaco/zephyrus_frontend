import { vi } from "vitest";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal, type EnvironmentProviders, type Provider, type Type } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import { HOUSEHOLD_STORAGE, type Group } from "@app/core/groups";
import { ANA_ID, GROUP_ID, groupPage } from "@app/core/groups/group-fixtures";
import { categoriesUrl } from "@app/core/categories/categories-testing";
import { ConfirmDialogService, ModalSession, NOW, TIME_ZONE } from "@app/shared";
import { queryInput } from "@app/testing/dom";
import { categoryPage } from "./expense-fixtures";

export const API = "/api/v1";
export const GROUPS_URL = `${API}/grupohogares`;
export const EXPENSES_URL = `${API}/gastos`;
export const SPLIT_URL = `${API}/gastos/repartir`;
export const CATEGORIES_URL = categoriesUrl({ kind: "household", groupId: GROUP_ID });

export function testAuth(role: GlobalRole = "MEMBER", id = ANA_ID, name = "Ana Gómez") {
    const user = signal<SessionUser>({
        id,
        name,
        email: "ana@example.com",
        role,
        createdAt: "2026-12-01T00:00:00.000Z",
        emailVerified: true,
    });
    return { user, role: signal<GlobalRole>(role), status: signal("authenticated") };
}

export function baseProviders(auth: object, confirm: () => unknown): (Provider | EnvironmentProviders)[] {
    return [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth },
        { provide: ConfirmDialogService, useValue: { confirm } },
        { provide: HOUSEHOLD_STORAGE, useValue: null },
        { provide: NOW, useValue: () => new Date("2026-12-15T18:00:00Z") },
        { provide: TIME_ZONE, useValue: "America/Mexico_City" },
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

export async function flushCategories(http: HttpTestingController): Promise<void> {
    TestBed.tick();
    // Las del hogar activo, sea cual sea: sin hogar no se pide nada.
    for (const request of http.match((r) => r.url.endsWith("/categorias"))) {
        request.flush(categoryPage());
    }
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
            input.dispatchEvent(new Event("input"));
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
    };
}

// Monta un diálogo de formulario dentro de un marco de modal simulado: la sesión expone `requestClose` y `complete` como espías.
export function mountDialog<T>(
    component: Type<T>,
    params: Record<string, string> = {},
    role: GlobalRole = "MEMBER",
    me = ANA_ID,
    size: "lg" | "xl" | "2xl" = "2xl",
) {
    const requestClose = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const session = new ModalSession(convertToParamMap(params), size, "t", "d", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            ...baseProviders(testAuth(role, me), vi.fn()),
            { provide: DIALOG_DATA, useValue: { session } },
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
