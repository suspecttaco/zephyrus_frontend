import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from "@angular/core";
import {
    AlertComponent,
    Block,
    ButtonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    MoneyPipe,
    PaginationComponent,
    SkeletonComponent,
} from "@app/shared";
import type { Account } from "../account-model";
import { InstallmentsApi } from "../installments/installments-api.service";
import { coveredCount, type InstallmentPurchase } from "../installments/installment-model";
import type { InstallmentPurchasePage } from "../installments/installment-model";
import { AccountPickerComponent } from "../movements/account-picker.component";
import { PEOPLE_TEXTS } from "./people-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-purchase-source-picker",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountPickerComponent,
        AlertComponent,
        ButtonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MoneyPipe,
        PaginationComponent,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-sm" },
    template: `
        <h3 class="font-label text-label-lg text-on-surface">{{ texts.purchasePickerTitle }}</h3>
        @if (cards().length === 0) {
            <zx-alert variant="info" icon="credit_card" data-testid="no-cards">{{ texts.purchaseNoCards }}</zx-alert>
        } @else {
            <zx-account-picker
                [label]="texts.purchaseCardLabel"
                [accounts]="cards()"
                [value]="cardId()"
                (valueChange)="chooseCard($event)"
            />
            @if (cardId() !== "") {
                <div [attr.aria-busy]="block.state().status === 'loading'">
                    @if (block.state().status === "error") {
                        <zx-error-state
                            [compact]="true"
                            [error]="block.state().error"
                            [message]="texts.purchasePickerFailed"
                            (retry)="load()"
                        />
                    } @else if (rows(); as list) {
                        @if (list.length === 0) {
                            <zx-empty-state
                                icon="credit_card"
                                [title]="texts.purchasePickerEmptyTitle"
                                [message]="texts.purchasePickerEmptyMessage"
                            />
                        } @else {
                            <ul
                                class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                                [attr.aria-label]="texts.purchaseListRegion"
                            >
                                @for (item of list; track item.id; let index = $index) {
                                    <li
                                        class="zx-item-in flex flex-col gap-gutter-sm py-gutter-md sm:flex-row sm:items-center sm:justify-between"
                                        [style.--zx-index]="stagger(index)"
                                        data-testid="purchase-option"
                                    >
                                        <span class="flex min-w-0 flex-col gap-gutter-xs">
                                            <span
                                                class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                                >{{ item.description }}</span
                                            >
                                            <span class="font-label text-label-md text-on-surface-variant">{{
                                                progress(item)
                                            }}</span>
                                        </span>
                                        <span class="flex flex-wrap items-center gap-gutter-sm sm:justify-end">
                                            <span class="font-mono text-mono-md tabular-nums">{{
                                                item.totalAmountInCents | zxMoney
                                            }}</span>
                                            <button
                                                zxButton
                                                type="button"
                                                variant="secondary"
                                                data-testid="choose-purchase"
                                                [attr.aria-label]="texts.choose + ': ' + item.description"
                                                (click)="chosen.emit(item)"
                                            >
                                                {{ texts.choose }}
                                            </button>
                                        </span>
                                    </li>
                                }
                            </ul>
                            @if (totalPages() > 1) {
                                <zx-pagination
                                    [page]="page()"
                                    [totalPages]="totalPages()"
                                    [label]="texts.purchasePickerPagination"
                                    (pageChange)="goToPage($event)"
                                />
                            }
                        }
                    } @else {
                        <zx-skeleton kind="list" [rows]="3" />
                    }
                </div>
            }
        }
    `,
})
export class PurchaseSourcePickerComponent {
    private readonly api = inject(InstallmentsApi);

    readonly accounts = input.required<readonly Account[]>();
    readonly chosen = output<InstallmentPurchase>();

    protected readonly texts = PEOPLE_TEXTS.form;
    protected readonly block = new Block<InstallmentPurchasePage>();
    protected readonly cardId = signal("");
    protected readonly page = signal(1);
    protected readonly cards = computed(() => this.accounts().filter((account) => account.type === "CREDIT"));
    protected readonly totalPages = computed(() => this.block.state().data?.totalPages ?? 1);
    // Una compra inactiva o sin cuotas restantes no se ofrece: el servidor no la aceptaría.
    protected readonly rows = computed(() => {
        const data = this.block.state().data;
        return data === null ? null : data.data.filter((item) => item.active && item.remainingInstallments > 0);
    });

    protected chooseCard(id: string): void {
        this.cardId.set(id);
        this.page.set(1);
        this.load();
    }

    protected load(): void {
        this.block.load(this.api.list({ cuenta: this.cardId(), activa: "true", page: this.page(), limit: 20 }));
    }

    protected goToPage(page: number): void {
        this.page.set(page);
        this.load();
    }

    protected progress(item: InstallmentPurchase): string {
        return this.texts.purchaseProgress(coveredCount(item), item.totalInstallments);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }
}
