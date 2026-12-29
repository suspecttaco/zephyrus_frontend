import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, Injector, computed, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { ApiClient, ApiError, type components } from "@app/core/api";
import { ConnectionMonitor, ServerWake } from "@app/core/connection";
import { PendingCode } from "@app/core/invitations/pending-code";
import { firstValueFrom, timeout } from "rxjs";
import { AuthChannel } from "./auth-channel";
import { safeReturnUrl } from "./return-url";
import { ROLE_ORDER, type GlobalRole } from "./roles";
import { SessionHint } from "./session-hint";
import { SESSION_LIFECYCLE } from "./session-lifecycle";
import { SessionStore, type StoredSession } from "./session-store";
import { TokenRenewer } from "./token-renewer";

export type AuthStatus = "checking" | "authenticated" | "anonymous";
export type SessionUser = components["schemas"]["User"];
export type RestorePhase = "restoring" | "unreachable" | "done";
export type EndReason = "expirada" | "terminada";
export type ExternalSignInResult = "ok" | "denied" | "failed";
export type UnauthorizedResolution =
    { kind: "token"; token: string } | { kind: "ended" } | { kind: "failed"; error: ApiError };

type AuthSession = components["schemas"]["AuthSession"];

const RESTORE_TIMEOUT_MS = 70_000;
const MAX_TIMER_MS = 2 ** 31 - 1;
const MAX_LEAD_MS = 60_000;
const LEAD_FRACTION = 0.2;
const TRANSIENT_BACKOFF_MS = [15_000, 30_000, 60_000] as const;

// Con un modal abierto, navegar solo a `/acceso` arrastra la salida auxiliar del shell y la navegación no llega.
const ACCESS = [{ outlets: { primary: ["acceso"], modal: null } }];

@Injectable({ providedIn: "root" })
export class AuthService {
    private readonly injector = inject(Injector);
    private readonly store = inject(SessionStore);
    private readonly router = inject(Router);
    private readonly hint = inject(SessionHint);
    private readonly channel = inject(AuthChannel);
    private readonly document = inject(DOCUMENT);
    private readonly pendingCode = inject(PendingCode);

    private readonly session = signal<StoredSession | null>(null);
    private readonly statusState = signal<AuthStatus>("anonymous");
    private readonly userState = signal<SessionUser | null>(null);
    private readonly phaseState = signal<RestorePhase>("done");
    private settleReady: () => void = () => undefined;
    private timer: ReturnType<typeof setTimeout> | null = null;
    private renewAt = 0;
    private pendingRenew = false;
    private backoffIndex = 0;
    private epoch = 0;
    private inflight: Promise<UnauthorizedResolution> | null = null;
    private replacing: Promise<unknown> | null = null;

    readonly status = this.statusState.asReadonly();
    readonly restorePhase = this.phaseState.asReadonly();
    // Se resuelve al acabar en autenticado o anónimo, no mientras el servidor no responde.
    readonly ready = new Promise<void>((resolve) => {
        this.settleReady = resolve;
    });
    readonly user = this.userState.asReadonly();
    readonly role = computed<GlobalRole | null>(() => this.userState()?.role ?? null);
    readonly isAuthenticated = computed(() => this.statusState() === "authenticated");

    constructor() {
        const onVisibility = () => {
            if (
                this.document.visibilityState !== "hidden" &&
                this.statusState() === "authenticated" &&
                (this.pendingRenew || Date.now() >= this.renewAt)
            ) {
                this.pendingRenew = false;
                this.renewInBackground();
            }
        };
        this.document.addEventListener("visibilitychange", onVisibility);
        inject(DestroyRef).onDestroy(() => {
            this.document.removeEventListener("visibilitychange", onVisibility);
            this.cancelTimer();
        });
        this.channel.onLogout(() => {
            if (this.statusState() !== "anonymous") {
                this.pendingCode.clear();
                this.dropSession();
                this.finishRestore();
                void this.router.navigate(ACCESS);
            }
        });
    }

    accessToken(): string | null {
        return this.session()?.accessToken ?? null;
    }

    async restore(): Promise<void> {
        try {
            if (await this.restoreSession()) {
                this.finishRestore();
            } else {
                this.phaseState.set("unreachable");
            }
        } catch {
            this.setAnonymous();
            this.finishRestore();
        }
    }

    async retryRestore(): Promise<void> {
        if (this.phaseState() === "unreachable") {
            await this.restore();
        }
    }

    async login(input: { email: string; password: string; remember?: boolean }): Promise<void> {
        const response = await firstValueFrom(
            this.api.post("/auth/login", {
                body: { email: input.email, password: input.password, refreshTransport: "cookie" },
            }),
        );
        this.startSession(response, input.remember === true);
        await this.notifyStart(response.user);
    }

    async register(input: { name: string; email: string; password: string; remember?: boolean }): Promise<void> {
        const response = await firstValueFrom(
            this.api.post("/auth/register", {
                body: {
                    name: input.name,
                    email: input.email,
                    password: input.password,
                    refreshTransport: "cookie",
                },
            }),
        );
        this.startSession(response, input.remember === true);
        await this.notifyStart(response.user);
    }

