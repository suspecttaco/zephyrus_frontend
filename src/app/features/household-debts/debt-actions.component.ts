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
import {
    availableActions,
    canResolveWithCancel,
    collectLimit,
    isActingAsManager,
    waitingHint,
    type DebtAction,
    type HouseholdDebt,
    type ResolveAction,
} from "@app/core/household-debts";
import {
    AlertComponent,
    ButtonComponent,
    centsToInput,
    formatMoney,
    leavePane,
    MoneyFieldComponent,
    parseMoney,
    TextFieldComponent,
    type ButtonVariant,
} from "@app/shared";
import { DEBT_TEXTS, type PanelAction } from "./debts-texts";
import type { Person } from "./people";

const REASON_LIMIT = 500;
const PANELS: readonly DebtAction[] = ["collect", "dispute", "resolve"];

const VARIANTS = {
    collect: "primary",
    cancel: "destructive",
    dispute: "secondary",
    withdraw: "secondary",
    resolve: "primary",
} satisfies Record<DebtAction, ButtonVariant>;

export type ActionRequest =
    | { action: "collect"; amountInCents: number }
    | { action: "dispute"; reason: string }
    | { action: "withdraw" }
    | { action: "cancel" }
    | { action: "resolve"; resolution: ResolveAction };

function isPanel(action: DebtAction): action is PanelAction {
    return PANELS.includes(action);
}

@Component({
    selector: "zx-debt-actions",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, MoneyFieldComponent, TextFieldComponent],
    host: { class: "block" },
    template: `
        @if (visible()) {
            <section
                class="zx-item-in flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
                aria-labelledby="debt-actions-heading"
            >
                <h2 id="debt-actions-heading" class="font-headline text-title-lg text-on-surface">
                    {{ texts.actionsTitle }}
                </h2>
                @if (actingAsManager()) {
                    <zx-alert variant="info" icon="manage_accounts" data-testid="acting-as-manager">{{
                        texts.actingAsManager
                    }}</zx-alert>
                }
                @if (waiting(); as text) {
                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="waiting">{{ text }}</p>
                }
                @if (cancelNote()) {
                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="cancel-note">
                        {{ texts.waiting.has_collections_no_cancel() }}
                    </p>
                }
                @if (actions().length > 0) {
                    <div
                        class="flex flex-col gap-gutter-sm sm:flex-row sm:flex-wrap"
                        role="group"
                        [attr.aria-label]="texts.actionsTitle"
                    >
                        @for (action of actions(); track action) {
                            <button
                                zxButton
                                type="button"
                                [attr.data-testid]="'action-' + action"
                                [variant]="variantOf(action)"
                                [loading]="busy() === action"
                                [loadingLabel]="texts.working"
                                [blocked]="busy() !== null && busy() !== action"
                                [attr.aria-expanded]="isPanelAction(action) ? panel() === action : null"
                                (click)="choose(action)"
                            >
                                {{ texts.actionLabels[action] }}
                            </button>
                        }
                    </div>
                }
                <div class="grid empty:hidden">
                    @if (panel(); as open) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <div
                                    class="flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                                    data-testid="action-panel"
                                >
                                    @switch (open) {
                                        @case ("collect") {
                                            <zx-money-field
                                                [label]="texts.collectAmountLabel"
                                                placeholder="0.00"
                                                [value]="amount()"
                                                [invalid]="amountIssue() !== null"
                                                [touched]="amountIssue() !== null"
                                                [errors]="amountErrors()"
                                                (valueChange)="amount.set($event)"
                                            />
                                            <button
                                                zxButton
                                                type="button"
                                                variant="secondary"
                                                class="w-fit"
                                                data-testid="collect-all"
                                                (click)="collectAll()"
                                            >
                                                {{ texts.collectAll(remainingText()) }}
                                            </button>
                                            <p
                                                class="m-0 text-body-md text-on-surface-variant"
                                                data-testid="collect-note"
                                            >
                                                {{ texts.collectNote }}
                                            </p>
                                        }
                                        @case ("dispute") {
                                            <zx-text-field
                                                [label]="texts.reasonLabel"
                                                [hint]="texts.reasonHint"
                                                autocomplete="off"
                                                [value]="reason()"
                                                [invalid]="reasonIssue() !== null"
                                                [touched]="reasonIssue() !== null"
                                                [errors]="reasonErrors()"
                                                (valueChange)="reason.set($event)"
                                            />
                                        }
                                        @case ("resolve") {
                                            <fieldset class="m-0 flex flex-col gap-gutter-sm border-0 p-0">
                                                <legend class="sr-only">{{ texts.resolveLabel }}</legend>
                                                <label
                                                    class="flex min-h-11 cursor-pointer items-start gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                                                >
                                                    <input
                                                        type="radio"
                                                        name="resolution"
                                                        class="mt-1 h-4 w-4"
                                                        value="KEEP"
                                                        data-testid="resolve-keep"
                                                        [checked]="resolution() === 'KEEP'"
                                                        (change)="resolution.set('KEEP')"
                                                    />
                                                    <span class="flex flex-col gap-gutter-xs">
                                                        <span class="font-title text-title-md text-on-surface">{{
                                                            texts.resolveKeep
                                                        }}</span>
                                                        <span class="text-body-md text-on-surface-variant">{{
                                                            texts.resolveKeepHelp(debtor())
                                                        }}</span>
                                                    </span>
                                                </label>
                                                <label
                                                    class="flex min-h-11 items-start gap-gutter-sm rounded border border-outline-variant p-gutter-md"
                                                    [class.cursor-pointer]="cancellable()"
                                                    [class.opacity-60]="!cancellable()"
                                                >
                                                    <input
                                                        type="radio"
                                                        name="resolution"
                                                        class="mt-1 h-4 w-4"
                                                        value="CANCEL"
                                                        data-testid="resolve-cancel"
                                                        aria-describedby="resolve-cancel-help"
                                                        [disabled]="!cancellable()"
                                                        [checked]="resolution() === 'CANCEL'"
                                                        (change)="resolution.set('CANCEL')"
                                                    />
                                                    <span class="flex flex-col gap-gutter-xs">
                                                        <span class="font-title text-title-md text-on-surface">{{
                                                            texts.resolveCancel
                                                        }}</span>
                                                        <span
                                                            id="resolve-cancel-help"
                                                            class="text-body-md text-on-surface-variant"
                                                            data-testid="resolve-cancel-help"
                                                            >{{
                                                                cancellable()
                                                                    ? texts.resolveCancelHelp
                                                                    : texts.resolveCancelBlocked
                                                            }}</span
                                                        >
                                                    </span>
                                                </label>
                                            </fieldset>
                                        }
                                    }
                                    <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                                        <button zxButton type="button" variant="secondary" (click)="closePanel()">
                                            {{ texts.panelBack }}
                                        </button>
                                        <button
                                            zxButton
                                            type="button"
                                            data-testid="panel-confirm"
                                            [variant]="variantOf(open)"
                                            [loading]="busy() === open"
                                            [loadingLabel]="texts.working"
                                            (click)="confirmPanel(open)"
                                        >
                                            {{ texts.panelConfirm }}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    }
                </div>
            </section>
        }
    `,
})
export class DebtActionsComponent {
    private readonly injector = inject(Injector);
    private readonly moneyField = viewChild(MoneyFieldComponent);
    private readonly textField = viewChild(TextFieldComponent);

