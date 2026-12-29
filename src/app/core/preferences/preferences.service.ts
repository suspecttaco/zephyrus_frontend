import { DestroyRef, DOCUMENT, Injectable, InjectionToken, inject, signal } from "@angular/core";
import { firstValueFrom, timeout } from "rxjs";
import { ApiError, describeApiError } from "../api";
import { AuthService } from "../auth";
import { ThemeService, type Palette } from "../theme";
import { resetFormat, setFormat } from "@app/shared/format/format-settings";
import { ToastService } from "@app/shared/toast/toast.service";
import { PREFERENCES_KEY, PreferencesCache, parseCachedPreferences } from "./preferences-cache";
import { PreferencesApi } from "./preferences-api";
import {
    FACTORY_PREFERENCES,
    normalizePreferences,
    REMINDER_KEYS,
    type ConfirmedPreferences,
    type PreferencesChange,
    type ReminderChange,
    type ThemePreference,
} from "./preferences.model";

export type PreferencesStatus = "idle" | "loading" | "ready" | "failed";
export type SaveResult = { ok: true } | { ok: false; error: unknown };

export const LOAD_TIMEOUT_MS = 3000;
export const THEME_SAVE_ERROR = "No se pudo guardar el tema en tu cuenta.";
export const PALETTE_SAVE_ERROR = "No se pudo guardar la paleta en tu cuenta.";

export const COLOR_SCHEME_QUERY = new InjectionToken<MediaQueryList | null>("COLOR_SCHEME_QUERY", {
    factory: () =>
        typeof globalThis.matchMedia === "function" ? globalThis.matchMedia("(prefers-color-scheme: dark)") : null,
});

interface PendingSave {
    change: PreferencesChange;
    // true cuando el tema o la paleta ya se aplicaron al instante y, si el servidor los rechaza, hay que devolverlos.
    optimistic: boolean;
    waiters: ((result: SaveResult) => void)[];
}

@Injectable({ providedIn: "root" })
export class PreferencesService {
    private readonly auth = inject(AuthService);
    private readonly api = inject(PreferencesApi);
    private readonly cache = inject(PreferencesCache);
    private readonly theme = inject(ThemeService);
    private readonly toasts = inject(ToastService);
    private readonly colorScheme = inject(COLOR_SCHEME_QUERY);

    private readonly statusState = signal<PreferencesStatus>("idle");
    private readonly confirmedState = signal<ConfirmedPreferences>(FACTORY_PREFERENCES);
    private readonly savingState = signal(false);

    private epoch = 0;
    private loading: Promise<void> | null = null;
    private pending: PendingSave | null = null;
    private inflight = false;
    private followingSystem = false;

    readonly status = this.statusState.asReadonly();
    readonly confirmed = this.confirmedState.asReadonly();
    readonly saving = this.savingState.asReadonly();

    constructor() {
        const onSystemChange = () => {
            if (this.followingSystem) {
                this.theme.set(this.systemTheme());
            }
        };
        this.colorScheme?.addEventListener("change", onSystemChange);
        const view = inject(DOCUMENT).defaultView;
        const onStorage = (event: StorageEvent) => {
            if (event.key === PREFERENCES_KEY) {
                this.applyFromOtherTab(event.newValue);
            }
        };
        view?.addEventListener("storage", onStorage);
        inject(DestroyRef).onDestroy(() => {
            this.colorScheme?.removeEventListener("change", onSystemChange);
            view?.removeEventListener("storage", onStorage);
        });
    }

    load(): Promise<void> {
        this.loading ??= this.doLoad().finally(() => {
            this.loading = null;
        });
        return this.loading;
    }

    // `timeZone: null` reinicia la zona al defecto del servidor.
    saveFormat(changes: { currency?: string; locale?: string; timeZone?: string | null }): Promise<SaveResult> {
        return this.request(changes, false);
    }

    saveReminder(change: ReminderChange): Promise<SaveResult> {
        return this.request(change, false);
    }

    setDark(dark: boolean): void {
        this.stopFollowingSystem();
        this.theme.set(dark ? "dark" : "light");
        void this.request({ theme: dark ? "DARK" : "LIGHT" }, true);
    }

    setPalette(palette: Palette): void {
        this.theme.setPalette(palette);
        void this.request({ palette }, true);
    }

    reset(): Promise<SaveResult> {
        return this.request({ currency: null, locale: null, theme: null, palette: null }, false);
    }

    clear(): void {
        this.epoch++;
        const dropped = this.pending;
        this.pending = null;
        this.savingState.set(false);
        for (const waiter of dropped?.waiters ?? []) {
            waiter({ ok: false, error: new Error("session ended") });
        }
        this.stopFollowingSystem();
        this.statusState.set("idle");
        this.confirmedState.set(FACTORY_PREFERENCES);
        this.cache.clear();
        resetFormat();
    }

    private async doLoad(): Promise<void> {
        const user = this.auth.user();
        if (user === null) {
            this.clear();
            return;
        }
        const epoch = this.epoch;
        this.statusState.set("loading");
        try {
            const raw = await firstValueFrom(this.api.get(user.id).pipe(timeout(LOAD_TIMEOUT_MS)));
            if (epoch !== this.epoch) {
                return;
            }
            const loaded = normalizePreferences(raw);
            // Con updatedAt nulo el servidor no tiene opinión: el tema y la paleta locales se conservan.
            if (loaded.updatedAt === null) {
                loaded.palette = this.theme.palette();
            } else {
                this.applyTheme(loaded.theme, false, loaded.palette);
            }
            this.adopt(user.id, loaded);
            this.statusState.set("ready");
        } catch {
            if (epoch !== this.epoch) {
                return;
            }
            const cached = this.cache.read(user.id);
            const kept = { ...FACTORY_PREFERENCES, ...cached, palette: this.theme.palette() };
            this.confirmedState.set(kept);
            setFormat(kept);
            this.statusState.set("failed");
        }
    }

