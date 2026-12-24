import { provideHttpClient, withInterceptors, type HttpInterceptorFn } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { vi } from "vitest";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import type { Category } from "@app/core/expense-categories";
import { HOUSEHOLD_STORAGE, MemberIdentities, type Group, type Member } from "@app/core/groups";
import {
    ANA_ID,
    group,
    GROUP_ID,
    groupPage,
    LUIS_ID,
    member,
    REA_ID,
    trio,
    learnNames,
    NO_IDENTITIES,
} from "@app/core/groups/group-fixtures";
import {
    collectionPage,
    debtExpensePage,
    debtPage,
    MARIANA_ID,
    oneOfEachDebt,
    summary,
} from "@app/core/household-debts/household-debts-fixtures";
import type { HouseholdDebt } from "@app/core/household-debts";
import { ConfirmDialogService, ModalSession, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { spacedText } from "@app/testing/dom";
import { HouseholdDebtFormDialogComponent } from "./household-debt-form-dialog.component";
import { DEBTS_ROUTES } from "./debts.routes";

export const API = "/api/v1";
export const GROUPS_URL = `${API}/grupohogares`;
export const DEBTS_URL = `${API}/deudas-hogar`;
export const EXPENSES_URL = `${API}/gastos`;
export const CATEGORIES_URL = `${API}/categoriagastos`;

export const FOUR: Member[] = [...trio(), member(MARIANA_ID, "MEMBER", { joinedAt: "2026-12-13T12:00:00.000Z" })];
export const ALIMENTOS = "c0000000-0000-4000-8000-000000000001";
export const RENTA = "c0000000-0000-4000-8000-000000000002";

export function categoryPage() {
    const data: Category[] = [
        {
            id: ALIMENTOS,
            name: "Alimentos",
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z",
        },
        { id: RENTA, name: "Renta", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" },
    ];
    return { data, page: 1, limit: 100, total: data.length, totalPages: 1 };
}

export type Reply = { body: unknown } | { fail: number; code?: string } | "hold";
export type Table = Record<string, { url: string; fallback: unknown }>;
export type Replies = Partial<Record<string, Reply>>;

export function listTable(): Table {
    return {
        summary: { url: `${DEBTS_URL}/resumen`, fallback: summary() },
        list: { url: DEBTS_URL, fallback: debtPage(oneOfEachDebt()) },
        members: { url: `${GROUPS_URL}/${GROUP_ID}/miembros`, fallback: { data: FOUR } },
    };
}

export function detailTable(id: string, groupId: string = GROUP_ID): Table {
    return {
        get: { url: `${DEBTS_URL}/${id}`, fallback: {} },
        collections: { url: `${DEBTS_URL}/${id}/cobros`, fallback: collectionPage([]) },
        members: { url: `${GROUPS_URL}/${groupId}/miembros`, fallback: { data: FOUR } },
    };
}

export function formTable(groupId: string = GROUP_ID): Table {
    return {
        members: { url: `${GROUPS_URL}/${groupId}/miembros`, fallback: { data: FOUR } },
        categories: { url: CATEGORIES_URL, fallback: categoryPage() },
        expenses: { url: EXPENSES_URL, fallback: debtExpensePage([]) },
    };
}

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

export function failure(
    status: number,
    code = "internal_server_error",
    details?: { field: string; message: string }[],
) {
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
    auth?: ReturnType<typeof testAuth>;
    confirm?: () => Promise<boolean>;
    names?: boolean;
}

export async function setup(options: SetupOptions = {}) {
    const auth = options.auth ?? testAuth(options.role ?? "MEMBER", options.me ?? ANA_ID, options.name);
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
                { path: "deudas", children: DEBTS_ROUTES },
                { path: "grupo", children: [] },
                { path: "gastos-grupo", children: [] },
            ]),
            provideHttpClient(withInterceptors([recorder, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
            ...(options.names === false ? [{ provide: MemberIdentities, useValue: NO_IDENTITIES }] : []),
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: HOUSEHOLD_STORAGE, useValue: null },
            { provide: NOW, useValue: () => new Date("2026-12-15T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    if (options.names !== false) {
        learnNames(TestBed.inject(MemberIdentities), {
            [ANA_ID]: "Ana",
            [LUIS_ID]: "Luis",
            [MARIANA_ID]: "Mariana",
            [REA_ID]: "Rea",
        });
    }
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(options.url ?? "/deudas");
    return {
        harness,
        http,
        auth,
        confirmCalls,
        urls,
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

export interface Pending {
    http: HttpTestingController;
    fixture: ComponentFixture<unknown>;
}

export async function flushGroups(env: Pending, groups: Group[] = [group()]): Promise<void> {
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
        const { body, init } = failure(reply.fail, reply.code);
        request.flush(body, init);
        return;
    }
    request.flush((reply.body ?? fallback) as Record<string, unknown>);
}

export async function answer(
    env: Pending,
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

export async function openList(options: SetupOptions = {}, replies: Replies = {}) {
    const env = await setup(options);
    await flushGroups(env);
    const seen = await answer(env, listTable(), replies);
    return { ...env, seen };
}

export function pick<T>(items: readonly T[], predicate: (item: T) => boolean): T {
    const found = items.find(predicate);
    if (found === undefined) {
        throw new Error("No se encontró el elemento");
    }
    return found;
}

export const text = (element: Element | null | undefined) => (element ? spacedText(element) : "");

export const buttons = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("button")];

export const links = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("a")];

export function params(request: TestRequest): Record<string, string | null> {
    return Object.fromEntries(request.request.params.keys().map((key) => [key, request.request.params.get(key)]));
}

export function resetBody(): void {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
}

export interface DialogOptions {
    role?: GlobalRole;
    me?: string;
    name?: string;
    confirm?: () => Promise<boolean>;
    query?: string;
}

// Monta el diálogo de deuda en un marco simulado: `requestClose` y `complete` son espías.
export function mountForm(options: DialogOptions = {}) {
    const auth = testAuth(options.role ?? "MEMBER", options.me ?? ANA_ID, options.name);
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
    const raw = Object.fromEntries(new URLSearchParams(options.query ?? ""));
    const session = new ModalSession(convertToParamMap(raw), "xl", "t", "d", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "deudas", children: [] }]),
            provideHttpClient(withInterceptors([recorder, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: HOUSEHOLD_STORAGE, useValue: null },
            { provide: NOW, useValue: () => new Date("2026-12-15T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
            { provide: DIALOG_DATA, useValue: { session } },
        ],
    });
    learnNames(TestBed.inject(MemberIdentities), {
        [ANA_ID]: "Ana",
        [LUIS_ID]: "Luis",
        [MARIANA_ID]: "Mariana",
        [REA_ID]: "Rea",
    });
    const fixture = TestBed.createComponent(HouseholdDebtFormDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const env = {
        http: TestBed.inject(HttpTestingController),
        auth,
        confirmCalls,
        urls,
        requestClose,
        complete,
        session,
        el: fixture.nativeElement as HTMLElement,
        fixture,
        router: TestBed.inject(Router),
    };
    return env;
}

export async function openForm(options: DialogOptions = {}, replies: Replies = {}) {
    const env = mountForm(options);
    await flushGroups(env);
    const seen = await answer(env, formTable(), replies);
    return { ...env, seen };
}

export async function openDetail(
    debt: HouseholdDebt,
    collections = collectionPage([]),
    options: SetupOptions = {},
    replies: Replies = {},
) {
    const env = await setup({ ...options, url: `/deudas/${debt.id}` });
    await flushGroups(env);
    const table = detailTable(debt.id, debt.groupId);
    const seen = await answer(env, table, {
        get: { body: debt },
        collections: { body: collections },
        ...replies,
    });
    const rest: Record<string, TestRequest[]> = {};
    for (let pass = 0; pass < 3; pass++) {
        const more = await answer(env, table, { ...replies, get: "hold", collections: "hold" });
        for (const [key, requests] of Object.entries(more)) {
            rest[key] = [...(rest[key] ?? []), ...requests];
        }
    }
    return { ...env, seen: { ...seen, ...rest }, table };
}

export function fill(env: Mounted, label: string, value: string): void {
    const found = [...env.el.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(label));
    if (!found) {
        throw new Error(`Sin campo ${label}`);
    }
    const input = env.el.querySelector<HTMLInputElement>(`#${found.htmlFor}`);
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