    readonly debt = input.required<HouseholdDebt>();
    readonly canWrite = input.required<boolean>();
    readonly debtor = input.required<Person>();
    readonly creditor = input.required<Person>();
    readonly busy = input<DebtAction | null>(null);
    readonly closeToken = input(0);
    readonly perform = output<ActionRequest>();

    protected readonly texts = DEBT_TEXTS;
    protected readonly isPanelAction = isPanel;
    protected readonly panel = signal<PanelAction | null>(null);
    protected readonly amount = signal("");
    protected readonly reason = signal("");
    protected readonly resolution = signal<ResolveAction>("KEEP");
    private readonly attempted = signal(false);

    protected readonly actions = computed(() => availableActions(this.debt(), this.canWrite()));
    protected readonly actingAsManager = computed(() => this.actions().length > 0 && isActingAsManager(this.debt()));
    protected readonly hint = computed(() => waitingHint(this.debt(), this.canWrite()));
    protected readonly waiting = computed(() => {
        const hint = this.hint();
        return hint === null || hint === "has_collections_no_cancel" ? null : this.texts.waiting[hint](this.creditor());
    });
    protected readonly cancelNote = computed(() => this.hint() === "has_collections_no_cancel");
    protected readonly visible = computed(() => this.actions().length > 0 || this.hint() !== null);
    protected readonly cancellable = computed(() => canResolveWithCancel(this.debt()));
    protected readonly remainingText = computed(() => formatMoney(collectLimit(this.debt())));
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
    protected readonly reasonIssue = computed(() => {
        const length = this.reason().trim().length;
        if (length > REASON_LIMIT) {
            return this.texts.reasonTooLong;
        }
        return length === 0 && this.attempted() ? this.texts.reasonRequired : null;
    });
    protected readonly reasonErrors = computed(() => {
        const message = this.reasonIssue();
        return message === null ? [] : [{ kind: "reason", message }];
    });

    constructor() {
        // El panel se cierra solo cuando la acción deja de estar disponible: la deuda cambió de estado.
        effect(() => {
            const open = this.panel();
            if (open !== null && !this.actions().includes(open)) {
                untracked(() => {
                    this.panel.set(null);
                });
            }
        });
        effect(() => {
            if (this.closeToken() > 0) {
                untracked(() => {
                    this.panel.set(null);
                });
            }
        });
    }

    protected variantOf(action: DebtAction): ButtonVariant {
        return VARIANTS[action];
    }

    protected choose(action: DebtAction): void {
        if (isPanel(action)) {
            if (this.panel() === action) {
                this.closePanel();
                return;
            }
            this.amount.set("");
            this.reason.set("");
            this.resolution.set("KEEP");
            this.attempted.set(false);
            this.panel.set(action);
            afterNextRender(
                () => {
                    (action === "collect" ? this.moneyField() : this.textField())?.focus();
                },
                { injector: this.injector },
            );
            return;
        }
        this.perform.emit({ action });
    }

    protected collectAll(): void {
        this.amount.set(centsToInput(collectLimit(this.debt())));
    }

    protected confirmPanel(action: PanelAction): void {
        this.attempted.set(true);
        if (action === "collect") {
            const cents = parseMoney(this.amount());
            if (cents === null || cents > collectLimit(this.debt())) {
                return;
            }
            this.perform.emit({ action, amountInCents: cents });
            return;
        }
        if (action === "dispute") {
            const text = this.reason().trim();
            if (text.length === 0 || text.length > REASON_LIMIT) {
                return;
            }
            this.perform.emit({ action, reason: text });
            return;
        }
        this.perform.emit({ action, resolution: this.cancellable() ? this.resolution() : "KEEP" });
    }

    protected closePanel(): void {
        this.panel.set(null);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }
}
