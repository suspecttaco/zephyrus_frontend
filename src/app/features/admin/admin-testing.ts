import { vi } from "vitest";
import { BreakpointObserver } from "@angular/cdk/layout";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import { ActiveGroup, MemberDirectory, SystemUsers } from "@app/core/groups";
import { group } from "@app/core/groups/group-fixtures";
import { spacedText } from "@app/testing/dom";
import { NOW, TIME_ZONE, ToastService } from "@app/shared";
import { of } from "rxjs";
import { ADMIN_ROUTES } from "./admin.routes";
import { HOUSEHOLD } from "./audit/audit-fixtures";
import { ADMIN_ID, threeRoles, user } from "./users/users-fixtures";
import type { UserRecord } from "./users/users-model";

export const NOW_FIXED = new Date("2026-12-16T18:00:00Z");
export const USERS_URL = "/api/v1/usuarios";
export const AUDIT_URL = "/api/v1/bitacora";
export const ME_URL = "/api/v1/auth/me";
export const FEEDBACK_URL = "/api/v1/comentarios";

export interface SetupOptions {
    url?: string;
    role?: GlobalRole;
    desktop?: boolean;
    people?: UserRecord[];
    hasMore?: boolean;
}

export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        TestBed.tick();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
    fixture.detectChanges();
}

const CODE_BY_STATUS: Record<number, string> = {
    400: "invalid_request",
    403: "forbidden",
    404: "not_found",
    409: "conflict",
    429: "too_many_requests",
};

export function failure(status: number, code = CODE_BY_STATUS[status] ?? "internal_server_error") {
    return {
        body: { error: { code, message: "backend text in english" } },
        init: { status, statusText: "e" },
    };
}

export function sessionAdmin(patch: Partial<UserRecord> = {}): SessionUser {
    return user({
        id: ADMIN_ID,
        email: "ana@example.com",
        name: "Ana Administradora",
        role: "SYSTEM_ADMIN",
        ...patch,
    });
}

export async function setup(options: SetupOptions = {}) {
    const session = signal<SessionUser | null>(sessionAdmin({ role: options.role ?? "SYSTEM_ADMIN" }));
    const role = signal<GlobalRole | null>(session()?.role ?? null);
    const auth = {
        user: session,
        role,
        updateUser: vi.fn((next: SessionUser) => {
            session.set(next);
            role.set(next.role);
        }),
    };
    const people = signal(options.people ?? threeRoles());
    const names = () => new Map(people().map((person) => [person.id, person.name]));
    const directory = {
        users: people,
        usersTotal: signal(people().length),
        usersStatus: signal("ready"),
        hasMoreUsers: signal(options.hasMore ?? false),
        loadUsers: vi.fn(() => Promise.resolve()),
        loadMoreUsers: vi.fn(() => Promise.resolve()),
        knownName: (id: string) => names().get(id) ?? null,
        nameOf: (id: string) => names().get(id) ?? `Miembro ·${id.slice(-4)}`,
    };
    const groups = { groups: signal([group({ id: HOUSEHOLD, name: "Familia Gómez" })]) };
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "administracion", children: ADMIN_ROUTES },
                { path: "", pathMatch: "full", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
            { provide: MemberDirectory, useValue: directory },
            { provide: SystemUsers, useValue: directory },
            { provide: ActiveGroup, useValue: groups },
            {
                provide: BreakpointObserver,
                useValue: { observe: () => of({ matches: options.desktop === true, breakpoints: {} }) },
            },
            { provide: NOW, useValue: () => NOW_FIXED },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(options.url ?? "/administracion/usuarios");
    TestBed.tick();
    harness.fixture.detectChanges();
    return {
        harness,
        http,
        root: harness.fixture.nativeElement as HTMLElement,
        fixture: harness.fixture,
        router: TestBed.inject(Router),
        auth,
        directory,
        people,
        toast: TestBed.inject(ToastService),
    };
}

export type Env = Awaited<ReturnType<typeof setup>>;

export const requests = (env: Env, url: string) => env.http.match((request) => request.url === url);

export async function answer(env: Env, url: string, body: object | null, status = 200) {
    TestBed.tick();
    const pending = requests(env, url);
    if (pending.length === 0) {
        throw new Error(`Sin petición a ${url}`);
    }
    const [request] = pending;
    if (status === 200) {
        request.flush(body);
    } else {
        const { body: error, init } = failure(status);
        request.flush(error, init);
    }
    await settle(env.fixture);
    return request;
}

export function must<T>(value: T | null | undefined): T {
    if (value === null || value === undefined) {
        throw new Error("Se esperaba un valor");
    }
    return value;
}

export const byTestId = (root: ParentNode, id: string): HTMLElement | null =>
    root.querySelector<HTMLElement>(`[data-testid='${id}']`);
export const allByTestId = (root: ParentNode, id: string): HTMLElement[] => [
    ...root.querySelectorAll<HTMLElement>(`[data-testid='${id}']`),
];

export const toastMessages = (env: Env) => env.toast.toasts().map((toast) => toast.message);

export function press(root: ParentNode, label: string): void {
    const found = [...root.querySelectorAll("button")].find((button) => spacedText(button) === label);
    if (!found) {
        throw new Error(`Sin botón ${label}`);
    }
    found.click();
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function resetBody(): void {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
}
