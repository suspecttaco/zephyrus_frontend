import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    Injector,
    input,
    output,
    signal,
    untracked,
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    ErrorStateComponent,
    formatMoney,
    leavePane,
    MoneyFieldComponent,
    parseMoney,
} from "@app/shared";
import type { Account } from "../account-model";
import { AccountPickerComponent } from "../movements/account-picker.component";
import { buildContributionBody, validateContribution, type CreateContributionBody } from "./loans-investments-model";
import { LI_TEXTS } from "./loans-investments-texts";

@Component({
    selector: "zx-contribute-panel",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountPickerComponent,
        AlertComponent,
        ButtonComponent,
        ErrorStateComponent,
        MoneyFieldComponent,
        RouterLink,
    ],
    host: { class: "block", "(keydown.escape)": "closed.emit()" },
    template: `
        <div class="grid empty:hidden">
            @if (open()) {
                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                    <div class="min-h-0">
                        <div
                            class="flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                            data-testid="contribute-panel"
                        >
                            @if (loadFailed()) {
                                <zx-error-state [compact]="true" (retry)="retryAccounts.emit()" />
                            } @else if (accounts() === null) {
                                <p class="m-0 text-body-md text-on-surface-variant">{{ shared.working }}</p>
                            } @else if (accounts()?.length === 0) {
                                <zx-alert variant="warning" icon="account_balance_wallet" data-testid="no-account">{{
                                    texts.noAccount
                                }}</zx-alert>
                                <a [class]="secondaryClasses" routerLink="/cuentas/nueva">{{ texts.addAccount }}</a>
                            } @else {
                                <zx-account-picker
                                    [label]="texts.accountLabel"
                                    [accounts]="accounts() ?? []"
                                    [value]="accountId()"
                                    [invalid]="accountIssue() !== null"
                                    [touched]="accountIssue() !== null"
                                    [errors]="accountErrors()"
                                    (valueChange)="pickAccount($event)"
                                />
                                <zx-money-field
                                    [label]="texts.amountLabel"
                                    placeholder="0.00"
                                    [value]="amount()"
                                    [invalid]="amountIssue() !== null"
                                    [touched]="amountIssue() !== null"
                                    [errors]="amountErrors()"
                                    (valueChange)="typeAmount($event)"
                                />
                                @if (expenseText(); as text) {
                                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="expense-note">
                                        {{ text }}
                                    </p>
                                }
                                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                                    <button zxButton type="button" variant="secondary" (click)="closed.emit()">
                                        {{ shared.cancel }}
                                    </button>
                                    <button
                                        zxButton
                                        type="button"
                                        data-testid="contribute-confirm"
                                        [loading]="busy()"
                                        [loadingLabel]="shared.working"
                                        (click)="confirm()"
                                    >
                                        {{ texts.confirm }}
                                    </button>
                                </div>
                            }
                        </div>
                    </div>
                </div>
            }
        </div>
    `,
})
export class ContributePanelComponent {
    private readonly injector = inject(Injector);
    private readonly picker = viewChild(AccountPickerComponent);
    private readonly money = viewChild(MoneyFieldComponent);

    readonly open = input(false);
    readonly busy = input(false);
    readonly accounts = input<readonly Account[] | null>(null);
    readonly loadFailed = input(false);
    readonly amountError = input<string | null>(null);
    readonly accountError = input<string | null>(null);
    readonly contribute = output<CreateContributionBody>();
    readonly closed = output();
    readonly retryAccounts = output();

    protected readonly texts = LI_TEXTS.investmentDetail.contribute;
    protected readonly shared = LI_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly accountId = signal("");
    protected readonly amount = signal("");
    private readonly attempted = signal(false);
    private readonly dismissed = signal<{ amount: boolean; account: boolean }>({ amount: false, account: false });

    private readonly local = computed(() =>
        this.attempted() ? validateContribution({ accountId: this.accountId(), amount: this.amount() }) : {},
    );
    protected readonly amountIssue = computed(
        () => this.local().amount ?? (this.dismissed().amount ? null : this.amountError()),
    );
    protected readonly accountIssue = computed(
        () => this.local().account ?? (this.dismissed().account ? null : this.accountError()),
    );
    protected readonly amountErrors = computed(() => this.wrap("amount", this.amountIssue()));
    protected readonly accountErrors = computed(() => this.wrap("account", this.accountIssue()));
    protected readonly expenseText = computed(() => {
        const cents = parseMoney(this.amount());
        const account = this.accounts()?.find((item) => item.id === this.accountId());
        return cents === null || account === undefined ? null : this.texts.expense(formatMoney(cents), account.name);
    });

    constructor() {
        effect(() => {
            if (this.open()) {
                untracked(() => {
                    this.accountId.set("");
                    this.amount.set("");
                    this.attempted.set(false);
                    afterNextRender(
                        () => {
                            (this.picker() ?? this.money())?.focus();
                        },
                        { injector: this.injector },
                    );
                });
            }
        });
        // Un error del servidor (fondos, cuenta) cambia de causa con cada envío: vuelve a mostrarse.
        effect(() => {
            this.amountError();
            this.accountError();
            untracked(() => {
                this.dismissed.set({ amount: false, account: false });
            });
        });
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected pickAccount(value: string): void {
        this.accountId.set(value);
        this.dismissed.update((current) => ({ ...current, amount: true, account: true }));
    }

    protected typeAmount(value: string): void {
        this.amount.set(value);
        this.dismissed.update((current) => ({ ...current, amount: true }));
    }

    protected confirm(): void {
        this.attempted.set(true);
        const body = buildContributionBody({ accountId: this.accountId(), amount: this.amount() });
        if (body !== null) {
            this.contribute.emit(body);
        }
    }

    private wrap(kind: string, message: string | null) {
        return message === null ? [] : [{ kind, message }];
    }
}
