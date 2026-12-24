import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole, type SessionUser } from "@app/core/auth";
import {
    anaShare,
    directBalances,
    linePage,
    MARIANA_ID,
    marianaLines,
    netRows,
    planPayments,
    summaryFor,
} from "@app/core/balances/balances-fixtures";
import { HOUSEHOLD_STORAGE, type Group, type Member } from "@app/core/groups";
import { ANA_ID, group, GROUP_ID, groupPage, member, trio } from "@app/core/groups/group-fixtures";
import { NOW, TIME_ZONE } from "@app/shared";
import { spacedText } from "@app/testing/dom";
import { BALANCES_ROUTES } from "./balances.routes";

export const API = "/api/v1";
export const GROUPS_URL = `${API}/grupohogares`;
export const CATEGORIES_URL = `${API}/categoriagastos`;
export const BASE = `${API}/grupos/${GROUP_ID}`;

export const URLS = {
    nets: `${BASE}/balances`,
    plan: `${BASE}/deudas`,
    direct: `${BASE}/balance`,
    summary: `${BASE}/resumen`,
    mine: `${BASE}/mi-parte`,
    detail: `${BASE}/mi-parte/detalle`,
    categories: CATEGORIES_URL,
    members: `${GROUPS_URL}/${GROUP_ID}/miembros`,
} as const;

export type Key = keyof typeof URLS;
export type Reply = { body: unknown } | { fail: number; code?: string } | "hold";

export const FOUR: Member[] = [...trio(), member(MARIANA_ID, "MEMBER", { joinedAt: "2026-12-13T12:00:00.000Z" })];

export function categoryPage() {
    const names = ["Alimentos", "Renta", "Servicios", "Transporte", "Entretenimiento", "Salud", "Otros"];
    const data = names.map((name, index) => ({
        id: `c0000000-0000-4000-8000-00000000000${String(index + 1)}`,
        name,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
    }));
    return { data, page: 1, limit: 100, total: data.length, totalPages: 1 };
}

export function defaults(): Record<Key, unknown> {
    return {
        nets: { data: netRows() },
        plan: { data: planPayments() },
        direct: { data: directBalances() },
        summary: { data: summaryFor() },
        mine: { data: anaShare() },
        detail: linePage(marianaLines()),
        categories: categoryPage(),
        members: { data: FOUR },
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

export function failure(status: number, code = "internal_server_error") {
    return {
        body: { error: { code, message: "backend text in english" } },
        init: { status, statusText: "e" },
    };
}

export interface SetupOptions {
    role?: GlobalRole;
    me?: string;
    name?: string;
    url?: string;
    groups?: Group[];
    auth?: ReturnType<typeof testAuth>;
}

export async function setup(options: SetupOptions = {}) {
    const auth = options.auth ?? testAuth(options.role ?? "MEMBER", options.me ?? ANA_ID, options.name);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "balances", children: BALANCES_ROUTES },
                { path: "gastos-grupo/:id", children: [] },
                { path: "gastos-grupo", children: [] },
                { path: "grupo", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
            { provide: HOUSEHOLD_STORAGE, useValue: null },
            { provide: NOW, useValue: () => new Date("2026-12-15T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(options.url ?? "/balances");
    return {
        harness,
        http,
        auth,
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
        const { body, init } = failure(reply.fail, reply.code);
        request.flush(body, init);
        return;
    }
    request.flush((reply.body ?? fallback) as Record<string, unknown>);
}

export type Replies = Partial<Record<Key, Reply>>;

export async function answer(env: Env, replies: Replies = {}): Promise<Partial<Record<Key, TestRequest[]>>> {
    TestBed.tick();
    const seen: Partial<Record<Key, TestRequest[]>> = {};
    const fallbacks = defaults();
    for (const key of Object.keys(URLS) as Key[]) {
        const reply = replies[key];
        if (reply === "hold") {
            continue;
        }
        const matched = env.http.match((r) => r.url === URLS[key]);
        seen[key] = matched;
        for (const request of matched) {
            respond(request, reply ?? { body: fallbacks[key] }, fallbacks[key]);
        }
    }
    await settle(env.fixture);
    return seen;
}

const held: Replies = {
    nets: "hold",
    plan: "hold",
    direct: "hold",
    summary: "hold",
    detail: "hold",
    categories: "hold",
    members: "hold",
};

export async function open(options: SetupOptions = {}, replies: Replies = {}) {
    const env = await setup(options);
    await flushGroups(env, options.groups);
    const seen = await answer(env, replies);
    // El roster llega tras el primer vaciado y recién entonces se pide «mi-parte».
    const later = await answer(env, { ...held, mine: replies.mine });
    seen.mine = [...(seen.mine ?? []), ...(later.mine ?? [])];
    return { ...env, seen };
}

export const text = (element: Element | null | undefined) => (element ? spacedText(element) : "");

export const buttons = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("button")];

export function params(request: TestRequest): Record<string, string | null> {
    return Object.fromEntries(request.request.params.keys().map((key) => [key, request.request.params.get(key)]));
}

export function resetBody(): void {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
}