    private request(change: PreferencesChange, optimistic: boolean): Promise<SaveResult> {
        return new Promise((resolve) => {
            const current = this.pending;
            this.pending = {
                change: { ...current?.change, ...change },
                optimistic: (current?.optimistic ?? false) || optimistic,
                waiters: [...(current?.waiters ?? []), resolve],
            };
            this.savingState.set(true);
            if (!this.inflight) {
                void this.flush();
            }
        });
    }

    private async flush(): Promise<void> {
        this.inflight = true;
        try {
            while (this.pending !== null) {
                const { change, optimistic, waiters } = this.pending;
                this.pending = null;
                const result = await this.send(change, optimistic);
                for (const waiter of waiters) {
                    waiter(result);
                }
            }
        } finally {
            this.inflight = false;
            this.savingState.set(this.pending !== null);
        }
    }

    private async send(change: PreferencesChange, optimistic: boolean): Promise<SaveResult> {
        const user = this.auth.user();
        if (user === null) {
            return { ok: false, error: new Error("no session") };
        }
        const body = this.diff(change);
        if (Object.keys(body).length === 0) {
            return { ok: true };
        }
        const sentTheme = body.theme !== undefined;
        const sentPalette = body.palette !== undefined;
        if (this.confirmedState().updatedAt === null) {
            // Primer guardado de la cuenta: sin esto el tema y la paleta locales se perderían al crear la fila.
            if (!sentTheme) {
                body.theme = this.theme.isDark() ? "DARK" : "LIGHT";
            }
            if (!sentPalette && this.theme.palette() !== "bosque") {
                body.palette = this.theme.palette();
            }
        }
        const epoch = this.epoch;
        try {
            const response = normalizePreferences(await firstValueFrom(this.api.update(user.id, body)));
            if (epoch !== this.epoch) {
                return { ok: true };
            }
            this.adopt(user.id, response);
            // Lo que ya se pidió después manda sobre esta respuesta.
            const next = this.pending?.change;
            const palette = next?.palette === undefined ? response.palette : undefined;
            if (next?.theme === undefined) {
                this.applyTheme(response.theme, true, palette);
            } else if (palette !== undefined) {
                this.theme.setPalette(palette);
            }
            return { ok: true };
        } catch (error) {
            if (epoch === this.epoch && optimistic) {
                // Un valor pedido después del que falló manda: no se pisa con el confirmado.
                if (sentTheme && this.pending?.change.theme === undefined) {
                    this.applyTheme(this.confirmedState().theme);
                    this.warn(THEME_SAVE_ERROR, error);
                }
                if (sentPalette && this.pending?.change.palette === undefined) {
                    this.theme.setPalette(this.confirmedState().palette);
                    this.warn(PALETTE_SAVE_ERROR, error);
                }
            }
            return { ok: false, error };
        }
    }

    private diff(change: PreferencesChange): PreferencesChange {
        const confirmed = this.confirmedState();
        const body: PreferencesChange = {};
        for (const key of ["currency", "locale", "timeZone", "theme", ...REMINDER_KEYS] as const) {
            const value = change[key];
            if (value === undefined) {
                continue;
            }
            if (value === null || value !== confirmed[key]) {
                (body as Record<string, unknown>)[key] = value;
            }
        }
        // La paleta no se compara con lo confirmado: otra pestaña la muestra antes de que llegue su confirmación.
        if (change.palette !== undefined) {
            body.palette = change.palette;
        }
        return body;
    }

    private adopt(userId: string, preferences: ConfirmedPreferences): void {
        this.confirmedState.set(preferences);
        setFormat({ locale: preferences.locale, currency: preferences.currency, timeZone: preferences.timeZone });
        this.cache.write(userId, preferences);
    }

    private warn(message: string, error: unknown): void {
        if (!(error instanceof ApiError && error.status === 401)) {
            const detail = error instanceof ApiError ? describeApiError(error) : null;
            this.toasts.show({ variant: "error", message: detail === null ? message : `${message} ${detail}` });
        }
    }

    // Tema y paleta del servidor entran juntos, con un solo fundido.
    private applyTheme(theme: ThemePreference, animate = true, palette?: Palette): void {
        this.stopFollowingSystem();
        this.followingSystem = theme === "SYSTEM";
        const resolved = theme === "SYSTEM" ? this.systemTheme() : theme === "DARK" ? "dark" : "light";
        this.theme.apply({ theme: resolved, palette }, animate);
    }

    private systemTheme(): "light" | "dark" {
        return this.colorScheme?.matches === true ? "dark" : "light";
    }

    private stopFollowingSystem(): void {
        this.followingSystem = false;
    }

    private applyFromOtherTab(raw: string | null): void {
        const user = this.auth.user();
        const parsed = user === null ? null : parseCachedPreferences(raw, user.id);
        if (parsed === null) {
            return;
        }
        setFormat(parsed);
        this.confirmedState.update((current) => ({ ...current, ...parsed }));
        // La vista ya la cambió ThemeService; aquí solo se decide si esta pestaña sigue al sistema.
        if (parsed.theme !== undefined) {
            this.followingSystem = parsed.theme === "SYSTEM";
        }
    }
}
