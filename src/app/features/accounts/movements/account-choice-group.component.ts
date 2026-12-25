import { NgTemplateOutlet } from "@angular/common";
import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    input,
    model,
    output,
    signal,
    untracked,
    viewChildren,
} from "@angular/core";
import type { FormValueControl, ValidationError } from "@angular/forms/signals";
import { MoneyPipe, ValueFlashDirective } from "@app/shared";
import { isCredit, TYPE_ICONS, TYPE_LABELS, type Account } from "../account-model";
import { MOVEMENT_TEXTS } from "./movements-texts";

const TILE =
    "text-left p-gutter-sm rounded border transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60";
// El mosaico de una línea alterna entre `border` y `border-2`: el ancho no puede venir ya en la base.
const TILE_FLAT = TILE.replace("rounded border", "rounded");
const SELECTED = "border-primary bg-primary-container/30";
const IDLE = "border-outline-variant bg-surface hover:bg-surface-container-low";
const ICON = "flex h-9 w-9 shrink-0 items-center justify-center rounded-md";

let nextId = 0;

// Cuentas como opciones de un grupo de radios: filas con icono y tipo en escritorio, dos columnas con nombre e importe en móvil.
@Component({
    selector: "zx-account-choice-group",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, NgTemplateOutlet, ValueFlashDirective],
    host: { class: "flex flex-col gap-gutter-xs" },
    template: `
        <span data-field-label [id]="labelId" class="font-label text-label-lg text-on-surface">{{ label() }}</span>
        <ng-template #tileContent let-account>
            @if (inline()) {
                <span
                    class="material-symbols-outlined shrink-0 text-[18px]"
                    [class]="account.id === value() ? 'text-primary' : 'text-on-surface-variant'"
                    aria-hidden="true"
                    >{{ icon(account) }}</span
                >
                <span class="flex min-w-0 flex-col">
                    <span class="truncate font-label text-label-md text-on-surface">{{ account.name }}</span>
                    <span
                        class="rounded-sm font-mono text-label-sm tabular-nums text-on-surface-variant"
                        [zxValueFlash]="amount(account)"
                        >{{ amount(account) | zxMoney }}</span
                    >
                </span>
            } @else if (compact()) {
                <span class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]">{{
                    account.name
                }}</span>
                <span
                    class="rounded-sm font-mono text-label-md tabular-nums whitespace-nowrap text-on-surface-variant"
                    [zxValueFlash]="amount(account)"
                    >{{ amount(account) | zxMoney }}</span
                >
            } @else {
                <span [class]="iconClasses(account)" aria-hidden="true">
                    <span class="material-symbols-outlined text-[18px]">{{ icon(account) }}</span>
                </span>
                <span class="flex min-w-0 flex-col">
                    <span class="truncate font-label text-label-lg text-on-surface">{{ account.name }}</span>
                    <span class="font-label text-label-sm text-on-surface-variant">{{ kind(account) }}</span>
                    <span
                        class="rounded-sm font-mono text-mono-md tabular-nums text-on-surface"
                        [zxValueFlash]="amount(account)"
                        >{{ amount(account) | zxMoney }}</span
                    >
                </span>
            }
        </ng-template>
        @if (locked()) {
            <div role="group" [class]="gridClasses()" [attr.aria-labelledby]="labelId" data-testid="locked-account">
                @for (account of lockedAccounts(); track account.id) {
                    <div [class]="lockedClasses()">
                        <ng-container
                            [ngTemplateOutlet]="tileContent"
                            [ngTemplateOutletContext]="{ $implicit: account }"
                        />
                    </div>
                }
            </div>
        } @else {
            <div
                role="radiogroup"
                [class]="gridClasses()"
                [attr.aria-labelledby]="labelId"
                [attr.aria-describedby]="showErrors() ? errorsId : null"
                [attr.aria-invalid]="showErrors() ? 'true' : null"
                [class.zx-field-shake]="shaking()"
                (animationend)="shaking.set(false)"
            >
                @for (account of accounts(); track account.id) {
                    <button
                        #radio
                        type="button"
                        role="radio"
                        [class]="tileClasses(account)"
                        [attr.aria-checked]="account.id === value() ? 'true' : 'false'"
                        [tabindex]="account.id === tabStop() ? 0 : -1"
                        [disabled]="disabled()"
                        (click)="select(account)"
                        (keydown)="onKeydown($event, account)"
                        (blur)="touch.emit()"
                    >
                        <ng-container
                            [ngTemplateOutlet]="tileContent"
                            [ngTemplateOutletContext]="{ $implicit: account }"
                        />
                    </button>
                }
            </div>
        }
        @if (showErrors()) {
            @for (key of [messageKey()]; track key) {
                <ul [id]="errorsId" class="zx-error-msg m-0 flex list-none flex-col gap-gutter-xs p-0">
                    @for (message of messages(); track message) {
                        <li class="flex items-start gap-gutter-xs font-label text-label-md text-error">
                            <span class="material-symbols-outlined shrink-0 text-title-md" aria-hidden="true"
                                >error</span
                            >
                            <span>{{ message }}</span>
                        </li>
                    }
                </ul>
            }
        }
    `,
})
export class AccountChoiceGroupComponent implements FormValueControl<string> {
    readonly value = model("");
    readonly accounts = input.required<readonly Account[]>();
    readonly label = input.required<string>();
    readonly compact = input(false);
    // Mosaicos de una línea (icono, nombre e importe) del modal de deuda personal.
    readonly inline = input(false);
    readonly locked = input(false);
    readonly errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
    readonly touched = input(false);
    readonly invalid = input(false);
    readonly disabled = input(false);
    readonly touch = output();

