import type { AnimationCallbackEvent, ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import {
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
import { sortByName, type Account } from "./account-model";
import { AccountsApi } from "./accounts-api.service";
import { ACCOUNT_TEXTS } from "./accounts-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-accounts-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountCardComponent,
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
            <h2 #heading id="accounts-list-heading" tabindex="-1" class="sr-only focus:outline-none">
                {{ texts.listRegion }}
            </h2>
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
                    <div
                        class="zx-content-in grid grid-cols-1 items-stretch gap-gutter-md sm:grid-cols-2 xl:grid-cols-3"
                    >
                        @for (account of list; track account.id; let index = $index) {
                            <zx-account-card
                                class="zx-item-in"
                                [style.--zx-index]="stagger(index)"
                                (animate.leave)="leaveCard($event)"
                                [account]="account"
                                [canWrite]="canWrite()"
                                (remove)="confirmRemove($event)"
                            />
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
    private readonly removal = inject(AccountRemoval);
    private readonly heading = viewChild.required<ElementRef<HTMLElement>>("heading");

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly newClasses = buttonClasses("primary");
    protected readonly accounts = signal<Account[] | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly canWrite = computed(() => this.auth.role() !== "READER");

    private attempt = 0;

    constructor() {
        void this.load();
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leaveCard(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected async load(): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        this.accounts.set(null);
        try {
            const list = await firstValueFrom(this.api.list());
            if (current === this.attempt) {
                this.accounts.set(sortByName(list));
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
