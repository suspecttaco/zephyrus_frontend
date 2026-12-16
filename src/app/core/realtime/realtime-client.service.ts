import {
    DestroyRef,
    DOCUMENT,
    Injectable,
    InjectionToken,
    Injector,
    effect,
    inject,
    signal,
    untracked,
    type EffectRef,
} from "@angular/core";
import { API_BASE_URL } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { Subject, type Observable } from "rxjs";
import { UnreadCountService } from "../notifications/unread-count.service";
import { nextDelay } from "./backoff";
import {
    CLOSE,
    parseRealtimeMessage,
    REALTIME_LIMITS,
    type RealtimeMessage,
    type RealtimeStatus,
} from "./realtime-model";

export const WEBSOCKET_FACTORY = new InjectionToken<(url: string, protocols: string[]) => WebSocket>(
    "WEBSOCKET_FACTORY",
    {
        factory: () => (url, protocols) => {
            if (typeof WebSocket === "undefined") {
                throw new Error("WebSocket no disponible");
            }
            return new WebSocket(url, protocols);
        },
    },
);

export const REALTIME_RANDOM = new InjectionToken<() => number>("REALTIME_RANDOM", {
    factory: () => Math.random,
});

const HIDDEN_RESYNC_MS = 60_000;

@Injectable({ providedIn: "root" })
export class RealtimeClient {
    private readonly auth = inject(AuthService);
    private readonly document = inject(DOCUMENT);
    private readonly injector = inject(Injector);
    private readonly factory = inject(WEBSOCKET_FACTORY);
    private readonly random = inject(REALTIME_RANDOM);
    private readonly baseUrl = inject(API_BASE_URL);
    private readonly messages = new Subject<RealtimeMessage>();
    private readonly resynced = new Subject<void>();
    private readonly state = signal<RealtimeStatus>("idle");
    private readonly seen = new Set<string>();
    private readonly ring: string[] = [];
    private socket: WebSocket | null = null;
    private usedToken: string | null = null;
    private started = false;
    private everReady = false;
    private attempt = 0;
    private expiredRetried = false;
    private retryTimer: ReturnType<typeof setTimeout> | null = null;
    private readyTimer: ReturnType<typeof setTimeout> | null = null;
    private hiddenAt: number | null = null;
    private tokenEffect: EffectRef | null = null;

    readonly status = this.state.asReadonly();
    readonly messages$: Observable<RealtimeMessage> = this.messages.asObservable();
    readonly resynced$: Observable<void> = this.resynced.asObservable();

    constructor() {
        inject(DestroyRef).onDestroy(() => {
            this.stop();
        });
    }

    start(): void {
        if (this.started) {
            return;
        }
        this.started = true;
        this.document.addEventListener("visibilitychange", this.onVisibility);
        const view = this.document.defaultView;
        view?.addEventListener("online", this.onOnline);
        view?.addEventListener("offline", this.onOffline);
        this.onToken(this.auth.accessToken());
        this.tokenEffect = effect(
            () => {
                const token = this.auth.accessToken();
                untracked(() => {
                    this.onToken(token);
                });
            },
            { injector: this.injector },
        );
    }

    stop(): void {
        if (!this.started) {
            return;
        }
        this.started = false;
        this.tokenEffect?.destroy();
        this.tokenEffect = null;
        this.document.removeEventListener("visibilitychange", this.onVisibility);
        const view = this.document.defaultView;
        view?.removeEventListener("online", this.onOnline);
        view?.removeEventListener("offline", this.onOffline);
        this.clearTimers();
        this.closeSocket();
        this.usedToken = null;
        this.everReady = false;
        this.attempt = 0;
        this.expiredRetried = false;
        this.hiddenAt = null;
        this.forgetMessages();
        this.state.set("idle");
    }

    private readonly onVisibility = (): void => {
        if (this.document.visibilityState === "hidden") {
            this.hiddenAt = Date.now();
            if (this.socket === null && this.started) {
                this.clearRetry();
                this.state.set("paused");
            }
            return;
        }
        const hiddenFor = this.hiddenAt === null ? 0 : Date.now() - this.hiddenAt;
        this.hiddenAt = null;
        if (this.started && this.socket === null && this.auth.accessToken() !== null) {
            this.connect();
        } else if (hiddenFor >= HIDDEN_RESYNC_MS) {
            this.resynced.next();
        }
    };

    private readonly onOnline = (): void => {
        if (this.started && this.socket === null && this.auth.accessToken() !== null) {
            this.connect();
        }
    };

    private readonly onOffline = (): void => {
        if (this.started && this.socket === null) {
            this.state.set("reconnecting");
        }
    };