    private readonly radios = viewChildren<ElementRef<HTMLButtonElement>>("radio");
    private readonly id = nextId++;
    private shownKey: string | null = null;

    protected readonly labelId = `zx-account-choice-${String(this.id)}-label`;
    protected readonly errorsId = `zx-account-choice-${String(this.id)}-errors`;
    protected readonly shaking = signal(false);
    protected readonly messages = computed(() => [
        ...new Set(this.errors().flatMap((error) => (error.message ? [error.message] : []))),
    ]);
    protected readonly messageKey = computed(() => this.messages().join("\u0000"));
    protected readonly showErrors = computed(() => this.invalid() && this.touched() && this.messages().length > 0);
    protected readonly lockedAccounts = computed(() =>
        this.accounts().filter((account) => account.id === this.value()),
    );
    private readonly columns = computed(() => {
        const shown = this.locked() ? this.lockedAccounts() : this.accounts();
        if (shown.length === 1) {
            return "grid-cols-1";
        }
        return this.compact() ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-3";
    });
    protected readonly gridClasses = computed(
        () => `grid ${this.inline() ? "gap-gutter-xs" : "gap-gutter-sm"} ${this.columns()}`,
    );
    protected readonly lockedClasses = computed(
        () =>
            `text-left p-gutter-sm rounded border ${SELECTED} ${this.compact() ? "flex min-h-11 flex-col gap-0.5" : "flex items-start gap-gutter-sm"}`,
    );
    protected readonly tabStop = computed(() => {
        const all = this.accounts();
        return (all.find((account) => account.id === this.value()) ?? all.at(0))?.id;
    });

    constructor() {
        effect(() => {
            const key = this.showErrors() ? this.messageKey() : null;
            untracked(() => {
                if (key !== null && key !== this.shownKey) {
                    this.shaking.set(true);
                }
                this.shownKey = key;
            });
        });
    }

    focus(options?: FocusOptions): void {
        const index = this.accounts().findIndex((account) => account.id === this.tabStop());
        if (index >= 0) {
            this.radios()[index].nativeElement.focus(options);
        }
    }

    protected tileClasses(account: Account): string {
        if (this.inline()) {
            return `${TILE_FLAT} flex min-h-11 items-center gap-gutter-xs sm:min-h-0 ${
                account.id === this.value() ? "border-2 border-primary bg-primary-container/30" : `border ${IDLE}`
            }`;
        }
        const layout = this.compact() ? "flex min-h-11 flex-col gap-0.5" : "flex items-start gap-gutter-sm";
        return `${TILE} ${layout} ${account.id === this.value() ? SELECTED : IDLE}`;
    }

    protected iconClasses(account: Account): string {
        return `${ICON} ${account.id === this.value() ? "bg-primary/10 text-primary" : "bg-surface-container text-on-surface-variant"}`;
    }

    protected icon(account: Account): string {
        return TYPE_ICONS[account.type];
    }

    protected kind(account: Account): string {
        const label = isCredit(account.type) ? MOVEMENT_TEXTS.available : MOVEMENT_TEXTS.balanceLabel;
        return `${TYPE_LABELS[account.type]} · ${label}`;
    }

    protected amount(account: Account): number {
        return isCredit(account.type) ? (account.availableCreditInCents ?? 0) : account.balanceInCents;
    }

    protected select(account: Account): void {
        if (!this.disabled()) {
            this.value.set(account.id);
        }
    }

    protected onKeydown(event: KeyboardEvent, current: Account): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined || this.disabled()) {
            return;
        }
        event.preventDefault();
        const all = this.accounts();
        const index = (all.indexOf(current) + step + all.length) % all.length;
        this.value.set(all[index].id);
        this.radios()[index].nativeElement.focus();
    }
}
