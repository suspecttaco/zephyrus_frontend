import { provideHttpClient, withInterceptors, type HttpInterceptorFn } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import { HOUSEHOLD_STORAGE, MemberDirectory, type Group, type Member } from "@app/core/groups";
import {
    ANA_ID,
    group,
    GROUP_ID,
    groupPage,
    LUIS_ID,
    OTHER_GROUP_ID,
    REA_ID,
    trio,
} from "@app/core/groups/group-fixtures";
import { RealtimeClient } from "@app/core/realtime";
import { fakeRealtime } from "@app/core/realtime/realtime-testing";
import { NOW, TIME_ZONE, ToastService } from "@app/shared";
import { spacedText } from "@app/testing/dom";
import { itemPage, LIST_ID, listPage, pendingItem, shoppingList } from "./shopping-fixtures";
import { SHOPPING_ROUTES } from "./shopping.routes";

export const API = "/api/v1";
export const GROUPS_URL = `${API}/grupohogares`;
export const LISTS_URL = `${API}/listas-compras`;
export const membersUrl = (groupId = GROUP_ID) => `${GROUPS_URL}/${groupId}/miembros`;
export const MEMBERS_URL = membersUrl();
export const NOW_ISO = "2026-12-15T18:00:00Z";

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

export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

export function failure(status: number, code = "internal_server_error", details: unknown[] = []) {
    return {
        body: { error: { code, message: "backend text in english", ...(details.length > 0 ? { details } : {}) } },
        init: { status, statusText: "e" },
    };
}

export interface SetupOptions {
    role?: GlobalRole;
    me?: string;
    url?: string;
    auth?: ReturnType<typeof testAuth>;
    now?: string;
}

export async function setup(options: SetupOptions = {}) {
    const auth = options.auth ?? testAuth(options.role ?? "MEMBER", options.me ?? ANA_ID);
    const methods: string[] = [];
    const headers: string[] = [];
    const recorder: HttpInterceptorFn = (request, next) => {
        methods.push(`${request.method} ${request.url}`);
        headers.push(...request.headers.keys());
        return next(request);
    };
    const clock = { now: options.now ?? NOW_ISO };
    const realtime = fakeRealtime();
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "listas", children: SHOPPING_ROUTES },
                { path: "grupo", children: [] },
                { path: "gastos-grupo", children: [] },
            ]),
            provideHttpClient(withInterceptors([recorder, errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
            { provide: RealtimeClient, useValue: realtime.client },
            { provide: HOUSEHOLD_STORAGE, useValue: null },
            { provide: NOW, useValue: () => new Date(clock.now) },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const directory = TestBed.inject(MemberDirectory);
    directory.remember(ANA_ID, "Ana");
    directory.remember(LUIS_ID, "Luis");
    directory.remember(REA_ID, "Rea");
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(options.url ?? "/listas");
    return {
        harness,
        http,
        auth,
        methods,
        headers,
        clock,
        realtime,
        directory,
        el: harness.fixture.nativeElement as HTMLElement,
        fixture: harness.fixture,
        router: TestBed.inject(Router),
    };
}

export type Env = Awaited<ReturnType<typeof setup>>;

export async function flushGroups(env: Env, groups: Group[] = [group()]): Promise<void> {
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

export async function answer(env: Env, table: Table, replies: Replies = {}): Promise<Record<string, TestRequest[]>> {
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

export function rosterTable(members: Member[] = trio(), groupId = GROUP_ID): Table {
    return { [`members:${groupId}`]: { url: membersUrl(groupId), fallback: { data: members } } };
}

export const text = (element: Element | null | undefined) => (element ? spacedText(element) : "");
export const byTestId = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`[data-testid='${id}']`);
export const allByTestId = (root: ParentNode, id: string) => [
    ...root.querySelectorAll<HTMLElement>(`[data-testid='${id}']`),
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

export function must<T>(value: T | null | undefined): T {
    if (value === null || value === undefined) {
        throw new Error("Se esperaba un valor");
    }
    return value;
}

export function fillIn(root: ParentNode, label: string, value: string, fixture?: ComponentFixture<unknown>): void {
    const found = [...root.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(label));
    const input = root.querySelector<HTMLInputElement>(`#${found?.htmlFor ?? "-"}`);
    if (!input) {
        throw new Error(`Sin campo ${label}`);
    }
    input.value = value;
    input.dispatchEvent(new Event("input"));
    fixture?.detectChanges();
}

export const LIST_TABLE = (lists = listPage([shoppingList()])): Table => ({
    lists: { url: LISTS_URL, fallback: lists },
});

export const DETAIL_TABLE = (header = shoppingList({ itemCount: 1 }), items = itemPage([pendingItem()])): Table => ({
    header: { url: `${LISTS_URL}/${LIST_ID}`, fallback: header },
    items: { url: `${LISTS_URL}/${LIST_ID}/items`, fallback: items },
});

// Abre una ruta, responde grupos y reparte las respuestas en rondas porque unas peticiones nacen de otras.
export async function open(
    url: string,
    table: Table,
    options: SetupOptions = {},
    replies: Replies = {},
    groupId = GROUP_ID,
) {
    const env = await setup({ ...options, url });
    await flushGroups(env);
    const full = { ...rosterTable(trio(), groupId), ...table };
    const seen: Record<string, TestRequest[]> = {};
    for (let round = 0; round < 3; round++) {
        const found = await answer(env, full, replies);
        for (const [key, requests] of Object.entries(found)) {
            seen[key] = [...(seen[key] ?? []), ...requests];
        }
    }
    return { ...env, seen, table: full };
}

export async function openDetail(options: SetupOptions = {}, replies: Replies = {}, table: Table = DETAIL_TABLE()) {
    return open(`/listas/${LIST_ID}`, table, options, replies);
}

export { OTHER_GROUP_ID };
