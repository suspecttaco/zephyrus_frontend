import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    model,
    viewChild,
    viewChildren,
    type AnimationCallbackEvent,
} from "@angular/core";
import {
    AvatarComponent,
    centsToInput,
    formatMoney,
    leavePane,
    MoneyFieldComponent,
    MoneyPipe,
    paneClass,
    ValueFlashDirective,
} from "@app/shared";
import {
    customAmounts,
    equalShares,
    markedMembers,
    sumOf,
    validateSplit,
    type SplitMode,
    type SplitState,
} from "./expense-split";
import { EXPENSE_TEXTS } from "./expenses-texts";

export interface EditorMember {
    userId: string;
    name: string;
    avatarName?: string;
    mine: boolean;
}

const MODE_OPTIONS: readonly { value: SplitMode; label: string }[] = [
    { value: "equal", label: EXPENSE_TEXTS.equalOption },
    { value: "custom", label: EXPENSE_TEXTS.customOption },
];

const MODE_BASE =
    "min-h-11 rounded-full px-gutter-md font-label text-label-md transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:min-h-8";
let editors = 0;

@Component({
    selector: "zx-split-editor",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, MoneyFieldComponent, MoneyPipe, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <div
            class="flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-md sm:gap-gutter-xs sm:pt-gutter-sm"
        >
            <div
                class="flex flex-col gap-gutter-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-gutter-sm"
            >
                <span class="font-label text-label-lg text-on-surface">{{ texts.splitTitle }}</span>
                <div
                    role="radiogroup"
                    class="grid grid-cols-2 rounded-full border border-outline-variant bg-surface-container p-1 sm:inline-flex sm:items-center"
                    [attr.aria-label]="texts.splitTypeLabel"
                >
                    @for (option of modeOptions; track option.value) {
                        <button
                            #radio
                            type="button"
                            role="radio"
                            [class]="modeClasses(option.value)"
                            [attr.aria-checked]="option.value === state().mode ? 'true' : 'false'"
                            [tabindex]="option.value === state().mode ? 0 : -1"
                            (click)="setMode(option.value)"
                            (keydown)="onModeKeydown($event)"
                        >
                            {{ option.label }}
                        </button>
                    }
                </div>
            </div>

            <ul
                class="m-0 flex list-none flex-col divide-y divide-outline-variant rounded-md border border-outline-variant bg-surface-container-low p-0"
                [attr.aria-label]="texts.splitMembers"
            >
                @for (member of members(); track member.userId; let index = $index) {
                    <li class="zx-item-in flex flex-col" [style.--zx-index]="index" data-testid="split-row">
                        <div class="flex items-center justify-between gap-gutter-md pr-gutter-md">
                            <label
                                class="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-gutter-sm self-stretch py-1.5 pl-gutter-md sm:min-h-0"
                            >
                                <input
                                    #box
                                    type="checkbox"
                                    class="h-5 w-5 shrink-0 cursor-pointer accent-primary sm:h-4 sm:w-4"
                                    [checked]="isMarked(member.userId)"
                                    [attr.aria-labelledby]="nameId(index)"
                                    [attr.aria-invalid]="serverRowIssue(member.userId) !== null ? 'true' : null"
                                    [attr.aria-describedby]="
                                        serverRowIssue(member.userId) !== null ? issueId(index) : null
                                    "
                                    (change)="toggle(member.userId, isChecked($event))"
                                />
                                <zx-avatar
                                    size="sm"
                                    class="sm:h-6 sm:w-6"
                                    [tone]="member.mine ? 'container' : 'muted'"
                                    [name]="member.avatarName ?? member.name"
                                />
                                <span
                                    [id]="nameId(index)"
                                    class="min-w-0 font-body text-body-md text-on-surface [overflow-wrap:anywhere]"
                                    >{{ member.name }}</span
                                >
                            </label>
                            @if (isMarked(member.userId)) {
                                @if (state().mode === "equal") {
                                    <span
                                        class="font-mono text-mono-md tabular-nums whitespace-nowrap text-on-surface"
                                        data-testid="share"
                                        [zxValueFlash]="shareOf(member.userId)"
                                        >{{ shareOf(member.userId) | zxMoney }}</span
                                    >
                                } @else {
                                    <zx-money-field
                                        class="zx-content-in w-36 shrink-0 [&>label]:sr-only"
                                        [label]="texts.amountOf(member.name)"
                                        [value]="state().amounts.get(member.userId) ?? ''"
                                        [invalid]="rowInvalid(member.userId)"
                                        [touched]="rowInvalid(member.userId)"
                                        [errors]="rowErrors(member)"
                                        (valueChange)="setAmount(member.userId, $event)"
                                    />
                                }
                            } @else {
                                <span
                                    class="font-mono text-mono-md whitespace-nowrap text-on-surface-variant"
                                    aria-hidden="true"
                                    >{{ texts.unmarkedShare }}</span
                                >
                            }
                        </div>
                        @if (serverRowIssue(member.userId); as issue) {
                            <p
                                [id]="issueId(index)"
                                role="alert"
                                class="zx-content-in m-0 flex items-center gap-gutter-xs pb-gutter-xs pl-gutter-md pr-gutter-md font-label text-label-md text-error"
                                data-testid="split-row-issue"
                            >
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true">error</span>
                                {{ issue }}
                            </p>
                        }
                    </li>
                }
            </ul>

            <div class="grid empty:hidden" data-testid="split-status">
                @if (mismatch(); as issue) {
                    <div [class]="alertPane" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <div
                                #alert
                                role="alert"
                                tabindex="-1"
                                class="flex flex-col gap-gutter-xs rounded bg-error-container p-gutter-md text-on-error-container focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                data-testid="split-error"
                            >
                                <span class="flex items-center gap-gutter-xs font-label text-label-lg">
                                    <span class="material-symbols-outlined text-title-md" aria-hidden="true"
                                        >error</span
                                    >
                                    {{ texts.mustSum(totalText()) }}
                                </span>
                                <span
                                    class="flex flex-wrap items-center gap-x-gutter-md font-mono text-mono-md tabular-nums"
                                >
                                    <span [zxValueFlash]="sum()">{{ texts.currentSum(sumText()) }}</span>
                                    <span>{{ differenceText(issue.difference) }}</span>
                                </span>
                            </div>
                        </div>
                    </div>
                }
            </div>
            @if (exact()) {
                <p
                    class="zx-content-in m-0 flex items-center gap-gutter-xs font-label text-label-md text-success"
                    data-testid="split-exact"
                >
                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
                    <span class="tabular-nums"
                        >{{ texts.exact }} <span [zxValueFlash]="sum()">{{ sumText() }}</span></span
                    >
                </p>
            }
            @if (hint(); as message) {
                <p class="m-0 font-label text-label-sm text-on-surface-variant" data-testid="split-hint">
                    {{ message }}
                </p>
            }
            <div class="grid empty:hidden">
                @if (centsNote()) {
                    <div [class]="alertPane" (animate.leave)="leaveBackward($event)">
                        <p
                            class="m-0 min-h-0 font-label text-label-md text-on-surface-variant"
                            data-testid="cents-note"
                        >
                            {{ texts.centsNote }}
                        </p>
                    </div>
                }
            </div>
            @if (blockingMessage(); as message) {
                <p
                    #blocking
                    role="alert"
                    tabindex="-1"
                    class="m-0 flex items-center gap-gutter-xs font-label text-label-md text-error focus:outline-none"
                    data-testid="split-blocking"
                >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">error</span>
                    {{ message }}
                </p>
            }
        </div>
    `,
})
export class SplitEditorComponent {
    readonly members = input.required<readonly EditorMember[]>();
    readonly total = input<number | null>(null);
    readonly state = model.required<SplitState>();
    readonly submitted = input(false);
    readonly serverIssue = input<string | null>(null);
    readonly serverRowIssues = input<ReadonlyMap<string, string>>(new Map());

    private readonly alert = viewChild<ElementRef<HTMLElement>>("alert");
    private readonly blocking = viewChild<ElementRef<HTMLElement>>("blocking");
    private readonly fields = viewChildren(MoneyFieldComponent);
    private readonly boxes = viewChildren<ElementRef<HTMLInputElement>>("box");
    private readonly radios = viewChildren<ElementRef<HTMLButtonElement>>("radio");

    protected readonly texts = EXPENSE_TEXTS;
    protected readonly modeOptions = MODE_OPTIONS;
    private readonly uid = `zx-split-${String(++editors)}`;
    protected readonly alertPane = paneClass("forward");

    private readonly issues = computed(() => validateSplit(this.members(), this.state(), this.total()));
    protected readonly mismatch = computed(() => {
        const found = this.issues().find((issue) => issue.kind === "mismatch");
        return found?.kind === "mismatch" ? found : null;
    });
    private readonly missingIds = computed(
        () => new Set(this.issues().flatMap((issue) => (issue.kind === "missing_amount" ? [issue.userId] : []))),
    );
    private readonly shares = computed(() => equalShares(this.members(), this.state().marked, this.total()));
    protected readonly sum = computed(() =>
        this.state().mode === "equal"
            ? sumOf([...this.shares().values()])
            : sumOf([...customAmounts(this.members(), this.state()).values()]),
    );
    protected readonly sumText = computed(() => formatMoney(this.sum()));
    protected readonly totalText = computed(() => formatMoney(this.total() ?? 0));
    protected readonly exact = computed(
        () =>
            this.total() !== null && this.markedCount() > 0 && this.mismatch() === null && this.missingIds().size === 0,
    );
    private readonly markedCount = computed(() => markedMembers(this.members(), this.state().marked).length);
    protected readonly hint = computed(() =>
        this.total() === null && this.markedCount() > 0 ? this.texts.enterTotal : null,
    );
    protected readonly centsNote = computed(() => {
        const total = this.total();
        return (
            this.state().mode === "equal" &&
            total !== null &&
            this.markedCount() > 0 &&
            total % this.markedCount() !== 0
        );
    });
    protected readonly blockingMessage = computed(() => {
        const server = this.serverIssue();
        if (server !== null) {
            return server;
        }
        const first = this.issues().at(0);
        if (first?.kind === "none_marked") {
            return this.texts.noneMarked;
        }
        if (first?.kind === "too_many") {
            return this.texts.tooMany;
        }
        return first?.kind === "zero_share" ? this.texts.zeroShare : null;
    });

    protected isChecked(event: Event): boolean {
        return (event.target as HTMLInputElement).checked;
    }

    protected nameId(index: number): string {
        return `${this.uid}-${String(index)}`;
    }

    protected modeClasses(mode: SplitMode): string {
        return `${MODE_BASE} ${
            mode === this.state().mode
                ? "bg-surface text-on-surface shadow-sm"
                : "text-on-surface-variant hover:text-on-surface"
        }`;
    }

    protected onModeKeydown(event: KeyboardEvent): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) {
            return;
        }
        event.preventDefault();
        const index = (MODE_OPTIONS.findIndex((option) => option.value === this.state().mode) + step + 2) % 2;
        this.setMode(MODE_OPTIONS[index].value);
        this.radios()[index].nativeElement.focus();
    }

    protected isMarked(userId: string): boolean {
        return this.state().marked.has(userId);
    }

    protected shareOf(userId: string): number | null {
        return this.shares().get(userId) ?? null;
    }

    protected serverRowIssue(userId: string): string | null {
        return this.serverRowIssues().get(userId) ?? null;
    }

    protected issueId(index: number): string {
        return `${this.uid}-issue-${String(index)}`;
    }

    protected rowInvalid(userId: string): boolean {
        return this.submitted() && this.missingIds().has(userId);
    }

    protected rowErrors(member: EditorMember) {
        return this.rowInvalid(member.userId)
            ? [{ kind: "required", message: this.texts.missingAmount(member.name) }]
            : [];
    }

    protected differenceText(difference: number): string {
        const amount = formatMoney(Math.abs(difference));
        return difference < 0 ? this.texts.missing(amount) : this.texts.over(amount);
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected setMode(next: SplitMode): void {
        const current = this.state();
        if (next === current.mode) {
            return;
        }
        const amounts = new Map<string, string>();
        if (next === "custom") {
            for (const [userId, cents] of equalShares(this.members(), current.marked, this.total())) {
                amounts.set(userId, centsToInput(cents));
            }
        }
        this.state.set({ mode: next, marked: current.marked, amounts });
    }

    protected toggle(userId: string, checked: boolean): void {
        const current = this.state();
        const marked = new Set(current.marked);
        const amounts = new Map(current.amounts);
        if (checked) {
            marked.add(userId);
            if (current.mode === "custom") {
                amounts.set(userId, "");
            }
        } else {
            marked.delete(userId);
            amounts.delete(userId);
        }
        this.state.set({ ...current, marked, amounts });
    }

    protected setAmount(userId: string, text: string): void {
        const current = this.state();
        this.state.set({ ...current, amounts: new Map(current.amounts).set(userId, text) });
    }

    focusProblem(): void {
        const flagged = this.members().findIndex((member) => this.serverRowIssue(member.userId) !== null);
        if (flagged >= 0) {
            this.focusRow(flagged);
            return;
        }
        const index = markedMembers(this.members(), this.state().marked).findIndex((member) =>
            this.missingIds().has(member.userId),
        );
        if (index >= 0) {
            this.fields().at(index)?.focus();
            return;
        }
        (this.alert() ?? this.blocking())?.nativeElement.focus();
    }

    private focusRow(index: number): void {
        const member = this.members()[index];
        if (this.state().mode === "custom" && this.isMarked(member.userId)) {
            const position = markedMembers(this.members(), this.state().marked).findIndex(
                (item) => item.userId === member.userId,
            );
            if (position >= 0) {
                this.fields().at(position)?.focus();
                return;
            }
        }
        this.boxes().at(index)?.nativeElement.focus();
    }
}