    // La cookie de renovación ya la puso el servidor al volver del proveedor.
    async completeExternalSignIn(remember: boolean): Promise<ExternalSignInResult> {
        await this.ready;
        const epoch = this.epoch;
        const outcome = await this.renewer.request(() => epoch === this.epoch);
        if (epoch !== this.epoch) {
            return "denied";
        }
        if (outcome.kind !== "renewed") {
            return outcome.kind === "failed" ? "failed" : "denied";
        }
        this.startSession(outcome.session, remember);
        await this.notifyStart(outcome.session.user);
        return "ok";
    }

    async logout(): Promise<void> {
        const token = this.accessToken();
        if (token === null && this.hint.read() === null) {
            return;
        }
        this.pendingCode.clear();
        this.dropSession();
        const epoch = this.epoch;
        this.channel.postLogout();
        void this.router.navigate(ACCESS);
        await Promise.allSettled([
            token === null
                ? Promise.resolve()
                : firstValueFrom(this.api.post("/auth/logout", { body: {}, headers: bearer(token) })),
            this.renewer.revoke(() => epoch === this.epoch),
        ]);
    }

    expire(reason: EndReason = "expirada"): void {
        if (this.statusState() === "anonymous") {
            return;
        }
        this.endSession(reason);
    }

    async handleUnauthorized(tokenUsed: string): Promise<UnauthorizedResolution> {
        const current = this.accessToken();
        if (current === null) {
            return { kind: "ended" };
        }
        if (tokenUsed !== current) {
            return { kind: "token", token: current };
        }
        return this.renew();
    }

    updateUser(user: SessionUser): void {
        if (this.statusState() === "authenticated") {
            this.userState.set(user);
        }
    }

    replaceSession(send: () => Promise<AuthSession>): Promise<void> {
        return this.hold(async (epoch) => {
            const session = await send();
            if (epoch === this.epoch) {
                this.applySession(session);
            }
        });
    }

    // Sin navegar ni llamar a logout: el servidor ya revocó todo y quien borra decide a dónde ir.
    closeDeletedAccount(send: () => Promise<void>): Promise<void> {
        return this.hold(async () => {
            await send();
            this.pendingCode.clear();
            this.dropSession();
            this.channel.postLogout();
        });
    }

