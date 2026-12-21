import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import {
    AlertComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    NOW,
    onModalOutcome,
    PageHeaderComponent,
    SHARED_TEXTS,
    SkeletonComponent,
    TIME_ZONE,
    todayCivil,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { isCredit, type Account } from "../account-model";
import { AccountsApi } from "../accounts-api.service";
import { buildCutoffRows, type CardCutoff } from "./cutoff-model";
import { CutoffTimelineComponent } from "./cutoff-timeline.component";
import { CutoffsApi } from "./cutoffs-api.service";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

@Component({
    selector: "zx-cutoffs-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        CutoffTimelineComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PageHeaderComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "flex w-full flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title" [subtitle]="texts.subtitle" />

        @if (error() !== null) {
            <zx-error-state [error]="error()" (retry)="load()" />
        } @else if (cutoffs() === null) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else if (isEmpty()) {
            <zx-empty-state
                icon="credit_card"
                [title]="texts.emptyTitle"
                [message]="canWrite() ? texts.emptyMessage : texts.emptyReaderMessage"
            >
                @if (canWrite()) {
                    <a [class]="primaryClasses" routerLink="/cuentas/nueva">{{ texts.createCard }}</a>
                }
            </zx-empty-state>
        } @else {
            @if (accountsFailed()) {
                <zx-alert variant="warning">
                    {{ texts.noCutsFailedTitle }}
                    <button type="button" class="ml-gutter-sm min-h-11 underline" (click)="retryAccounts()">
                        {{ retryLabel }}
                    </button>
                </zx-alert>
            }
            <zx-cutoff-timeline class="zx-content-in" [rows]="rows()" [canWrite]="canWrite()" />
        }
    `,
})
export class CutoffsPageComponent {
    private readonly api = inject(CutoffsApi);
    private readonly accountsApi = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private attempt = 0;

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly retryLabel = SHARED_TEXTS.retry;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly cutoffs = signal<readonly CardCutoff[] | null>(null);
    protected readonly accounts = signal<readonly Account[] | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly accountsFailed = signal(false);

    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly rows = computed(() =>
        buildCutoffRows(this.cutoffs() ?? [], this.accounts(), todayCivil(this.now(), this.timeZone)),
    );
    protected readonly isEmpty = computed(() => {
        if (this.accountsFailed()) {
            return false;
        }
        const cutoffs = this.cutoffs() ?? [];
        const accounts = this.accounts();
        const hasCard =
            cutoffs.some((cutoff) => isCredit(cutoff.type)) || (accounts ?? []).some((a) => isCredit(a.type));
        return !hasCard;
    });

    constructor() {
        void this.load();
        onModalOutcome(["card-paid"], () => {
            void this.reload();
        });
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        this.accountsFailed.set(false);
        this.cutoffs.set(null);
        this.accounts.set(null);
        const [cutoffs, accounts] = await Promise.allSettled([
            firstValueFrom(this.api.list()),
            firstValueFrom(this.accountsApi.list()),
        ]);
        if (current !== this.attempt) {
            return;
        }
        if (cutoffs.status === "rejected") {
            this.error.set(cutoffs.reason);
            return;
        }
        this.cutoffs.set(cutoffs.value);
        if (accounts.status === "fulfilled") {
            this.accounts.set(accounts.value);
        } else {
            this.accountsFailed.set(true);
        }
    }

    // Tras pagar en el modal la lista se actualiza en su sitio, sin volver al esqueleto.
    private async reload(): Promise<void> {
        const current = ++this.attempt;
        const [cutoffs, accounts] = await Promise.allSettled([
            firstValueFrom(this.api.list()),
            firstValueFrom(this.accountsApi.list()),
        ]);
        if (current !== this.attempt || cutoffs.status === "rejected") {
            return;
        }
        this.cutoffs.set(cutoffs.value);
        if (accounts.status === "fulfilled") {
            this.accounts.set(accounts.value);
        }
    }

    protected async retryAccounts(): Promise<void> {
        const current = ++this.attempt;
        this.accountsFailed.set(false);
        try {
            const accounts = await firstValueFrom(this.accountsApi.list());
            if (current === this.attempt) {
                this.accounts.set(accounts);
            }
        } catch {
            if (current === this.attempt) {
                this.accountsFailed.set(true);
            }
        }
    }
}
