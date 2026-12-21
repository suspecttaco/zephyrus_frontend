import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { buttonClasses, ErrorStateComponent, HeaderContext, onModalOutcome } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { AccountDetailHeaderComponent } from "./account-detail-header.component";
import { AccountDetailSkeletonComponent } from "./account-detail-skeleton.component";
import { AccountInstallmentsComponent } from "./account-installments.component";
import { AccountMetricsComponent } from "./account-metrics.component";
import { isCredit, type AccountSummary } from "./account-model";
import { AccountRemoval } from "./account-removal.service";
import { AccountsApi } from "./accounts-api.service";
import { ACCOUNT_TEXTS } from "./accounts-texts";
import { MovementsSectionComponent } from "./movements/movements-section.component";
import { PlainAccountSummaryComponent } from "./plain-account-summary.component";

const BACK_LINK =
    "inline-flex items-center gap-gutter-xs rounded font-label text-label-md text-on-surface-variant " +
    "transition-colors duration-state-change hover:text-on-surface " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const ICON_LINK =
    "inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-on-surface-variant " +
    "hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-account-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountDetailHeaderComponent,
        AccountDetailSkeletonComponent,
        AccountInstallmentsComponent,
        AccountMetricsComponent,
        ErrorStateComponent,
        MovementsSectionComponent,
        PlainAccountSummaryComponent,
        RouterLink,
    ],
    host: { class: "block" },
    template: `
        @if (error() !== null) {
            <div class="flex flex-col gap-gutter-lg">
                <a [class]="backClasses" routerLink="/cuentas">
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
                    {{ texts.backToList }}
                </a>
                @if (notFound()) {
                    <zx-error-state [error]="error()" [retryable]="false">
                        <a [class]="secondaryClasses" routerLink="/cuentas">{{ texts.backToList }}</a>
                    </zx-error-state>
                } @else {
                    <zx-error-state [error]="error()" (retry)="load()" />
                }
            </div>
        } @else if (summary(); as data) {
            @if (credit()) {
                <div class="flex flex-col gap-gutter-lg">
                    <a [class]="backClasses" routerLink="/cuentas">
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
                        {{ texts.backToList }}
                    </a>
                    <zx-account-detail-header
                        class="zx-item-in"
                        [data]="data"
                        [canWrite]="canWrite()"
                        (remove)="confirmRemove()"
                    />
                    <zx-account-metrics style="--zx-index: 1" class="zx-item-in" [data]="data" />
                    <zx-account-installments
                        style="--zx-index: 2"
                        class="zx-item-in"
                        [items]="data.pendingInstallments"
                        [total]="data.nextInstallmentsTotalInCents"
                        [accountId]="data.accountId"
                        [canWrite]="canWrite()"
                    />
                    <zx-movements-section
                        style="--zx-index: 3"
                        class="zx-item-in"
                        [accountId]="data.accountId"
                        [accountName]="data.name"
                        [canWrite]="canWrite()"
                        (changed)="refreshSummary()"
                    />
                </div>
            } @else {
                <div class="md:mx-2 md:pt-gutter-md lg:-mx-2 lg:pt-0">
                    <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
                        <div class="hidden md:block">
                            <a [class]="plainBackClasses" routerLink="/cuentas">
                                <span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
                                <span>{{ texts.backToList }}</span>
                            </a>
                        </div>
                        <zx-plain-account-summary
                            class="zx-item-in"
                            [data]="data"
                            [canWrite]="canWrite()"
                            (remove)="confirmRemove()"
                        />
                        <zx-movements-section
                            style="--zx-index: 1"
                            class="zx-item-in"
                            [accountId]="data.accountId"
                            [accountName]="data.name"
                            [canWrite]="canWrite()"
                            (changed)="refreshSummary()"
                        />
                    </div>
                </div>
            }
        } @else {
            <div class="md:mx-2 md:pt-gutter-md lg:-mx-2 lg:pt-0">
                <zx-account-detail-skeleton class="mx-auto w-full max-w-[69rem]" />
            </div>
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
    protected readonly plainBackClasses = BACK_LINK;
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
        const headerContext = inject(HeaderContext);
        effect((onCleanup) => {
            const data = this.summary();
            if (data !== null && !isCredit(data.type)) {
                onCleanup(
                    headerContext.connect({
                        title: data.name,
                        backLabel: ACCOUNT_TEXTS.backToList,
                        backLink: "/cuentas",
                    }),
                );
            }
        });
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
