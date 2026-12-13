import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import { RECENT_LIMIT, type WindowDays } from "./dashboard-model";

@Injectable({ providedIn: "root" })
export class DashboardApi {
    private readonly api = inject(ApiClient);

    get(upcomingDays: WindowDays) {
        return this.api.get("/tablero", { params: { query: { recentLimit: RECENT_LIMIT, upcomingDays } } });
    }
}
