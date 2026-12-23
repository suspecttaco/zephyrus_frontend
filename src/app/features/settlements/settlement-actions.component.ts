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
    isActingAsManager,
    waitingHint,
    type ActionContext,
    type Settlement,
    type SettlementAction,
} from "@app/core/settlements";
import { AlertComponent, ButtonComponent, leavePane, TextFieldComponent, type ButtonVariant } from "@app/shared";
import type { Person } from "./people";
import { SETTLEMENT_TEXTS, type PanelAction } from "./settlements-texts";

const NOTES_LIMIT = 1000;
const PANELS: readonly SettlementAction[] = ["declare", "reject", "cancel"];

const ICONS = {
    notify: "notifications_active",
    declare: "payments",
    verify: "verified",
    reject: "undo",
    cancel: "cancel",
    remove: "delete",
} satisfies Record<SettlementAction, string>;

const BUTTON =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60";
// El mockup dibuja «Cancelar» (error) a la izquierda y «Declarar pago» (primario) a la derecha; el resto de acciones sigue ese mismo orden y estilo.
const BUTTONS = {
    notify: `${BUTTON} bg-primary px-gutter-lg text-on-primary hover:opacity-95`,
    declare: `${BUTTON} bg-primary px-gutter-lg text-on-primary hover:opacity-95`,
    verify: `${BUTTON} bg-primary px-gutter-lg text-on-primary hover:opacity-95`,
    reject: `${BUTTON} border border-outline-variant bg-surface px-gutter-md text-on-surface hover:bg-surface-container`,
    cancel: `${BUTTON} bg-error-container px-gutter-md text-on-error-container hover:opacity-90`,
    remove: `${BUTTON} bg-error-container px-gutter-md text-on-error-container hover:opacity-90`,
} satisfies Record<SettlementAction, string>;
const WEIGHT: Record<SettlementAction, number> = { cancel: 0, remove: 0, reject: 1, notify: 2, declare: 2, verify: 2 };

const VARIANTS = {
    notify: "primary",
    declare: "primary",
    verify: "primary",
    reject: "secondary",
    cancel: "destructive",
    remove: "destructive",
} satisfies Record<SettlementAction, ButtonVariant>;

export interface ActionRequest {
    action: SettlementAction;
    notes?: string;
}

function isPanel(action: SettlementAction): action is PanelAction {
    return PANELS.includes(action);
}