    // El servidor revoca la sesión vigente antes de responder: las renovaciones que pidan los 401 esperan a `run`.
    private async hold(run: (epoch: number) => Promise<void>): Promise<void> {
        await this.inflight;
        const epoch = this.epoch;
        this.cancelTimer();
        const done = this.renewer.exclusive(() => run(epoch));
        const settle = () => {
            this.replacing = null;
        };
        this.replacing = done.then(settle, settle);
        try {
            await done;
        } catch (error) {
            if (epoch === this.epoch) {
                this.arm();
            }
            throw error;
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

    private get renewer(): TokenRenewer {
        return this.injector.get(TokenRenewer);
    }

    private get wake(): ServerWake {
        return this.injector.get(ServerWake);
    }

    private finishRestore(): void {
        if (this.phaseState() !== "done") {
            this.phaseState.set("done");
            this.injector.get(ConnectionMonitor).dismissRecovered();
        }
        this.settleReady();
    }

    // false: el servidor no respondió y la sesión guardada se conserva para reintentar.
    private async restoreSession(): Promise<boolean> {
        const stored = this.store.read();
        if (stored && stored.expiresAt > Date.now()) {
            this.statusState.set("checking");
            this.phaseState.set("restoring");
            const epoch = this.epoch;
            if (!this.wake.isWarm() && !(await this.wake.ensureAwake())) {
                return epoch !== this.epoch;
            }
            if (epoch !== this.epoch) {
                return true;
            }
            try {
                const user = await firstValueFrom(
                    this.api.get("/auth/me", { headers: bearer(stored.accessToken) }).pipe(timeout(RESTORE_TIMEOUT_MS)),
                );
                if (epoch !== this.epoch) {
                    return true;
                }
                this.session.set(stored);
                this.userState.set(user);
                this.statusState.set("authenticated");
                this.schedule(stored.expiresAt, stored.expiresAt - Date.now());
                await this.notifyStart(user);
                return true;
            } catch (error) {
                if (epoch !== this.epoch) {
                    return true;
                }
                const status = error instanceof ApiError ? error.status : 0;
                if (status === 400 || status === 415) {
                    this.store.clear();
                    this.setAnonymous();
                    return true;
                }
                if (status !== 401) {
                    return false;
                }
                this.store.clear();
            }
        } else if (stored) {
            this.store.clear();
        }
        return this.restoreFromCookie();
    }

    private async restoreFromCookie(): Promise<boolean> {
        const mode = this.hint.read();
        if (mode === null) {
            this.setAnonymous();
            return true;
        }
        this.phaseState.set("restoring");
        if (mode === "browser" && !this.hint.browserAlive()) {
            // El marcador se conserva hasta que la revocación tenga éxito: si falla, la siguiente apertura la reintenta.
            // Si entretanto otra pestaña inició sesión, su cookie no se revoca.
            if (await this.renewer.revoke(() => this.hint.read() === "browser" && !this.hint.browserAlive())) {
                this.hint.clear();
            }
            this.setAnonymous();
            return true;
        }
        this.statusState.set("checking");
        const result = await this.renew(true);
        if (result.kind === "failed") {
            return false;
        }
        if (result.kind === "ended") {
            this.setAnonymous();
            return true;
        }
        const user = this.userState();
        if (user !== null) {
            await this.notifyStart(user);
        }
        return true;
    }

    private startSession(response: AuthSession, remember: boolean): void {
        this.epoch++;
        this.applySession(response);
        this.hint.write(remember ? "remember" : "browser");
    }

    private applySession(response: AuthSession): void {
        const session = { accessToken: response.accessToken, expiresAt: Date.now() + response.expiresIn * 1000 };
        this.store.write(session);
        this.session.set(session);
        this.userState.set(response.user);
        this.statusState.set("authenticated");
        this.backoffIndex = 0;
        this.schedule(session.expiresAt, response.expiresIn * 1000);
    }

    private renew(silent = false): Promise<UnauthorizedResolution> {
        this.inflight ??= this.doRenew(silent).finally(() => {
            this.inflight = null;
        });
        return this.inflight;
    }

    private async doRenew(silent: boolean): Promise<UnauthorizedResolution> {
        const epoch = this.epoch;
        if (this.replacing) {
            const previous = this.accessToken();
            await this.replacing;
            const current = this.accessToken();
            if (current !== null && current !== previous) {
                return { kind: "token", token: current };
            }
        }
        const outcome = await this.renewer.request(() => epoch === this.epoch);
        if (epoch !== this.epoch) {
            return { kind: "ended" };
        }
        if (outcome.kind === "renewed") {
            this.applySession(outcome.session);
            if (this.hint.read() === "browser") {
                this.hint.markBrowserAlive();
            }
            return { kind: "token", token: outcome.session.accessToken };
        }
        if (outcome.kind === "failed") {
            return { kind: "failed", error: outcome.error };
        }
        if (silent) {
            this.dropSession();
        } else {
            this.expire(outcome.reason === "denied" ? "terminada" : "expirada");
        }
        return { kind: "ended" };
    }

    private endSession(reason: EndReason): void {
        const target = safeReturnUrl(this.router.url.replace(/\([^)]*\)/g, ""));
        this.dropSession();
        void this.router.navigate(ACCESS, {
            queryParams: { motivo: reason, retorno: target && target !== "/" ? target : null },
        });
    }

    private dropSession(): void {
        this.epoch++;
        this.store.clear();
        this.hint.clear();
        this.setAnonymous();
    }

    private setAnonymous(): void {
        this.cancelTimer();
        this.session.set(null);
        this.userState.set(null);
        this.statusState.set("anonymous");
        this.notifyEnd();
    }

    // Una renovación de token no es un inicio de sesión: solo login, registro y restauración llaman aquí.
    private async notifyStart(user: SessionUser): Promise<void> {
        for (const hook of this.injector.get(SESSION_LIFECYCLE, [])) {
            try {
                await hook.onStart(user);
            } catch {
                // Un gancho que falla no debe romper la sesión.
            }
        }
    }

    private notifyEnd(): void {
        for (const hook of this.injector.get(SESSION_LIFECYCLE, [])) {
            try {
                hook.onEnd();
            } catch {
                // Ídem.
            }
        }
    }

    private schedule(expiresAt: number, windowMs: number): void {
        const lead = Math.min(MAX_LEAD_MS, windowMs * LEAD_FRACTION);
        this.renewAt = expiresAt - lead;
        this.pendingRenew = false;
        this.arm();
    }

    private arm(): void {
        this.cancelTimer();
        this.timer = setTimeout(
            () => {
                this.timer = null;
                if (Date.now() < this.renewAt) {
                    this.arm();
                } else if (this.document.visibilityState === "hidden") {
                    this.pendingRenew = true;
                } else {
                    this.renewInBackground();
                }
            },
            Math.min(MAX_TIMER_MS, Math.max(0, this.renewAt - Date.now())),
        );
    }

    private renewInBackground(): void {
        void this.renew().then((result) => {
            if (result.kind === "failed") {
                this.retryLater();
            }
        });
    }

    private retryLater(): void {
        const expiresAt = this.session()?.expiresAt;
        if (this.statusState() !== "authenticated" || expiresAt === undefined) {
            return;
        }
        const remaining = expiresAt - Date.now();
        if (remaining <= 0) {
            return;
        }
        const step = TRANSIENT_BACKOFF_MS[Math.min(this.backoffIndex, TRANSIENT_BACKOFF_MS.length - 1)] ?? 0;
        this.backoffIndex++;
        this.renewAt = Date.now() + Math.min(step, remaining);
        this.arm();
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
