import type { AnimationCallbackEvent, ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import {
    AlertComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    leaveItem,
    PageHeaderComponent,
    SkeletonComponent,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { AccountRemoval } from "./account-removal.service";
import { AccountCardComponent } from "./account-card.component";
import {
    chargedDebt,
    dueBadge,
    groupAccounts,
    TYPE_LABELS,
    type Account,
    type AccountType,
    type DueBadge,
} from "./account-model";
import { AccountsApi } from "./accounts-api.service";
import { CutoffsApi } from "./cutoffs/cutoffs-api.service";
import type { CardCutoff } from "./cutoffs/cutoff-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-accounts-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountCardComponent,
        AlertComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PageHeaderComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.listTitle" [subtitle]="texts.listSubtitle">
            @if (canWrite()) {
                <a zxPageActions [class]="newClasses" routerLink="/cuentas/nueva">
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                    {{ texts.newAccount }}
                </a>
            }
        </zx-page-header>

        <section aria-labelledby="accounts-list-heading">
            <p #heading id="accounts-list-heading" tabindex="-1" class="sr-only focus:outline-none">
                {{ texts.listRegion }}
            </p>
            @if (error() !== null) {
                <zx-error-state [error]="error()" (retry)="load()" />
            } @else if (accounts(); as list) {
                @if (list.length === 0) {
                    <zx-empty-state
                        icon="account_balance_wallet"
                        [title]="texts.emptyTitle"
                        [message]="canWrite() ? texts.emptyMessage : texts.emptyReaderMessage"
                    >
                        @if (canWrite()) {
                            <a [class]="newClasses" routerLink="/cuentas/nueva">
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                                {{ texts.newAccount }}
                            </a>
                        }
                    </zx-empty-state>
                } @else {
                    @if (dueUnavailable()) {
                        <zx-alert class="mb-gutter-md" variant="info" icon="info" data-testid="due-unavailable">{{
                            texts.dueUnavailable
                        }}</zx-alert>
                    }
                    <div class="flex flex-col gap-gutter-lg">
                        @for (group of groups(); track group.type) {
                            <section
                                class="zx-content-in flex flex-col gap-gutter-sm"
                                [attr.aria-labelledby]="headingId(group.type)"
                                [attr.data-testid]="'type-section-' + group.type"
                                (animate.leave)="leaveCard($event)"
                            >
                                <h2
                                    [id]="headingId(group.type)"
                                    class="flex flex-wrap items-baseline gap-x-gutter-sm font-headline text-title-lg text-on-surface"
                                >
                                    {{ group.label }}
                                    <span class="font-label text-label-md text-on-surface-variant">{{
                                        group.countText
                                    }}</span>
                                </h2>
                                <div class="grid grid-cols-1 items-stretch gap-gutter-md sm:grid-cols-2 xl:grid-cols-3">
                                    @for (account of group.accounts; track account.id; let index = $index) {
                                        <zx-account-card
                                            class="zx-item-in"
                                            [style.--zx-index]="stagger(group.offset + index)"
                                            (animate.leave)="leaveCard($event)"
                                            [account]="account"
                                            [canWrite]="canWrite()"
                                            [due]="dues().get(account.id) ?? null"
                                            (remove)="confirmRemove($event)"
                                        />
                                    }
                                </div>
                            </section>
                        }
                    </div>
                }
            } @else {
                <zx-skeleton kind="card" [rows]="3" />
            }
        </section>
    `,
})
export class AccountsPageComponent {
    private readonly api = inject(AccountsApi);
    private readonly auth = inject(AuthService);
    private readonly cutoffsApi = inject(CutoffsApi);
    private readonly removal = inject(AccountRemoval);
    private readonly heading = viewChild.required<ElementRef<HTMLElement>>("heading");

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly newClasses = buttonClasses("primary");
    protected readonly accounts = signal<Account[] | null>(null);
    protected readonly cutoffs = signal<ReadonlyMap<string, CardCutoff> | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");
    protected readonly dueUnavailable = computed(
        () => this.cutoffs() === null && (this.accounts() ?? []).some((account) => account.type === "CREDIT"),
    );
    protected readonly groups = computed(() => {
        const list = this.accounts() ?? [];
        const cutoffs = this.cutoffs();
        const grouped =
            cutoffs === null
                ? groupAccounts(
                      list.map((account) => ({ ...account, debtInCents: chargedDebt(account.balanceInCents) })),
                  )
                : groupAccounts(list, cutoffs);
        let offset = 0;
        return grouped.map((group) => {
            const view = {
                ...group,
                label: TYPE_LABELS[group.type],
                countText: ACCOUNT_TEXTS.typeCount(group.accounts.length),
                offset,
            };
            offset += group.accounts.length;
            return view;
        });
    });
    protected readonly dues = computed(() => {
        const cutoffs = this.cutoffs();
        const map = new Map<string, DueBadge | null>();
        for (const account of this.accounts() ?? []) {
            const badge =
                account.type === "CREDIT"
                    ? dueBadge(cutoffs?.get(account.id), chargedDebt(account.balanceInCents))
                    : null;
            map.set(account.id, badge);
        }
        return map;
    });

    private attempt = 0;

    constructor() {
        void this.load();
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected headingId(type: AccountType): string {
        return `accounts-type-${type.toLowerCase()}`;
    }

    protected leaveCard(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        this.accounts.set(null);
        this.cutoffs.set(null);
        try {
            const [list, cutoffs] = await Promise.all([
                firstValueFrom(this.api.list()),
                firstValueFrom(this.cutoffsApi.list()).catch(() => null),
            ]);
            if (current === this.attempt) {
                this.cutoffs.set(
                    cutoffs === null ? null : new Map(cutoffs.map((cutoff) => [cutoff.accountId, cutoff])),
                );
                this.accounts.set(list);
            }
        } catch (error) {
            if (current === this.attempt) {
                this.error.set(error);
            }
        }
    }

    protected async confirmRemove(account: Account): Promise<void> {
        const outcome = await this.removal.run(account);
        if (outcome !== "kept") {
            this.drop(account.id);
        }
    }

    private drop(id: string): void {
        this.accounts.update((list) => list?.filter((account) => account.id !== id) ?? null);
        queueMicrotask(() => {
            this.heading().nativeElement.focus();
        });
    }
}
