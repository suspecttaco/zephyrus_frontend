import { provideHttpClient, withInterceptors, type HttpInterceptorFn } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { vi } from "vitest";
import { signal, type Type } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import { HOUSEHOLD_STORAGE, MemberDirectory, type Group, type Member } from "@app/core/groups";
import { ANA_ID, group, GROUP_ID, groupPage, LUIS_ID, member, REA_ID, trio } from "@app/core/groups/group-fixtures";
import { RealtimeClient } from "@app/core/realtime";
import { fakeRealtime } from "@app/core/realtime/realtime-testing";
import { ConfirmDialogService, ModalSession, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { spacedText } from "@app/testing/dom";
import { InvestmentFormDialogComponent } from "./investment-form-dialog.component";
import INVESTMENTS_ROUTES from "./investments.routes";
import { LoanFormDialogComponent } from "./loan-form-dialog.component";
import LOANS_ROUTES from "./loans.routes";
import { MARIANA_ID } from "./loans-investments-fixtures";

export const API = "/api/v1";
export const GROUPS_URL = `${API}/grupohogares`;
export const LOANS_URL = `${API}/prestamos`;
export const INVESTMENTS_URL = `${API}/inversiones`;
export const ACCOUNTS_URL = `${API}/accounts`;

export const FOUR: Member[] = [...trio(), member(MARIANA_ID, "MEMBER", { joinedAt: "2026-12-13T12:00:00.000Z" })];

export type Reply = { body: unknown } | { fail: number; code?: string; details?: unknown[] } | "hold";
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

// Sirve tanto a las pantallas montadas por ruta como al diálogo montado suelto.
export interface Mounted {
    el: HTMLElement;
    http: HttpTestingController;
    fixture: ComponentFixture<unknown>;
}

export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

export function failure(status: number, code = "internal_server_error", details?: unknown[]) {
    return {
        body: { error: { code, message: "backend text in english", ...(details ? { details } : {}) } },
        init: { status, statusText: "e" },
    };
}

export interface SetupOptions {
    role?: GlobalRole;
    me?: string;
    name?: string;
    url?: string;
    confirm?: () => Promise<boolean>;
}

export async function setup(options: SetupOptions = {}) {
    const auth = testAuth(options.role ?? "MEMBER", options.me ?? ANA_ID, options.name);
    const confirmCalls: { title: string; message: string }[] = [];
    const requests: { method: string; url: string; headers: string[]; body: unknown }[] = [];
    const recorder: HttpInterceptorFn = (request, next) => {
        requests.push({
            method: request.method,
            url: request.urlWithParams,
            headers: request.headers.keys(),
            body: request.body,
        });
        return next(request);
    };
    const realtime = fakeRealtime();
    const confirm = (data: { title: string; message: string }) => {
        confirmCalls.push(data);
        return options.confirm ? options.confirm() : Promise.resolve(true);
    };
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "prestamos", children: LOANS_ROUTES },
                { path: "inversiones", children: INVESTMENTS_ROUTES },
                { path: "grupo", children: [] },
                { path: "balances", children: [] },
                { path: "cuentas", children: [{ path: "nueva", children: [] }] },
            ]),
            provideHttpClient(withInterceptors([recorder, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
            { provide: RealtimeClient, useValue: realtime.client },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: HOUSEHOLD_STORAGE, useValue: null },
            { provide: NOW, useValue: () => new Date("2026-12-15T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const directory = TestBed.inject(MemberDirectory);
    directory.remember(ANA_ID, "Ana");
    directory.remember(LUIS_ID, "Luis");
    directory.remember(MARIANA_ID, "Mariana");
    directory.remember(REA_ID, "Rea");
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(options.url ?? "/prestamos");
    return {
        harness,
        http,
        auth,
        realtime,
        confirmCalls,
        requests,
        el: harness.fixture.nativeElement as HTMLElement,
        fixture: harness.fixture,
        router: TestBed.inject(Router),
    };
}

export type Env = Awaited<ReturnType<typeof setup>>;

export async function flushGroups(env: Pick<Mounted, "http" | "fixture">, groups: Group[] = [group()]): Promise<void> {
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
        const { body, init } = failure(reply.fail, reply.code, reply.details);
        request.flush(body, init);
        return;
    }
    request.flush((reply.body ?? fallback) as Record<string, unknown>);
}

export async function answer(
    env: Pick<Mounted, "http" | "fixture">,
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
        const matched = env.http.match((r) => r.url === url && r.method === "GET");
        seen[key] = matched;
        for (const request of matched) {
            respond(request, reply ?? { body: fallback }, fallback);
        }
    }
    await settle(env.fixture);
    return seen;
}

export function membersTable(groupId: string = GROUP_ID, members: Member[] = FOUR): Table {
    return { members: { url: `${GROUPS_URL}/${groupId}/miembros`, fallback: { data: members } } };
}

export const text = (element: Element | null | undefined) => (element ? spacedText(element) : "");
export const buttons = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("button")];
export const links = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("a")];
export const byText = <T extends Element>(items: readonly T[], label: string): T => {
    const found = items.find((item) => text(item) === label);
    if (!found) {
        throw new Error(`No se encontró «${label}»`);
    }
    return found;
};

