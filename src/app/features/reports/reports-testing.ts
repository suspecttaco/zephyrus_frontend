import { categoriesUrl } from "@app/core/categories/categories-testing";
import { provideHttpClient, withInterceptors, type HttpInterceptorFn } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { vi } from "vitest";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { convertToParamMap, provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import { HOUSEHOLD_STORAGE, MemberIdentities, type Group, type Member } from "@app/core/groups";
import { RealtimeClient } from "@app/core/realtime";
import { fakeRealtime } from "@app/core/realtime/realtime-testing";
import { ANA_ID, group, GROUP_ID, groupPage, LUIS_ID, REA_ID, trio, learnNames } from "@app/core/groups/group-fixtures";
import { ConfirmDialogService, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { ModalSession } from "@app/shared/modal/modal-session";
import { query, spacedText } from "@app/testing/dom";
import { BudgetFormDialogComponent } from "./budget-form-dialog.component";
import { BUDGETS_ROUTES } from "./budgets.routes";
import { HOUSEHOLD_REPORTS_ROUTES } from "./household-reports.routes";
import { REPORTS_ROUTES } from "./reports.routes";

export const API = "/api/v1";
export const GROUPS_URL = `${API}/grupohogares`;
export const BUDGET_REPORT_URL = `${API}/reportes/gasto-vs-presupuesto`;
export const BUDGETS_URL = `${API}/presupuestos`;
export const CATEGORIES_URL = categoriesUrl({ kind: "household", groupId: GROUP_ID });
export const MEMBERS_URL = `${GROUPS_URL}/${GROUP_ID}/miembros`;
export const REPORT_URLS = {
    mensual: `${API}/reportes/mensual`,
    balance: `${API}/reportes/balance`,
    distribucion: `${API}/reportes/distribucion-gastos`,
    analitica: `${API}/reportes/analitica`,
} as const;
export const PERSONAL_URLS = {
    mensual: `${API}/reportes/mensual`,
    balance: `${API}/reportes/personal/balance`,
    distribucion: `${API}/reportes/personal/distribucion-gastos`,
} as const;
export const EXPORT_URL = (format: string) => `${API}/reportes/exportar/${format}`;

export const NOW_ISO = "2026-12-15T18:00:00Z";

export type Reply = { body: unknown } | { fail: number; code?: string; headers?: Record<string, string> } | "hold";
export type Table = Record<string, { url: string; fallback: unknown }>;
export type Replies = Partial<Record<string, Reply>>;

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

export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

export function failure(status: number, code = "internal_server_error", headers?: Record<string, string>) {
    return {
        body: { error: { code, message: "backend text in english" } },
        init: { status, statusText: "e", ...(headers ? { headers } : {}) },
    };
}

export interface SetupOptions {
    role?: GlobalRole;
    me?: string;
    url?: string;
    auth?: ReturnType<typeof testAuth>;
    confirm?: () => Promise<boolean>;
    now?: string;
}

export async function setup(options: SetupOptions = {}) {
    const auth = options.auth ?? testAuth(options.role ?? "MEMBER", options.me ?? ANA_ID);
    const confirmCalls: unknown[] = [];
    const urls: string[] = [];
    const recorder: HttpInterceptorFn = (request, next) => {
        urls.push(request.urlWithParams);
        return next(request);
    };
    const clock = { now: options.now ?? NOW_ISO };
    const realtime = fakeRealtime();
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "presupuestos", children: BUDGETS_ROUTES },
                { path: "reportes", children: REPORTS_ROUTES },
                { path: "reportes-hogar", children: HOUSEHOLD_REPORTS_ROUTES },
                { path: "grupo", children: [] },
            ]),
            provideHttpClient(withInterceptors([recorder, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
            {
                provide: ConfirmDialogService,
                useValue: {
                    confirm: (data: unknown) => {
                        confirmCalls.push(data);
                        return options.confirm ? options.confirm() : Promise.resolve(true);
                    },
                },
            },
            { provide: RealtimeClient, useValue: realtime.client },
            { provide: HOUSEHOLD_STORAGE, useValue: null },
            { provide: NOW, useValue: () => new Date(clock.now) },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    learnNames(TestBed.inject(MemberIdentities), { [ANA_ID]: "Ana", [LUIS_ID]: "Luis", [REA_ID]: "Rea" });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(options.url ?? "/presupuestos");
    return {
        harness,
        http,
        auth,
        confirmCalls,
        urls,
        clock,
        realtime,
        el: harness.fixture.nativeElement as HTMLElement,
        fixture: harness.fixture,
        router: TestBed.inject(Router),
    };
}

export type Env = Awaited<ReturnType<typeof setup>>;

interface Mounted {
    http: HttpTestingController;
    fixture: ComponentFixture<unknown>;
}

export async function flushGroups(env: Mounted, groups: Group[] = [group()]): Promise<void> {
    TestBed.tick();
    for (const request of env.http.match((r) => r.url === GROUPS_URL && r.params.get("limit") === "100")) {
        request.flush(groupPage(groups));
    }
    await settle(env.fixture);
}

function respond(request: TestRequest, reply: Reply, fallback: unknown): void {
    if (reply === "hold") {
        return;
    }
    if ("fail" in reply) {
        const { body, init } = failure(reply.fail, reply.code, reply.headers);
        request.flush(body, init);
        return;
    }
    request.flush((reply.body ?? fallback) as Record<string, unknown>);
}

export async function answer(
    env: Mounted,
    table: Table,
    replies: Replies = {},
): Promise<Record<string, TestRequest[]>> {
    TestBed.tick();
    const seen: Record<string, TestRequest[]> = {};
    for (const [key, { url, fallback }] of Object.entries(table)) {
        const reply = replies[key];
        if (reply === "hold") {
            continue;
        }
        const matched = env.http.match((r) => r.url === url);
        seen[key] = matched;
        for (const request of matched) {
            respond(request, reply ?? { body: fallback }, fallback);
        }
    }
    await settle(env.fixture);
    return seen;
}

export function rosterTable(members: Member[] = trio()): Table {
    return { members: { url: MEMBERS_URL, fallback: { data: members } } };
}

export const text = (element: Element | null | undefined) => (element ? spacedText(element) : "");
export const buttons = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("button")];
export const links = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("a")];
export const byTestId = (env: Pick<Env, "el">, id: string) =>
    env.el.querySelector<HTMLElement>(`[data-testid='${id}']`);
