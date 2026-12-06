import { Injectable, Injector, computed, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { ApiClient, type components } from "@app/core/api";
import { firstValueFrom, timeout } from "rxjs";
import { safeReturnUrl } from "./return-url";
import { ROLE_ORDER, type GlobalRole } from "./roles";
import { SessionStore, type StoredSession } from "./session-store";

export type AuthStatus = "checking" | "authenticated" | "anonymous";
export type SessionUser = components["schemas"]["User"];

const RESTORE_TIMEOUT_MS = 8000;
const MAX_TIMER_MS = 2 ** 31 - 1;

@Injectable({ providedIn: "root" })
export class AuthService {
    private readonly injector = inject(Injector);
    private readonly store = inject(SessionStore);
    private readonly router = inject(Router);

    private readonly session = signal<StoredSession | null>(null);
    private readonly statusState = signal<AuthStatus>("anonymous");
    private readonly userState = signal<SessionUser | null>(null);
    private timer: ReturnType<typeof setTimeout> | null = null;

    readonly status = this.statusState.asReadonly();
    readonly user = this.userState.asReadonly();
    readonly role = computed<GlobalRole | null>(() => this.userState()?.role ?? null);
    readonly isAuthenticated = computed(() => this.statusState() === "authenticated");

    accessToken(): string | null {
        return this.session()?.accessToken ?? null;
    }

    async restore(): Promise<void> {
        const stored = this.store.read();
        if (!stored) {
            this.setAnonymous();
            return;
        }
        if (stored.expiresAt <= Date.now()) {
            this.store.clear();
            this.setAnonymous();
            return;
        }
        this.statusState.set("checking");
        try {
            const user = await firstValueFrom(
                this.api.get("/auth/me", { headers: bearer(stored.accessToken) }).pipe(timeout(RESTORE_TIMEOUT_MS)),
            );
            this.session.set(stored);
            this.userState.set(user);
            this.statusState.set("authenticated");
            this.schedule(stored.expiresAt);
        } catch {
            this.store.clear();
            this.setAnonymous();
        }
    }

    async login(input: { email: string; password: string }): Promise<void> {
        this.applySession(await firstValueFrom(this.api.post("/auth/login", { body: input })));
    }

    async register(input: { name: string; email: string; password: string }): Promise<void> {
        this.applySession(await firstValueFrom(this.api.post("/auth/register", { body: input })));
    }

    async logout(): Promise<void> {
        const token = this.accessToken();
        if (token === null) {
            return;
        }
        this.setAnonymous();
        this.store.clear();
        void this.router.navigate(["/acceso"]);
        try {
            await firstValueFrom(this.api.post("/auth/logout", { body: {}, headers: bearer(token) }));
        } catch {
            // El cierre local ya ocurrió; un fallo del servidor no debe revivir ni bloquear la salida.
        }
    }

    expire(): void {
        if (this.statusState() === "anonymous") {
            return;
        }
        const current = this.router.url;
        const target = safeReturnUrl(current);
        this.store.clear();
        this.setAnonymous();
        void this.router.navigate(["/acceso"], {
            queryParams: { motivo: "expirada", retorno: target && target !== "/" ? target : null },
        });
    }

    // Punto de enganche de la renovación de sesión (N55): aquí iría el refresh antes de expirar.
    handleUnauthorized(tokenUsed: string): void {
        if (tokenUsed === this.accessToken()) {
            this.expire();
        }
    }

    updateUser(user: SessionUser): void {
        if (this.statusState() === "authenticated") {
            this.userState.set(user);
        }
    }

    hasRole(...roles: GlobalRole[]): boolean {
        const role = this.role();
        return role !== null && roles.includes(role);
    }

    atLeast(role: GlobalRole): boolean {
        const current = this.role();
        return current !== null && ROLE_ORDER[current] >= ROLE_ORDER[role];
    }

    private get api(): ApiClient {
        return this.injector.get(ApiClient);
    }

    private applySession(response: components["schemas"]["AuthSession"]): void {
        const session = { accessToken: response.accessToken, expiresAt: Date.now() + response.expiresIn * 1000 };
        this.store.write(session);
        this.session.set(session);
        this.userState.set(response.user);
        this.statusState.set("authenticated");
        this.schedule(session.expiresAt);
    }

    private setAnonymous(): void {
        this.cancelTimer();
        this.session.set(null);
        this.userState.set(null);
        this.statusState.set("anonymous");
    }

    private schedule(expiresAt: number): void {
        this.cancelTimer();
        this.timer = setTimeout(
            () => {
                this.timer = null;
                if (Date.now() < expiresAt) {
                    this.schedule(expiresAt);
                } else {
                    this.expire();
                }
            },
            Math.min(MAX_TIMER_MS, Math.max(0, expiresAt - Date.now())),
        );
    }

    private cancelTimer(): void {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }
}

function bearer(token: string): Record<string, string> {
    return { Authorization: `Bearer ${token}` };
}