export function params(request: TestRequest): Record<string, string | null> {
    return Object.fromEntries(request.request.params.keys().map((key) => [key, request.request.params.get(key)]));
}

export function resetBody(): void {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
}

export function fill(env: Pick<Mounted, "el" | "fixture">, label: string, value: string): void {
    const found = [...env.el.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(label));
    const input = env.el.querySelector<HTMLInputElement>(`#${found?.htmlFor ?? "-"}`);
    if (!input) {
        throw new Error(`Sin campo ${label}`);
    }
    input.value = value;
    input.dispatchEvent(new Event("input"));
    env.fixture.detectChanges();
}

export function choose(env: Pick<Mounted, "el" | "fixture">, label: string, value: string): void {
    const found = [...env.el.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(label));
    const select = env.el.querySelector<HTMLSelectElement>(`#${found?.htmlFor ?? "-"}`);
    if (!select) {
        throw new Error(`Sin selector ${label}`);
    }
    select.value = value;
    select.dispatchEvent(new Event("change"));
    env.fixture.detectChanges();
}

export const toastMessages = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);

export function writes(env: Pick<Env, "requests">) {
    return env.requests.filter((request) => request.method !== "GET");
}

export async function click(env: Pick<Mounted, "fixture">, element: Element): Promise<void> {
    (element as HTMLElement).click();
    await settle(env.fixture);
}

function mountDialog<T>(component: Type<T>, options: SetupOptions) {
    const auth = testAuth(options.role ?? "MEMBER", options.me ?? ANA_ID, options.name);
    const requests: { method: string; url: string; headers: string[]; body: unknown }[] = [];
    const recorder: HttpInterceptorFn = (request, next) => {
        requests.push({
            method: request.method,
            url: request.urlWithParams,
            headers: request.headers.keys(),
            body: request.body,
        });
        return next(request);
    };
    const requestClose = vi.fn(() => Promise.resolve());
    const complete = vi.fn(() => Promise.resolve());
    const session = new ModalSession(convertToParamMap({}), "xl", "t-id", "d-id", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "**", children: [] }]),
            provideHttpClient(withInterceptors([recorder, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: DIALOG_DATA, useValue: { session } },
            { provide: AuthService, useValue: auth },
            { provide: RealtimeClient, useValue: fakeRealtime().client },
            { provide: HOUSEHOLD_STORAGE, useValue: null },
        ],
    });
    const directory = TestBed.inject(MemberDirectory);
    directory.remember(ANA_ID, "Ana");
    directory.remember(LUIS_ID, "Luis");
    directory.remember(MARIANA_ID, "Mariana");
    directory.remember(REA_ID, "Rea");
    const fixture = TestBed.createComponent(component);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    return {
        fixture,
        http: TestBed.inject(HttpTestingController),
        requests,
        requestClose,
        complete,
        el: fixture.nativeElement as HTMLElement,
        router: TestBed.inject(Router),
    };
}

export const mountLoanForm = (options: SetupOptions = {}) => mountDialog(LoanFormDialogComponent, options);
export const mountInvestmentForm = (options: SetupOptions = {}) => mountDialog(InvestmentFormDialogComponent, options);
