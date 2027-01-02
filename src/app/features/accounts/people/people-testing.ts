import { silenceCategories } from "@app/testing/categories-stub";
import { provideHttpClient, withInterceptors, type HttpInterceptorFn } from "@angular/common/http";
import { silenceLimits } from "../../../testing/limits-stub";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal, type Type } from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { vi } from "vitest";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import { RealtimeClient } from "@app/core/realtime";
import { fakeRealtime } from "@app/core/realtime/realtime-testing";
import { ConfirmDialogService, ModalSession, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { spacedText } from "@app/testing/dom";
import type { Account } from "../account-model";
import {
    accounts as defaultAccounts,
    archivedContact,
    collectionPage,
    contactPage,
    contacts,
    debtPage,
    emptyReceivable,
    receivable,
    oneOfEachDebt,
    summary,
} from "./people-fixtures";
import { PEOPLE_ROUTES } from "./people.routes";

export const API = "/api/v1";

export interface ErrorDetail {
    field: string;
    message: string;
    availableInCents?: number;
    reason?: string;
    limit?: number;
    resource?: string;
}

export type Reply =
    { body: unknown; status?: number } | { fail: number; code?: string; details?: ErrorDetail[] } | "hold";
export type Router_ = (request: TestRequest) => Reply | undefined;

export interface Logged {
    method: string;
    path: string;
    url: string;
    params: Record<string, string | null>;
    body: unknown;
    key: string | null;
}

export function failure(status: number, code = "internal_server_error", details?: ErrorDetail[]) {
    return {
        body: { error: { code, message: "backend text in english", ...(details ? { details } : {}) } },
        init: { status, statusText: "e" },
    };
}

export function testAuth(role: GlobalRole = "MEMBER") {
    const user = signal<SessionUser>({
        id: "u1000000-0000-4000-8000-000000000001",
        name: "Ana Gómez",
        email: "ana@example.com",
        role,
        createdAt: "2026-12-01T00:00:00.000Z",
        emailVerified: true,
    });
    return { user, role: signal<GlobalRole>(role), status: signal("authenticated") };
}

export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

export interface SetupOptions {
    role?: GlobalRole;
    url?: string;
    confirm?: () => Promise<boolean>;
}

export async function setup(options: SetupOptions = {}) {
    const auth = testAuth(options.role ?? "MEMBER");
    const realtime = fakeRealtime();
    const confirmCalls: unknown[] = [];
    const urls: string[] = [];
    const recorder: HttpInterceptorFn = (request, next) => {
        urls.push(request.urlWithParams);
        return next(request);
    };
    const confirm = (data: unknown) => {
        confirmCalls.push(data);
        return options.confirm ? options.confirm() : Promise.resolve(true);
    };
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "contactos", children: PEOPLE_ROUTES },
                { path: "cuentas", children: [] },
                { path: "movimientos", children: [] },
                { path: "compras-plazos", children: [] },
            ]),
            provideHttpClient(withInterceptors([recorder, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
            { provide: RealtimeClient, useValue: realtime.client },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => new Date("2026-12-15T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(options.url ?? "/contactos");
    return {
        harness,
        http,
        auth,
        realtime,
        confirmCalls,
        urls,
        log: [] as Logged[],
        held: [] as TestRequest[],
        el: harness.fixture.nativeElement as HTMLElement,
        fixture: harness.fixture,
        router: TestBed.inject(Router),
    };
}

export type Env = Awaited<ReturnType<typeof setup>>;

export interface Mounted {
    el: HTMLElement;
    fixture: ComponentFixture<unknown>;
}

export interface World {
    accounts: Account[];
    debts: ReturnType<typeof oneOfEachDebt>;
}

function paramsOf(request: TestRequest): Record<string, string | null> {
    return Object.fromEntries(request.request.params.keys().map((key) => [key, request.request.params.get(key)]));
}

export function fallback(request: TestRequest, world: Partial<World> = {}): Reply {
    const path = request.request.url.replace(API, "");
    const method = request.request.method;
    if (method === "GET") {
        if (path === "/contactos") {
            return {
                body: contactPage(
                    request.request.params.get("estado") === "ARCHIVED" ? [archivedContact()] : contacts(),
                ),
            };
        }
        if (path === "/deudas-personales/resumen") {
            return { body: summary() };
        }
        if (path === "/deudas-personales") {
            return { body: debtPage(world.debts ?? oneOfEachDebt()) };
        }
        if (path === "/cuentas") {
            return { body: world.accounts ?? defaultAccounts() };
        }
        const cobros = /^\/deudas-personales\/([^/]+)\/cobros$/.exec(path);
        if (cobros) {
            return { body: collectionPage([]) };
        }
        const debt = /^\/deudas-personales\/([^/]+)$/.exec(path);
        if (debt) {
            const found = (world.debts ?? oneOfEachDebt()).find((item) => item.id === debt[1]);
            return found ? { body: found } : { fail: 404, code: "not_found" };
        }
        const owed = /^\/contactos\/([^/]+)\/por-cobrar$/.exec(path);
        if (owed) {
            return { body: owed[1] === contacts()[0].id ? receivable() : emptyReceivable({ contactId: owed[1] }) };
        }
        const person = /^\/contactos\/([^/]+)$/.exec(path);
        if (person) {
            const found = [...contacts(), archivedContact()].find((item) => item.id === person[1]);
            return found ? { body: found } : { fail: 404, code: "not_found" };
        }
    }
    throw new Error(`Petición sin respuesta: ${method} ${request.request.urlWithParams}`);
}

export function respond(request: TestRequest, reply: Reply): void {
    if (reply === "hold") {
        return;
    }
    if ("fail" in reply) {
        const { body, init } = failure(reply.fail, reply.code, reply.details);
        request.flush(body, init);
        return;
    }
    const init = reply.status === undefined ? undefined : { status: reply.status, statusText: "ok" };
    request.flush(reply.body as Record<string, unknown>, init);
}

// Contesta todo lo pendiente (varias pasadas, por las peticiones encadenadas); `route` manda sobre el valor por omisión.
export async function serve(
    env: { http: HttpTestingController; fixture: ComponentFixture<unknown>; held: TestRequest[]; log: Logged[] },
    route: Router_ = () => undefined,
    world: Partial<World> = {},
): Promise<Logged[]> {
    const handled: Logged[] = [];
    for (let pass = 0; pass < 6; pass++) {
        TestBed.tick();
        await settle(env.fixture);
        const pending = env.http.match(() => true);
        if (pending.length === 0) {
            break;
        }
        for (const request of pending) {
            const entry: Logged = {
                method: request.request.method,
                path: request.request.url.replace(API, ""),
                url: request.request.urlWithParams,
                params: paramsOf(request),
                body: request.request.body,
                key: request.request.headers.get("Idempotency-Key"),
            };
            handled.push(entry);
            const reply = route(request) ?? fallback(request, world);
            if (reply === "hold") {
                env.held.push(request);
            }
            respond(request, reply);
        }
        await settle(env.fixture);
    }
    env.log.push(...handled);
    return handled;
}

export async function open(url: string, options: SetupOptions = {}, route?: Router_, world?: Partial<World>) {
    const env = await setup({ ...options, url });
    const seen = await serve(env, route, world);
    return { ...env, seen };
}

// Monta un diálogo en un marco simulado: `requestClose` y `complete` son espías y los parámetros son los de la ruta auxiliar.
export async function openDialog<T>(
    component: Type<T>,
    params: Record<string, string> = {},
    options: SetupOptions = {},
    route?: Router_,
    world?: Partial<World>,
) {
    const auth = testAuth(options.role ?? "MEMBER");
    const confirmCalls: unknown[] = [];
    const urls: string[] = [];
    const recorder: HttpInterceptorFn = (request, next) => {
        urls.push(request.urlWithParams);
        return next(request);
    };
    const confirm = (data: unknown) => {
        confirmCalls.push(data);
        return options.confirm ? options.confirm() : Promise.resolve(true);
    };
    const requestClose = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const session = new ModalSession(convertToParamMap(params), "xl", "t", "d", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "contactos", children: [] }]),
            provideHttpClient(withInterceptors([recorder, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
            { provide: RealtimeClient, useValue: fakeRealtime().client },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => new Date("2026-12-15T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
            { provide: DIALOG_DATA, useValue: { session } },
        ],
    });
    const fixture = TestBed.createComponent(component);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const env = {
        http: TestBed.inject(HttpTestingController),
        auth,
        confirmCalls,
        urls,
        log: [] as Logged[],
        held: [] as TestRequest[],
        session,
        requestClose,
        complete,
        el: fixture.nativeElement as HTMLElement,
        fixture,
        router: TestBed.inject(Router),
        instance: fixture.componentInstance,
    };
    const seen = await serve(env, route, world);
    return { ...env, seen };
}

export const text = (element: Element | null | undefined) => (element ? spacedText(element) : "");
export const byId = (env: Pick<Env, "el">, id: string) => env.el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
export const allById = (env: Pick<Env, "el">, id: string) => [
    ...env.el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`),
];
export const buttons = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("button")];
export const links = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("a")];

export function button(env: Pick<Env, "el">, label: string): HTMLButtonElement {
    const found = buttons(env).find((item) => text(item).includes(label));
    if (!found) {
        throw new Error(`Sin botón ${label}`);
    }
    return found;
}

export function fill(env: Mounted, label: string, value: string): void {
    const found = [...env.el.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(label));
    const input = env.el.querySelector<HTMLInputElement>(`#${found?.htmlFor ?? "-"}`);
    if (!input) {
        throw new Error(`Sin control ${label}`);
    }
    input.value = value;
    input.dispatchEvent(new Event("input"));
    env.fixture.detectChanges();
}

export function choose(env: Mounted, label: string, value: string): void {
    const found = [...env.el.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(label));
    const select = env.el.querySelector<HTMLSelectElement>(`#${found?.htmlFor ?? "-"}`);
    if (!select) {
        throw new Error(`Sin selector ${label}`);
    }
    select.value = value;
    select.dispatchEvent(new Event("change"));
    env.fixture.detectChanges();
}

export function valueOf(env: Pick<Env, "el">, label: string): string {
    const found = [...env.el.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(label));
    return env.el.querySelector<HTMLInputElement>(`#${found?.htmlFor ?? "-"}`)?.value ?? "";
}

export const toastMessages = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);

export function resetBody(): void {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    silenceLimits();
    silenceCategories();
}

export function pick(env: Mounted, name: string): void {
    const found = [...env.el.querySelectorAll<HTMLElement>('[role="radio"]')].find((item) => text(item).includes(name));
    if (!found) {
        throw new Error(`Sin opción ${name}`);
    }
    found.click();
    env.fixture.detectChanges();
}
