import { Injectable, inject } from "@angular/core";
import type { SessionLifecycle } from "../auth";
import { PreferenceCatalogs } from "./preference-catalogs";
import { PreferencesService } from "./preferences.service";

@Injectable({ providedIn: "root" })
export class PreferencesLifecycle implements SessionLifecycle {
    private readonly preferences = inject(PreferencesService);
    private readonly catalogs = inject(PreferenceCatalogs);

    onStart(): Promise<void> {
        return this.preferences.load();
    }

    onEnd(): void {
        this.preferences.clear();
        this.catalogs.clear();
    }
}
