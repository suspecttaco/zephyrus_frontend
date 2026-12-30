import { Injectable, inject } from "@angular/core";
import { AuthService } from "@app/core/auth";
import type { Observable } from "rxjs";
import { ReportsApi } from "./reports-api.service";
import type { MonthlyReport, PersonalBalanceReport, PersonalDistributionReport } from "./reports-model";
import type { MyReportView } from "./reports-params";
import { ReportsStateBase } from "./reports-state.base";
import type { PeriodQuery } from "./reports-time";

// Sin `ActiveGroup`: nada de lo propio depende del hogar y un 403 aquí nunca retira uno.
@Injectable()
export class MyReportsState extends ReportsStateBase<MyReportView> {
    private readonly api = inject(ReportsApi);
    private readonly auth = inject(AuthService);

    readonly monthly = this.blockOf<MonthlyReport>("mensual");
    readonly balance = this.blockOf<PersonalBalanceReport>("balance");
    readonly distribution = this.blockOf<PersonalDistributionReport>("distribucion");

    protected key(): string {
        return this.auth.user()?.id ?? "";
    }

    protected source(view: MyReportView, query: PeriodQuery): Observable<unknown> {
        switch (view) {
            case "mensual":
                return this.api.monthly(query.mes ?? "");
            case "balance":
                return this.api.personalBalance();
            case "distribucion":
                return this.api.personalDistribution(query);
        }
    }
}
