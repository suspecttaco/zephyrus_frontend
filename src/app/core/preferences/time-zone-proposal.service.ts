import { Injectable, InjectionToken, computed, inject, signal } from "@angular/core";
import { AuthService } from "../auth";
import { PreferenceCatalogs } from "./preference-catalogs";
import { PREFERENCES_STORAGE } from "./preferences-cache";
import { PreferencesService } from "./preferences.service";
import { browserZoneProposal, readDismissed, serializeDismissed, TIME_ZONE_PROMPT_KEY } from "./time-zone-model";

export const BROWSER_TIME_ZONE = new InjectionToken<string | null>("BROWSER_TIME_ZONE", {
    factory: () => {
        try {
            return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
        } catch {
            return null;
        }
    },
});

@Injectable({ providedIn: "root" })
export class TimeZoneProposal {
    private readonly auth = inject(AuthService);
    private readonly preferences = inject(PreferencesService);
    private readonly catalogs = inject(PreferenceCatalogs);
    private readonly browser = inject(BROWSER_TIME_ZONE);
    private readonly storage = inject(PREFERENCES_STORAGE);

    private readonly dismissedState = signal<{ userId: string; zones: readonly string[] } | null>(null);
    private readonly savingState = signal(false);
    private readonly failedState = signal(false);

    readonly saving = this.savingState.asReadonly();
    readonly failed = this.failedState.asReadonly();

    // Todo menos el catálogo: sirve para saber si vale la pena pedirlo (419 entradas) antes de cada sesión.
    readonly candidate = computed(() => {
        const user = this.auth.user();
        if (user === null || this.preferences.status() !== "ready") {
            return null;
        }
        return browserZoneProposal({
            effective: this.preferences.confirmed().timeZone,
            browser: this.browser,
            catalog: this.browser === null ? [] : [this.browser],
            dismissed: this.dismissed(user.id),
        });
    });

    readonly proposal = computed(() => {
        const zone = this.candidate();
        const catalog = this.catalogs.timeZones();
        return zone !== null && catalog.status === "ready" && catalog.items.some((item) => item.value === zone)
            ? zone
            : null;
    });

    async accept(): Promise<void> {
        const zone = this.proposal();
        if (zone === null || this.savingState()) {
            return;
        }
        this.failedState.set(false);
        this.savingState.set(true);
        const result = await this.preferences.saveFormat({ timeZone: zone });
        this.savingState.set(false);
        this.failedState.set(!result.ok);
    }

    dismiss(): void {
        const user = this.auth.user();
        const zone = this.candidate();
        if (user === null || zone === null) {
            return;
        }
        const zones = [...this.dismissed(user.id), zone];
        this.dismissedState.set({ userId: user.id, zones });
        this.failedState.set(false);
        try {
            this.storage?.setItem(TIME_ZONE_PROMPT_KEY, serializeDismissed(user.id, zones));
        } catch {
            // Sin almacenamiento el rechazo dura lo que dure la página.
        }
    }

    private dismissed(userId: string): readonly string[] {
        const local = this.dismissedState();
        if (local?.userId === userId) {
            return local.zones;
        }
        try {
            return readDismissed(this.storage?.getItem(TIME_ZONE_PROMPT_KEY), userId);
        } catch {
            return [];
        }
    }
}
