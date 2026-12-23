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
    centsToInput,
    formatMoney,
    leavePane,
    MoneyFieldComponent,
    parseMoney,
    TextFieldComponent,
} from "@app/shared";
import type { Account } from "../account-model";
import { AccountPickerComponent } from "../movements/account-picker.component";
import {
    collectAvailability,
    collectionAccounts,
    collectLimit,
    collectShortcuts,
    preferredCollectionAccount,
    type PersonalDebt,
} from "./people-model";
import { PEOPLE_LIMITS, PEOPLE_TEXTS } from "./people-texts";

export interface CollectRequest {
    amountInCents: number;
    accountId: string;
    note?: string;
}

@Component({
    selector: "zx-collect-panel",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AccountPickerComponent,
        AlertComponent,
        ButtonComponent,
        MoneyFieldComponent,
        RouterLink,
        TextFieldComponent,
    ],
    host: { class: "flex flex-col gap-gutter-sm" },
    template: `
        <button
            type="button"
            class="inline-flex min-h-11 w-fit items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary transition duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-60 active:scale-[0.98] motion-reduce:active:scale-100"
            data-testid="open-collect"
            [attr.aria-expanded]="open()"
            [attr.aria-disabled]="busy() ? 'true' : null"
            (click)="busy() || toggle()"
        >
            {{ texts.open }}
        </button>
        <div class="grid empty:hidden">
            @if (open()) {
                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                    <div class="min-h-0">
                        <div
                            class="flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                            data-testid="collect-panel"
                        >
                            @if (eligible().length === 0) {
                                <zx-alert variant="warning" icon="account_balance_wallet" data-testid="no-eligible">{{
                                    texts.noAccount
                                }}</zx-alert>
                                <a [class]="secondaryClasses" routerLink="/cuentas/nueva">{{ texts.addAccount }}</a>
                            } @else {
                                <zx-money-field
                                    [label]="texts.amountLabel"
                                    [value]="amount()"
                                    [invalid]="amountIssue() !== null"
                                    [touched]="amountIssue() !== null"
                                    [errors]="amountErrors()"
                                    (valueChange)="amount.set($event)"
                                />
                                <div class="flex flex-col gap-gutter-sm sm:flex-row sm:flex-wrap">
                                    <button
                                        zxButton
                                        type="button"
                                        variant="secondary"
                                        data-testid="collect-all"
                                        (click)="collectAll()"
                                    >
                                        {{ texts.all(remainingText()) }}
                                    </button>
                                    @if (shortcuts().due; as due) {
                                        <button
                                            zxButton
                                            type="button"
                                            variant="secondary"
                                            data-testid="collect-due"
                                            (click)="collectDue(due)"
                                        >
                                            {{ texts.due(dueText()) }}
                                        </button>
                                    }
                                </div>
                                <zx-account-picker
                                    [label]="texts.accountLabel"
                                    [accounts]="eligible()"
                                    [value]="accountId()"
                                    [invalid]="accountIssue() !== null"
                                    [touched]="accountIssue() !== null"
                                    [errors]="accountErrors()"
                                    (valueChange)="accountId.set($event)"
                                />
                                <zx-text-field
                                    [label]="texts.noteLabel"
                                    [hint]="texts.noteHint"
                                    autocomplete="off"
                                    [value]="note()"
                                    [invalid]="noteIssue() !== null"
                                    [touched]="noteIssue() !== null"
                                    [errors]="noteErrors()"
                                    (valueChange)="note.set($event)"
                                />
                                @if (ingress(); as text) {
                                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="collect-ingress">
                                        {{ text }}
                                    </p>
                                }
                                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                                    <button zxButton type="button" variant="secondary" (click)="close()">
                                        {{ texts.back }}
                                    </button>
                                    <button
                                        zxButton
                                        type="button"
                                        data-testid="collect-confirm"
                                        [loading]="busy()"
                                        [loadingLabel]="workingLabel"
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
export class CollectPanelComponent {
    private readonly injector = inject(Injector);
    private readonly moneyField = viewChild(MoneyFieldComponent);

    readonly debt = input.required<PersonalDebt>();
    readonly accounts = input.required<readonly Account[]>();
    readonly busy = input(false);
    readonly closeToken = input(0);
    readonly collect = output<CollectRequest>();

    protected readonly texts = PEOPLE_TEXTS.collect;
    protected readonly workingLabel = PEOPLE_TEXTS.working;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly open = signal(false);
    protected readonly amount = signal("");
    protected readonly accountId = signal("");
    protected readonly note = signal("");
    private readonly attempted = signal(false);

    protected readonly eligible = computed(() => collectionAccounts(this.accounts()));
    protected readonly shortcuts = computed(() => collectShortcuts(this.debt()));
    protected readonly remainingText = computed(() => formatMoney(collectLimit(this.debt())));
    protected readonly dueText = computed(() => formatMoney(this.shortcuts().due ?? 0));
    protected readonly amountIssue = computed(() => {
        const cents = parseMoney(this.amount());
        if (cents === null) {
            return this.attempted() ? this.texts.amountRequired : null;
        }
        return cents > collectLimit(this.debt()) ? this.texts.overRemaining(this.remainingText()) : null;
    });
    protected readonly amountErrors = computed(() => {
        const message = this.amountIssue();
        return message === null ? [] : [{ kind: "amount", message }];
    });
    protected readonly accountIssue = computed(() =>
        this.attempted() && this.accountId() === "" ? this.texts.accountRequired : null,
    );
    protected readonly accountErrors = computed(() => {
        const message = this.accountIssue();
        return message === null ? [] : [{ kind: "account", message }];
    });
    protected readonly noteIssue = computed(() =>
        this.note().trim().length > PEOPLE_LIMITS.note ? this.texts.noteTooLong : null,
    );
    protected readonly noteErrors = computed(() => {
        const message = this.noteIssue();
        return message === null ? [] : [{ kind: "note", message }];
    });
    protected readonly ingress = computed(() => {
        const cents = parseMoney(this.amount());
        const account = this.accounts().find((item) => item.id === this.accountId());
        return cents === null || account === undefined ? null : this.texts.ingress(formatMoney(cents), account.name);
    });

    constructor() {
        // El panel se cierra solo cuando la deuda deja de admitir cobros o cuando una acción terminó.
        effect(() => {
            const available = collectAvailability(this.debt(), true);
            if (!available && this.open()) {
                untracked(() => {
                    this.open.set(false);
                });
            }
        });
        effect(() => {
            if (this.closeToken() > 0) {
                untracked(() => {
                    this.open.set(false);
                });
            }
        });
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected toggle(): void {
        if (this.open()) {
            this.close();
            return;
        }
        this.amount.set("");
        this.note.set("");
        this.attempted.set(false);
        this.accountId.set(preferredCollectionAccount(this.accounts(), this.debt().account.id) ?? "");
        this.open.set(true);
        afterNextRender(
            () => {
                this.moneyField()?.focus();
            },
            { injector: this.injector },
        );
    }

    protected close(): void {
        this.open.set(false);
    }

    protected collectAll(): void {
        this.amount.set(centsToInput(this.shortcuts().all));
    }

    protected collectDue(due: number): void {
        this.amount.set(centsToInput(due));
    }

    protected confirm(): void {
        this.attempted.set(true);
        const cents = parseMoney(this.amount());
        if (
            cents === null ||
            cents > collectLimit(this.debt()) ||
            this.accountId() === "" ||
            this.noteIssue() !== null
        ) {
            return;
        }
        const note = this.note().trim();
        this.collect.emit({ amountInCents: cents, accountId: this.accountId(), ...(note === "" ? {} : { note }) });
    }
}
