import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    type AnimationCallbackEvent,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { BalancesApi, type DirectBalance } from "@app/core/balances";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import { directBalanceOf, type SettlementBody, type SettleResult } from "@app/core/settlements";
import {
    AlertComponent,
    AvatarComponent,
    bindServerErrors,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    centsToInput,
    ConfirmDialogService,
    ErrorStateComponent,
    formatMoney,
    leavePane,
    MoneyFieldComponent,
    PageHeaderComponent,
    parseMoney,
    SegmentedControlComponent,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
    ValueFlashDirective,
    type HasUnsavedChanges,
    type SegmentedOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { personOf } from "./people";
import { SettlementMutations, type CreateOutcome, type SettleOutcome } from "./settlement-mutations.service";
import { contextFor, roleStateOf } from "./settlements-context";
import { parseFormParams, type SettleMode } from "./settlements-params";
import { SETTLEMENT_MESSAGES, SETTLEMENT_TEXTS } from "./settlements-texts";

const NOTES_LIMIT = 1000;

interface FormModel {
    amount: string;
    notes: string;
}

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-settlement-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        AvatarComponent,
        ButtonComponent,
        CardDirective,
        ErrorStateComponent,
        FormField,
        MoneyFieldComponent,
        PageHeaderComponent,
        RouterLink,
        SegmentedControlComponent,
        SkeletonComponent,
        TextFieldComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.formTitle" [subtitle]="subtitle()" />

        @if (active.status() === "error") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (roleState() === "failed") {
            <zx-error-state (retry)="reloadRole()" />
        } @else if (directError() !== null) {
            @if (unknownResult()) {
                <zx-alert variant="warning" icon="help" data-testid="unknown-result-kept">
                    {{ texts.unknownResult }}
                    <a class="ml-gutter-sm inline-flex min-h-11 items-center underline" routerLink="/liquidaciones">{{
                        texts.viewSettlements
                    }}</a>
                </zx-alert>
            }
            <zx-error-state [error]="directError()" (retry)="reloadDirect()" />
        } @else if (!ready()) {
            <zx-skeleton kind="card" [rows]="4" />
        } @else if (!pairValid()) {
            <zx-alert variant="warning" data-testid="invalid-pair">{{ texts.invalidPair }}</zx-alert>
            <a [class]="secondaryClasses" routerLink="/liquidaciones">{{ texts.backToList }}</a>
        } @else if (!allowed()) {
            <zx-alert variant="warning" data-testid="not-allowed">{{ texts.notAllowed(debtor()) }}</zx-alert>
            <a [class]="secondaryClasses" routerLink="/liquidaciones">{{ texts.backToList }}</a>
        } @else {
            <form zxCard class="zx-content-in flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                <div class="grid empty:hidden" data-testid="form-error-panel">
                    @if (formError(); as message) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="error">{{ message }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>
                <div class="grid empty:hidden" data-testid="unknown-panel">
                    @if (unknownResult()) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="warning" icon="help">
                                    {{ texts.unknownResult }}
                                    <a
                                        class="ml-gutter-sm inline-flex min-h-11 items-center underline"
                                        routerLink="/liquidaciones"
                                        >{{ texts.viewSettlements }}</a
                                    >
                                </zx-alert>
                            </div>
                        </div>
                    }
                </div>

                <div class="flex flex-col gap-gutter-sm rounded border border-outline-variant p-gutter-md">
                    <div class="flex min-w-0 items-center gap-gutter-sm">
                        <zx-avatar
                            size="md"
                            [name]="debtor().known ? debtor().name : null"
                            [tone]="debtor().known ? 'primary' : 'neutral'"
                        />
                        <zx-avatar
                            size="md"
                            [name]="creditor().known ? creditor().name : null"
                            [tone]="creditor().known ? 'primary' : 'neutral'"
                        />
                        <span
                            class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                            data-testid="form-pair"
                            >{{ texts.pair(debtor(), creditor()) }}</span
                        >
                    </div>
                    <p class="m-0 font-label text-label-lg text-on-surface-variant" data-testid="direct-balance">
                        <span [zxValueFlash]="directCents()">{{ texts.directBalance(money(directCents())) }}</span>
                    </p>
                </div>

                @if (directCents() === 0) {
                    <zx-alert variant="warning" data-testid="no-direct">{{
                        texts.noDirect(debtor(), creditor())
                    }}</zx-alert>
                }
                @if (onBehalf()) {
                    <zx-alert variant="info" icon="manage_accounts" data-testid="on-behalf">{{
                        texts.onBehalf(debtor())
                    }}</zx-alert>
                }

                <zx-segmented-control
                    [label]="texts.modeLabel"
                    [options]="modeOptions"
                    [value]="mode()"
                    (valueChange)="mode.set(modeOf($event))"
                />
                <div aria-live="polite">
                    @for (key of [mode()]; track key) {
                        <p class="zx-content-in m-0 text-body-md text-on-surface-variant" data-testid="mode-help">
                            {{ modeHelp() }}
                        </p>
                    }
                </div>

                <div class="grid grid-cols-1 gap-gutter-md">
                    <zx-money-field [label]="texts.amountLabel" placeholder="0.00" [formField]="settleForm.amount" />
                    <zx-text-field
                        [label]="texts.notesLabel"
                        [hint]="texts.notesHint"
                        autocomplete="off"
                        [formField]="settleForm.notes"
                    />
                </div>

                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" routerLink="/liquidaciones">{{ texts.backToList }}</a>
                    <button
                        zxButton
                        type="submit"
                        [loading]="settleForm().submitting()"
                        [loadingLabel]="texts.submitting"
                        [blocked]="directCents() === 0"
                    >
                        {{ mode() === "saldar" ? texts.submitSettle : texts.submitCreate }}
                    </button>
                </div>
            </form>
        }
    `,
})
export class SettlementFormPageComponent implements HasUnsavedChanges {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly balances = inject(BalancesApi);
    private readonly mutations = inject(SettlementMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly query = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
    private attempt = 0;
    private loadedGroup: string | null = null;
    private prefilled = false;
    private leaving = false;
    private sending = false;
    private initial: string | null = null;

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly modeOptions: readonly SegmentedOption[] = [
        { value: "saldar", label: SETTLEMENT_TEXTS.modeSettle },
        { value: "liquidacion", label: SETTLEMENT_TEXTS.modeCreate },
    ];
    protected readonly params = computed(() => parseFormParams(this.query()));
    protected readonly mode = signal<SettleMode>(this.params()?.mode ?? "saldar");
    protected readonly directList = signal<readonly DirectBalance[] | null>(null);
    protected readonly directError = signal<unknown>(null);
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);

    private readonly model = signal<FormModel>({ amount: "", notes: "" });
    private readonly me = computed(() => this.auth.user()?.id ?? null);

    protected readonly roleState = computed(() => roleStateOf(this.directory, this.active.activeId()));
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.active.activeId()));
    protected readonly pairValid = computed(() => {
        const params = this.params();
        return params !== null && params.from !== params.to;
    });
    protected readonly debtor = computed(() => personOf(this.params()?.from ?? "", this.me(), this.directory));
    protected readonly creditor = computed(() => personOf(this.params()?.to ?? "", this.me(), this.directory));
    protected readonly allowed = computed(() => this.ctx().manager || this.debtor().isMe);
    protected readonly onBehalf = computed(() => this.ctx().manager && !this.debtor().isMe);
    protected readonly directCents = computed(() => {
        const list = this.directList();
        const params = this.params();
        return list === null || params === null ? null : directBalanceOf(list, params.from, params.to);
    });
    protected readonly ready = computed(
        () =>
            this.active.status() === "ready" &&
            this.active.activeId() !== null &&
            this.params() !== null &&
            this.roleState() === "ready" &&
            (!this.pairValid() || this.directList() !== null),
    );
    protected readonly subtitle = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? undefined : this.texts.formSubtitle(name);
    });
    protected readonly modeHelp = computed(() =>
        this.mode() === "saldar"
            ? this.texts.modeSettleHelp(this.creditor())
            : this.texts.modeCreateHelp(this.creditor()),
    );

    protected readonly settleForm = form(this.model, (path) => {
        validate(path.amount, ({ value }) => {
            const cents = parseMoney(value());
            if (cents === null) {
                return { kind: "amount", message: SETTLEMENT_TEXTS.amountRequired };
            }
            const available = this.directCents();
            return available !== null && available > 0 && cents > available
                ? { kind: "amount", message: SETTLEMENT_TEXTS.overBalance(formatMoney(available)) }
                : undefined;
        });
        validate(path.notes, ({ value }) =>
            value().trim().length > NOTES_LIMIT ? { kind: "notes", message: SETTLEMENT_TEXTS.notesTooLong } : undefined,
        );
    });

    constructor() {
        effect(() => {
            const status = this.active.status();
            const id = this.active.activeId();
            const params = this.params();
            const roleState = this.roleState();
            const canWrite = this.ctx().canWrite;
            untracked(() => {
                if (status === "idle" || status === "loading" || status === "error") {
                    return;
                }
                if (id === null || params === null) {
                    this.leave();
                    return;
                }
                if (id !== this.loadedGroup) {
                    this.loadedGroup = id;
                    this.directory.requestRosters([id]);
                    if (params.from !== params.to) {
                        void this.fetchDirect(id);
                    }
                }
                if (roleState === "ready" && !canWrite) {
                    this.toasts.show({ variant: "warning", message: SETTLEMENT_TEXTS.readOnlyForm });
                    this.leave();
                }
            });
        });
        effect(() => {
            const available = this.directCents();
            if (available !== null && !this.prefilled) {
                this.prefilled = true;
                untracked(() => {
                    const wanted = this.params()?.amountInCents ?? available;
                    const start = Math.min(wanted, available);
                    this.model.update((value) => ({ ...value, amount: start > 0 ? centsToInput(start) : "" }));
                    this.initial = this.signature();
                });
            }
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && this.initial !== null && this.signature() !== this.initial;
    }

    protected money(cents: number | null): string {
        return formatMoney(cents ?? 0);
    }

    protected modeOf(value: string): SettleMode {
        return value === "liquidacion" ? "liquidacion" : "saldar";
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected reloadRole(): void {
        const id = this.active.activeId();
        if (id !== null) {
            this.refreshRole(id);
        }
    }

    protected reloadDirect(): void {
        const id = this.active.activeId();
        if (id !== null) {
            void this.fetchDirect(id);
        }
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.sending || !this.canSubmit()) {
            return;
        }
        this.formError.set(null);
        this.unknownResult.set(false);
        this.sending = true;
        try {
            const succeeded = await submit(this.settleForm, {
                action: () => this.send(),
                onInvalid: () => {
                    focusFirstInvalid(this.settleForm);
                },
            });
            if (!succeeded) {
                focusFirstInvalid(this.settleForm);
            }
        } finally {
            // Tras el 201 se mantiene cerrado hasta que la navegación termine de salir de la página.
            if (!this.leaving) {
                this.sending = false;
            }
        }
    }

    private canSubmit(): boolean {
        return (this.directCents() ?? 0) > 0 && this.allowed();
    }

    private signature(): string {
        return JSON.stringify([this.model(), this.mode()]);
    }

    private leave(): void {
        this.leaving = true;
        void this.router.navigate(["/liquidaciones"], { replaceUrl: true });
    }

    private refreshRole(groupId: string): void {
        this.directory.invalidateRoster(groupId);
        this.directory.requestRosters([groupId]);
    }

    private async fetchDirect(groupId: string): Promise<readonly DirectBalance[] | null> {
        const current = ++this.attempt;
        this.directError.set(null);
        try {
            const { data } = await firstValueFrom(this.balances.direct(groupId));
            if (current !== this.attempt) {
                return null;
            }
            this.directList.set(data);
            return data;
        } catch (error) {
            if (current !== this.attempt) {
                return null;
            }
            if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
                this.active.drop(groupId);
                this.loadedGroup = null;
            } else {
                this.directError.set(error);
            }
            return null;
        }
    }

    private async send() {
        const groupId = this.active.activeId();
        const params = this.params();
        const amountInCents = parseMoney(this.model().amount);
        if (groupId === null || params === null || amountInCents === null) {
            return undefined;
        }
        const notes = this.model().notes.trim();
        const body: SettlementBody = {
            groupId,
            fromUserId: params.from,
            toUserId: params.to,
            amountInCents,
            ...(notes === "" ? {} : { notes }),
        };
        if (this.mode() === "saldar") {
            const confirmed = await this.confirm.confirm({
                title: this.texts.confirmSettleTitle(formatMoney(amountInCents), this.creditor()),
                message: this.texts.modeSettleHelp(this.creditor()),
                confirmLabel: this.texts.confirmSettle,
                cancelLabel: this.texts.confirmBack,
            });
            if (!confirmed) {
                return undefined;
            }
            return this.handle(await this.mutations.settle(body), body, "saldar");
        }
        return this.handle(await this.mutations.create(body), body, "liquidacion");
    }

    private async handle(outcome: SettleOutcome | CreateOutcome, body: SettlementBody, mode: SettleMode) {
        switch (outcome.kind) {
            case "done": {
                const message =
                    mode === "saldar"
                        ? this.texts.settled(
                              (outcome.settlement as SettleResult).remainingInCents,
                              this.creditor(),
                              formatMoney((outcome.settlement as SettleResult).remainingInCents),
                          )
                        : this.texts.created;
                this.toasts.show({ variant: "success", message });
                this.leaving = true;
                void this.router.navigate(["/liquidaciones", outcome.settlement.id], { replaceUrl: true });
                return undefined;
            }
            case "invalid":
                return this.bindInvalid(outcome.error);
            case "forbidden":
                this.formError.set(this.texts.forbidden);
                this.refreshRole(body.groupId);
                return undefined;
            case "gone":
                this.toasts.show({ variant: "error", message: this.texts.householdGone });
                this.active.drop(body.groupId);
                this.leave();
                return undefined;
            case "conflict":
                await this.explainBalance(body);
                return undefined;
            case "unprocessable":
                this.formError.set(this.texts.unprocessable);
                this.refreshRole(body.groupId);
                return undefined;
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return undefined;
            default:
                this.unknownResult.set(true);
                void this.fetchDirect(body.groupId);
                return undefined;
        }
    }

    // El 409 de saldar y de crear no dice la causa: se recarga el saldo directo y se muestra el actual.
    private async explainBalance(body: SettlementBody): Promise<void> {
        const list = await this.fetchDirect(body.groupId);
        const available = list === null ? 0 : directBalanceOf(list, body.fromUserId, body.toUserId);
        this.formError.set(
            available > 0
                ? this.texts.balanceChanged(this.debtor(), this.creditor(), formatMoney(available))
                : this.texts.balanceGone(this.debtor(), this.creditor()),
        );
        const typed = parseMoney(this.model().amount);
        if (available > 0 && typed !== null && typed > available) {
            this.model.update((value) => ({ ...value, amount: centsToInput(available) }));
        }
    }

    private bindInvalid(error: ApiError) {
        const fields = this.settleForm;
        const byApiName = { amountInCents: fields.amount, notes: fields.notes } as unknown as FieldTree<unknown>;
        const bound = bindServerErrors(error, byApiName, SETTLEMENT_MESSAGES);
        if (bound.unbound.length > 0) {
            this.formError.set(describeApiError(error));
        }
        return bound.errors;
    }
}
