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
    CheckboxComponent,
    formatMoney,
    leavePane,
    MoneyFieldComponent,
    MoneyPipe,
    paneClass,
    SegmentedControlComponent,
    ValueFlashDirective,
    type SegmentedOption,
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
    known: boolean;
    mine: boolean;
}

const MODE_OPTIONS: SegmentedOption[] = [
    { value: "equal", label: EXPENSE_TEXTS.equalOption },
    { value: "custom", label: EXPENSE_TEXTS.customOption },
];

@Component({
    selector: "zx-split-editor",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        CheckboxComponent,
        MoneyFieldComponent,
        MoneyPipe,
        SegmentedControlComponent,
        ValueFlashDirective,
    ],
    host: { class: "flex flex-col gap-gutter-md" },
    template: `
        <div class="flex flex-col gap-gutter-xs">
            <span class="font-label text-label-lg text-on-surface">{{ texts.splitTitle }}</span>
            <zx-segmented-control
                [label]="texts.splitTypeLabel"
                [options]="modeOptions"
                [value]="state().mode"
                (valueChange)="setMode($event)"
            />
        </div>

        <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.splitMembers">
            @for (member of members(); track member.userId; let index = $index) {
                <li
                    class="zx-item-in flex flex-wrap items-center justify-between gap-gutter-sm rounded border border-outline-variant bg-surface p-gutter-sm"
                    [style.--zx-index]="index"
                    data-testid="split-row"
                >
                    <span class="flex min-w-0 flex-1 items-center gap-gutter-sm">
                        @if (member.known) {
                            <zx-avatar size="md" [name]="member.avatarName ?? member.name" />
                        } @else {
                            <span
                                class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface-variant"
                                aria-hidden="true"
                                data-testid="neutral-avatar"
                            >
                                <span class="material-symbols-outlined text-title-md">person</span>
                            </span>
                        }
                        <zx-checkbox
                            class="min-w-0"
                            [label]="member.name"
                            [checked]="isMarked(member.userId)"
                            (checkedChange)="toggle(member.userId, $event)"
                        />
                    </span>
                    @if (isMarked(member.userId)) {
                        @if (state().mode === "equal") {
                            <span
                                class="font-mono text-mono-md tabular-nums text-on-surface"
                                data-testid="share"
                                [zxValueFlash]="shareOf(member.userId)"
                                >{{ shareOf(member.userId) | zxMoney }}</span
                            >
                        } @else {
                            <zx-money-field
                                class="zx-content-in w-36 [&>label]:sr-only"
                                [label]="texts.amountOf(member.name)"
                                placeholder="0.00"
                                [value]="state().amounts.get(member.userId) ?? ''"
                                [invalid]="rowInvalid(member.userId)"
                                [touched]="rowInvalid(member.userId)"
                                [errors]="rowErrors(member)"
                                (valueChange)="setAmount(member.userId, $event)"
                            />
                        }
                    } @else {
                        <span class="font-mono text-mono-md text-on-surface-variant" aria-hidden="true">{{
                            texts.unmarkedShare
                        }}</span>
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
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true">error</span>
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
                class="zx-content-in m-0 flex items-center gap-gutter-xs font-label text-label-lg text-success"
                data-testid="split-exact"
            >
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">check_circle</span>
                {{ texts.exact }}
                <span class="font-mono tabular-nums" [zxValueFlash]="sum()">{{ sumText() }}</span>
            </p>
        }
        @if (hint(); as message) {
            <p class="m-0 font-label text-label-md text-on-surface-variant" data-testid="split-hint">{{ message }}</p>
        }
        <div class="grid empty:hidden">
            @if (centsNote()) {
                <div [class]="alertPane" (animate.leave)="leaveBackward($event)">
                    <p class="m-0 min-h-0 font-label text-label-md text-on-surface-variant" data-testid="cents-note">
                        {{ texts.centsNote }}
                    </p>
                </div>
            }
        </div>
        <div class="grid empty:hidden">
            @if (zeroNote()) {
                <div [class]="alertPane" (animate.leave)="leaveBackward($event)">
                    <p class="m-0 min-h-0 font-label text-label-md text-on-surface-variant" data-testid="zero-note">
                        {{ texts.zeroNote }}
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
    `,
})
export class SplitEditorComponent {
    readonly members = input.required<readonly EditorMember[]>();
    readonly total = input<number | null>(null);
    readonly state = model.required<SplitState>();
    readonly submitted = input(false);
    readonly serverIssue = input<string | null>(null);

    private readonly alert = viewChild<ElementRef<HTMLElement>>("alert");
    private readonly blocking = viewChild<ElementRef<HTMLElement>>("blocking");
    private readonly fields = viewChildren(MoneyFieldComponent);

    protected readonly texts = EXPENSE_TEXTS;
    protected readonly modeOptions = MODE_OPTIONS;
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
    protected readonly zeroNote = computed(
        () => this.state().mode === "equal" && [...this.shares().values()].some((share) => share === 0),
    );
    protected readonly blockingMessage = computed(() => {
        const server = this.serverIssue();
        if (server !== null) {
            return server;
        }
        const first = this.issues().at(0);
        if (first?.kind === "none_marked") {
            return this.texts.noneMarked;
        }
        return first?.kind === "too_many" ? this.texts.tooMany : null;
    });

    protected isMarked(userId: string): boolean {
        return this.state().marked.has(userId);
    }

    protected shareOf(userId: string): number | null {
        return this.shares().get(userId) ?? null;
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

    protected setMode(mode: string): void {
        const next: SplitMode = mode === "custom" ? "custom" : "equal";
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
        const index = markedMembers(this.members(), this.state().marked).findIndex((member) =>
            this.missingIds().has(member.userId),
        );
        if (index >= 0) {
            this.fields().at(index)?.focus();
            return;
        }
        (this.alert() ?? this.blocking())?.nativeElement.focus();
    }
}