    private onToken(token: string | null): void {
        if (!this.started) {
            return;
        }
        if (token === null) {
            this.clearTimers();
            this.closeSocket();
            this.usedToken = null;
            this.everReady = false;
            this.attempt = 0;
            this.forgetMessages();
            this.state.set("idle");
            return;
        }
        if (token !== this.usedToken) {
            this.connect();
        }
    }

    private connect(): void {
        this.clearTimers();
        this.closeSocket();
        const token = this.auth.accessToken();
        if (!this.started || token === null) {
            return;
        }
        this.usedToken = token;
        this.state.set(this.attempt === 0 && !this.everReady ? "connecting" : "reconnecting");
        let socket: WebSocket;
        try {
            socket = this.factory(this.urlOf(), ["bearer", token]);
        } catch {
            this.state.set("paused");
            return;
        }
        this.socket = socket;
        socket.onmessage = (event: MessageEvent) => {
            this.onMessage(socket, event.data);
        };
        socket.onclose = (event: CloseEvent) => {
            this.onClose(socket, event.code);
        };
        this.readyTimer = setTimeout(() => {
            this.readyTimer = null;
            this.closeSocket();
            this.scheduleRetry();
        }, REALTIME_LIMITS.readyTimeoutMs);
    }

    private urlOf(): string {
        const { protocol, host } = this.document.location;
        return `${protocol === "https:" ? "wss:" : "ws:"}//${host}${this.baseUrl}/ws`;
    }

    private onMessage(socket: WebSocket, data: unknown): void {
        if (socket !== this.socket) {
            return;
        }
        const parsed = parseRealtimeMessage(data);
        if (parsed === null) {
            return;
        }
        if (parsed.kind === "ready") {
            this.clearReadyTimer();
            this.attempt = 0;
            this.expiredRetried = false;
            const reconnected = this.everReady;
            this.everReady = true;
            this.state.set("live");
            if (reconnected) {
                this.resynced.next();
            }
            return;
        }
        const key = `${parsed.message.type}:${parsed.message.id}`;
        if (this.seen.has(key)) {
            return;
        }
        this.seen.add(key);
        this.ring.push(key);
        if (this.ring.length > REALTIME_LIMITS.seenRing) {
            const oldest = this.ring.shift();
            if (oldest !== undefined) {
                this.seen.delete(oldest);
            }
        }
        this.messages.next(parsed.message);
    }

    private onClose(socket: WebSocket, code: number): void {
        if (socket !== this.socket) {
            return;
        }
        this.socket = null;
        this.clearReadyTimer();
        if (!this.started) {
            return;
        }
        this.state.set("reconnecting");
        if (code === CLOSE.expired && this.recoverExpired()) {
            return;
        }
        this.scheduleRetry(code === CLOSE.slow ? REALTIME_LIMITS.slowCloseFloorMs : 0);
    }

    // 4401: con el mismo token que se rechazó, una petición autenticada deja que el interceptor lo renueve o cierre la sesión.
    private recoverExpired(): boolean {
        const current = this.auth.accessToken();
        if (current === null) {
            this.state.set("idle");
            return true;
        }
        if (current !== this.usedToken) {
            this.connect();
            return true;
        }
        if (this.expiredRetried) {
            return false;
        }
        this.expiredRetried = true;
        const settle = () => {
            if (this.started && this.socket === null && this.retryTimer === null) {
                this.connect();
            }
        };
        void this.injector.get(UnreadCountService).refresh({ quiet: true }).then(settle, settle);
        return true;
    }

    private scheduleRetry(floorMs = 0): void {
        this.clearRetry();
        if (!this.started) {
            return;
        }
        if (this.document.visibilityState === "hidden") {
            this.state.set("paused");
            return;
        }
        this.state.set("reconnecting");
        const delay = Math.max(floorMs, nextDelay(this.attempt, this.random()));
        this.attempt++;
        this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            this.connect();
        }, delay);
    }

    private closeSocket(): void {
        const socket = this.socket;
        if (socket === null) {
            return;
        }
        this.socket = null;
        socket.onmessage = null;
        socket.onclose = null;
        try {
            socket.close(CLOSE.normal);
        } catch {
            // Un socket que ya cerró no necesita otro cierre.
        }
    }

    private forgetMessages(): void {
        this.seen.clear();
        this.ring.length = 0;
    }

    private clearRetry(): void {
        if (this.retryTimer !== null) {
            clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }
    }

    private clearReadyTimer(): void {
        if (this.readyTimer !== null) {
            clearTimeout(this.readyTimer);
            this.readyTimer = null;
        }
    }

    private clearTimers(): void {
        this.clearRetry();
        this.clearReadyTimer();
    }
}
