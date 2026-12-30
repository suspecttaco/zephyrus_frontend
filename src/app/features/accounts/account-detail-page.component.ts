import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { buttonClasses, ErrorStateComponent, HeaderContext, onModalOutcome } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { AccountDetailSkeletonComponent } from "./account-detail-skeleton.component";
import { isCredit, type AccountSummary } from "./account-model";
import { AccountRemoval } from "./account-removal.service";
import { AccountsApi } from "./accounts-api.service";
import { CardDetailComponent } from "./card/card-detail.component";
import type { CycleOwed } from "./card/card-own-share";
import { CardOwnShare } from "./card/card-own-share.service";
import type { CardCutoff } from "./cutoffs/cutoff-model";
import { CutoffsApi } from "./cutoffs/cutoffs-api.service";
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
        AccountDetailSkeletonComponent,
        CardDetailComponent,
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
                <div class="md:mx-2 md:pt-gutter-md lg:-mx-2 lg:pt-0">
                    <zx-card-detail
                        class="mx-auto w-full max-w-[69rem]"
                        [data]="data"
                        [statementSource]="cutoffRow()"
                        [cycleOwed]="cycleOwed()"
                        [canWrite]="canWrite()"
                        [reloadToken]="reloads()"
                        (remove)="confirmRemove()"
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
    private readonly cutoffs = inject(CutoffsApi);
    private readonly ownShare = inject(CardOwnShare);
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
    // `AccountSummary` no trae el estado de cuenta cerrado: sale de la fila de la cuenta en `GET /cuentas/cortes`; sin ella la vista no se bloquea.
    protected readonly cutoffRow = signal<CardCutoff | null>(null);
    protected readonly cycleOwed = signal<CycleOwed | null>(null);
    protected readonly reloads = signal(0);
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
            if (data !== null) {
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
        onModalOutcome(["account-saved", "card-paid"], (event) => {
            if (event.id === this.accountId) {
                this.reloads.update((value) => value + 1);
                void this.refreshSummary();
            }
        });
        // La lista de una cuenta común se recarga sola; en una tarjeta lo hacen sus pestañas con este contador.
        onModalOutcome(
            ["movement-saved", "recurring-confirmed", "purchase-created", "purchase-updated", "personal-debt-saved"],
            () => {
                if (this.credit()) {
                    this.reloads.update((value) => value + 1);
                    void this.refreshSummary();
                }
            },
        );
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        this.summary.set(null);
        this.cycleOwed.set(null);
        try {
            const data = await firstValueFrom(this.api.summary(this.accountId));
            if (current === this.attempt) {
                this.summary.set(data);
                void this.loadCutoffRow(data, current);
                void this.loadCycleOwed(data, current);
            }
        } catch (error) {
            if (current === this.attempt) {
                this.error.set(error);
            }
        }
    }

    protected async refreshSummary(): Promise<void> {
        const current = ++this.attempt;
        this.cycleOwed.set(null);
        try {
            const data = await firstValueFrom(this.api.summary(this.accountId));
            if (current === this.attempt) {
                this.summary.set(data);
                void this.loadCutoffRow(data, current);
                void this.loadCycleOwed(data, current);
            }
        } catch {
            return;
        }
    }

    private async loadCutoffRow(data: AccountSummary, attempt: number): Promise<void> {
        if (!isCredit(data.type)) {
            this.cutoffRow.set(null);
            return;
        }
        try {
            const rows = await firstValueFrom(this.cutoffs.list());
            if (attempt === this.attempt) {
                this.cutoffRow.set(rows.find((row) => row.accountId === data.accountId) ?? null);
            }
        } catch {
            if (attempt === this.attempt) {
                this.cutoffRow.set(null);
            }
        }
    }

    private async loadCycleOwed(data: AccountSummary, attempt: number): Promise<void> {
        if (!isCredit(data.type) || data.cutOffDay === null) {
            return;
        }
        const owed = await firstValueFrom(this.ownShare.load(data.accountId));
        if (attempt === this.attempt) {
            this.cycleOwed.set(owed);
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
