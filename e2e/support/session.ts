import { expect, type APIRequestContext, type APIResponse, type BrowserContext, type Page } from "@playwright/test";
import type { TestUser } from "./users";

export const REFRESH_COOKIE = "zx_refresh";
export const LIVE_COOKIE = "zx_live";
export const REFRESH_URL = "/api/v1/auth/refresh-token";
export const REVOKE_URL = "/api/v1/auth/refresh-token/revoke";

const RENEW_AT = "59:05";

export async function refreshCookie(context: BrowserContext): Promise<string | null> {
    const cookies = await context.cookies();
    return cookies.find((cookie) => cookie.name === REFRESH_COOKIE)?.value ?? null;
}

export function renewalCalls(page: Page): { count: () => number } {
    let total = 0;
    page.on("request", (request) => {
        if (request.method() === "POST" && new URL(request.url()).pathname === REFRESH_URL) {
            total += 1;
        }
    });
    return { count: () => total };
}

export function countRequests(page: Page, method: string, pathname: string): { count: () => number } {
    let total = 0;
    page.on("request", (request) => {
        if (request.method() === method && new URL(request.url()).pathname === pathname) {
            total += 1;
        }
    });
    return { count: () => total };
}

export function isRenewal(url: string, method: string): boolean {
    return method === "POST" && new URL(url).pathname === REFRESH_URL;
}

export async function rotate(page: Page): Promise<void> {
    const response = page.waitForResponse((candidate) => isRenewal(candidate.url(), candidate.request().method()));
    await page.clock.fastForward(RENEW_AT);
    expect((await response).status()).toBe(200);
}

export async function advanceToRenewal(page: Page): Promise<void> {
    await page.clock.fastForward(RENEW_AT);
}

export function apiRefresh(request: APIRequestContext, refreshToken: string): Promise<APIResponse> {
    return request.post(REFRESH_URL, { data: { refreshToken } });
}

export async function bodyLogin(
    request: APIRequestContext,
    user: TestUser,
): Promise<{ accessToken: string; refreshToken: string }> {
    const response = await request.post("/api/v1/auth/login", { data: { email: user.email, password: user.password } });
    expect(response.status()).toBe(200);
    const body = (await response.json()) as { accessToken: string; refreshToken: string };
    return { accessToken: body.accessToken, refreshToken: body.refreshToken };
}

export async function loginWithCookie(request: APIRequestContext, user: TestUser): Promise<string> {
    const response = await request.post("/api/v1/auth/login", {
        data: { email: user.email, password: user.password, refreshTransport: "cookie" },
    });
    expect(response.status()).toBe(200);
    return ((await response.json()) as { accessToken: string }).accessToken;
}

export function same(left: string | null | undefined, right: string | null | undefined): boolean {
    return left === right;
}
