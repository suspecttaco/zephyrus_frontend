import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { buttonClasses, ErrorStateComponent, onModalOutcome, SkeletonComponent } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { AccountDetailHeaderComponent } from "./account-detail-header.component";
import { AccountInstallmentsComponent } from "./account-installments.component";
import { AccountMetricsComponent } from "./account-metrics.component";
import { isCredit, type AccountSummary } from "./account-model";
import { AccountRemoval } from "./account-removal.service";
import { AccountsApi } from "./accounts-api.service";
import { ACCOUNT_TEXTS } from "./accounts-texts";
import { MovementsSectionComponent } from "./movements/movements-section.component";

const ICON_LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-account-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountDetailHeaderComponent,
        AccountInstallmentsComponent,
        AccountMetricsComponent,
        ErrorStateComponent,
        MovementsSectionComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <a [class]="backClasses" routerLink="/cuentas">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
            {{ texts.backToList }}
        </a>

        @if (error() !== null) {
            @if (notFound()) {
                <zx-error-state [error]="error()" [retryable]="false">
                    <a [class]="secondaryClasses" routerLink="/cuentas">{{ texts.backToList }}</a>
                </zx-error-state>
            } @else {
                <zx-error-state [error]="error()" (retry)="load()" />
            }
        } @else if (summary(); as data) {
            <zx-account-detail-header
                class="zx-item-in"
                [data]="data"
                [canWrite]="canWrite()"
                (remove)="confirmRemove()"
            />
            <zx-account-metrics style="--zx-index: 1" class="zx-item-in" [data]="data" />
            @if (credit()) {
                <zx-account-installments
                    style="--zx-index: 2"
                    class="zx-item-in"
                    [items]="data.pendingInstallments"
                    [total]="data.nextInstallmentsTotalInCents"
                    [accountId]="data.accountId"
                    [canWrite]="canWrite()"
                />
            }
            <zx-movements-section
                style="--zx-index: 3"
                class="zx-item-in"
                [accountId]="data.accountId"
                [accountName]="data.name"
                [canWrite]="canWrite()"
                (changed)="refreshSummary()"
            />
        } @else {
            <zx-skeleton kind="card" [rows]="3" />
        }
    `,
})
export class AccountDetailPageComponent {
    private readonly api = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly removal = inject(AccountRemoval);
    private readonly router = inject(Router);
    private readonly accountId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private attempt = 0;

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly backClasses = ICON_LINK;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly summary = signal<AccountSummary | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly notFound = computed(() => {
        const error = this.error();
        return error instanceof ApiError && error.status === 404;
    });
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly credit = computed(() => {
        const data = this.summary();
        return data !== null && isCredit(data.type);
    });

    constructor() {
        void this.load();
        onModalOutcome(["account-saved"], (event) => {
            if (event.id === this.accountId) {
                void this.refreshSummary();
            }
        });
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        this.summary.set(null);
        try {
            const data = await firstValueFrom(this.api.summary(this.accountId));
            if (current === this.attempt) {
                this.summary.set(data);
            }
        } catch (error) {
            if (current === this.attempt) {
                this.error.set(error);
            }
        }
    }

    protected async refreshSummary(): Promise<void> {
        const current = ++this.attempt;
        try {
            const data = await firstValueFrom(this.api.summary(this.accountId));
            if (current === this.attempt) {
                this.summary.set(data);
            }
        } catch {
            return;
        }
    }

    protected async confirmRemove(): Promise<void> {
        const data = this.summary();
        if (!data) {
            return;
        }
        const outcome = await this.removal.run({ id: data.accountId, name: data.name });
        if (outcome !== "kept") {
            await this.router.navigate(["/cuentas"], { replaceUrl: true });
        }
    }
}
