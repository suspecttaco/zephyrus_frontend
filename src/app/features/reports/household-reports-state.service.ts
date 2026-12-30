import { Injectable, inject } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import type { Observable } from "rxjs";
import { ReportsApi } from "./reports-api.service";
import type { AnalyticsReport, BalanceReport, DistributionReport } from "./reports-model";
import type { HouseholdReportView } from "./reports-params";
import { ReportsStateBase } from "./reports-state.base";
import type { PeriodQuery } from "./reports-time";

@Injectable()
export class HouseholdReportsState extends ReportsStateBase<HouseholdReportView> {
    private readonly api = inject(ReportsApi);
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);

    readonly balance = this.blockOf<BalanceReport>("balance");
    readonly distribution = this.blockOf<DistributionReport>("distribucion");
    readonly analytics = this.blockOf<AnalyticsReport>("analitica");

    protected key(): string {
        return `${this.auth.user()?.id ?? ""}|${this.active.activeId() ?? ""}`;
    }

    protected override available(): boolean {
        return this.active.activeId() !== null;
    }

    protected override failed(error: unknown): void {
        const id = this.active.activeId();
        if (id !== null && error instanceof ApiError && error.status === 403) {
            this.active.drop(id);
        }
    }

    protected source(view: HouseholdReportView, query: PeriodQuery): Observable<unknown> {
        const groupId = this.active.activeId() ?? "";
        switch (view) {
            case "balance":
                return this.api.balance(groupId, query);
            case "distribucion":
                return this.api.distribution(groupId, query);
            case "analitica":
                return this.api.analytics(groupId, query);
        }
    }
}