@Component({
    selector: "zx-settlement-actions",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, TextFieldComponent],
    host: { class: "block" },
    template: `
        @if (visible()) {
            <section
                class="zx-item-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                [attr.aria-label]="texts.actionsTitle"
            >
                <div class="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                    <div class="flex min-w-0 flex-col gap-1">
                        <h2 id="actions-heading" class="font-headline text-title-lg text-on-surface">
                            {{ texts.actionsTitle }}
                        </h2>
                        @if (actingAsManager()) {
                            <zx-alert variant="info" icon="manage_accounts" data-testid="acting-as-manager">{{
                                texts.actingAsManager
                            }}</zx-alert>
                        }
                        @if (waiting(); as text) {
                            <p
                                class="m-0 font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere]"
                                data-testid="waiting"
                            >
                                {{ text }}
                            </p>
                        } @else if (declareHelp()) {
                            <p class="m-0 font-body text-body-md text-on-surface-variant" data-testid="actions-help">
                                {{ texts.declareHelp }}
                            </p>
                        }
                    </div>
                    <div
                        class="flex flex-wrap items-center gap-gutter-sm sm:shrink-0"
                        role="group"
                        [attr.aria-label]="texts.actionsTitle"
                    >
                        @for (action of actions(); track action) {
                            <button
                                type="button"
                                [class]="buttonClasses(action)"
                                [attr.data-testid]="'action-' + action"
                                [disabled]="busy() !== null"
                                [attr.aria-busy]="busy() === action ? 'true' : null"
                                [attr.aria-expanded]="isPanelAction(action) ? panel() === action : null"
                                (click)="choose(action)"
                            >
                                <span
                                    class="material-symbols-outlined text-[18px]"
                                    [class.animate-spin]="busy() === action"
                                    [class.motion-reduce:animate-none]="busy() === action"
                                    aria-hidden="true"
                                    >{{ busy() === action ? "progress_activity" : iconOf(action) }}</span
                                >
                                <span>{{ busy() === action ? texts.working : texts.actionLabels[action] }}</span>
                            </button>
                        }
                    </div>
                </div>
                <div class="grid empty:hidden">
                    @if (panel(); as open) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <div
                                    class="flex flex-col gap-gutter-sm rounded-md border border-outline-variant p-gutter-md"
                                    data-testid="action-panel"
                                >
                                    <zx-text-field
                                        [label]="texts.panelNoteLabels[open]"
                                        [hint]="texts.notesHint"
                                        autocomplete="off"
                                        [value]="note()"
                                        [invalid]="tooLong()"
                                        [touched]="tooLong()"
                                        [errors]="tooLongErrors"
                                        (valueChange)="note.set($event)"
                                    />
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
                                            [blocked]="tooLong()"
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
export class SettlementActionsComponent {
    private readonly injector = inject(Injector);
    private readonly field = viewChild(TextFieldComponent);

    readonly settlement = input.required<Settlement>();
    readonly ctx = input.required<ActionContext>();
    readonly debtor = input.required<Person>();
    readonly creditor = input.required<Person>();
    readonly busy = input<SettlementAction | null>(null);
    readonly perform = output<ActionRequest>();

    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly isPanelAction = isPanel;
    protected readonly panel = signal<PanelAction | null>(null);
    protected readonly note = signal("");
    protected readonly tooLongErrors = [{ kind: "max", message: SETTLEMENT_TEXTS.notesTooLong }];
    protected readonly actions = computed(() =>
        [...availableActions(this.settlement(), this.ctx())].sort((a, b) => WEIGHT[a] - WEIGHT[b]),
    );
    protected readonly declareHelp = computed(() => this.actions().includes("declare"));
    protected readonly actingAsManager = computed(
        () => this.actions().length > 0 && isActingAsManager(this.settlement(), this.ctx()),
    );
    protected readonly waiting = computed(() => {
        const hint = waitingHint(this.settlement(), this.ctx());
        if (hint === null) {
            return null;
        }
        return hint === "debtor_to_declare"
            ? this.texts.waiting[hint](this.debtor())
            : this.texts.waiting[hint](this.creditor());
    });
    protected readonly visible = computed(() => this.actions().length > 0 || this.waiting() !== null);
    protected readonly tooLong = computed(() => this.note().trim().length > NOTES_LIMIT);

    constructor() {
        // El panel se cierra solo cuando la acción deja de estar disponible: la liquidación cambió de estado.
        effect(() => {
            const open = this.panel();
            if (open !== null && !this.actions().includes(open)) {
                untracked(() => {
                    this.panel.set(null);
                });
            }
        });
    }

    protected variantOf(action: SettlementAction): ButtonVariant {
        return VARIANTS[action];
    }

    protected buttonClasses(action: SettlementAction): string {
        return BUTTONS[action];
    }

    protected iconOf(action: SettlementAction): string {
        return ICONS[action];
    }

    protected choose(action: SettlementAction): void {
        if (isPanel(action)) {
            if (this.panel() === action) {
                this.closePanel();
                return;
            }
            this.note.set("");
            this.panel.set(action);
            afterNextRender(
                () => {
                    this.field()?.focus();
                },
                { injector: this.injector },
            );
            return;
        }
        this.perform.emit({ action });
    }

    protected confirmPanel(action: PanelAction): void {
        if (this.tooLong()) {
            return;
        }
        const notes = this.note().trim();
        this.perform.emit(notes === "" ? { action } : { action, notes });
    }

    protected closePanel(): void {
        this.panel.set(null);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }
}