export const allByTestId = (env: Pick<Env, "el">, id: string) => [
    ...env.el.querySelectorAll<HTMLElement>(`[data-testid='${id}']`),
];

export function params(request: TestRequest): Record<string, string | null> {
    return Object.fromEntries(request.request.params.keys().map((key) => [key, request.request.params.get(key)]));
}

export function resetBody(): void {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
}

export const toastMessages = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);

export function fill(env: { el: HTMLElement; fixture: ComponentFixture<unknown> }, label: string, value: string): void {
    const found = [...env.el.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(label));
    const input = env.el.querySelector<HTMLInputElement>(`#${found?.htmlFor ?? "-"}`);
    if (!input) {
        throw new Error(`Sin campo ${label}`);
    }
    input.value = value;
    input.dispatchEvent(new Event("input"));
    env.fixture.detectChanges();
}

export function choose(
    env: { el: HTMLElement; fixture: ComponentFixture<unknown> },
    label: string,
    value: string,
): void {
    const found = [...env.el.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(label));
    const select = env.el.querySelector<HTMLSelectElement>(`#${found?.htmlFor ?? "-"}`);
    if (!select) {
        throw new Error(`Sin selector ${label}`);
    }
    select.value = value;
    select.dispatchEvent(new Event("change"));
    env.fixture.detectChanges();
}

// El alta vive en un modal: se monta el formulario con la sesión del marco simulada.
export function mountBudgetForm(options: SetupOptions = {}, params: Record<string, string> = {}) {
    const auth = testAuth(options.role ?? "MEMBER", options.me ?? ANA_ID);
    const requestClose = vi.fn(() => Promise.resolve());
    const complete = vi.fn(() => Promise.resolve());
    const session = new ModalSession(convertToParamMap(params), "xl", "t-id", "d-id", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "**", children: [] }]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: DIALOG_DATA, useValue: { session } },
            { provide: AuthService, useValue: auth },
            { provide: RealtimeClient, useValue: fakeRealtime().client },
            { provide: HOUSEHOLD_STORAGE, useValue: null },
            { provide: NOW, useValue: () => new Date(options.now ?? NOW_ISO) },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    learnNames(TestBed.inject(MemberIdentities), { [ANA_ID]: "Ana", [LUIS_ID]: "Luis", [REA_ID]: "Rea" });
    const fixture = TestBed.createComponent(BudgetFormDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    return {
        fixture,
        http: TestBed.inject(HttpTestingController),
        requestClose,
        complete,
        el: fixture.nativeElement as HTMLElement,
        router: TestBed.inject(Router),
    };
}

// Abre una ruta, responde grupos y plantea el resto con la tabla dada.
export async function open(url: string, table: Table, options: SetupOptions = {}, replies: Replies = {}) {
    const env = await setup({ ...options, url });
    await flushGroups(env);
    const full = { ...rosterTable(), ...table };
    const seen = await answer(env, full, replies);
    const rest = await answer(env, full, replies);
    for (const [key, requests] of Object.entries(rest)) {
        seen[key] = [...(seen[key] ?? []), ...requests];
    }
    return { ...env, seen, table: full };
}

export function must<T>(value: T | null | undefined): T {
    if (value === null || value === undefined) {
        throw new Error("Se esperaba un valor");
    }
    return value;
}

export function selectOf(root: ParentNode): HTMLSelectElement {
    return query(root, "select") as HTMLSelectElement;
}
