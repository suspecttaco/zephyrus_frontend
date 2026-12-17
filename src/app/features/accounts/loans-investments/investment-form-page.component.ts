import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    Injector,
    signal,
    untracked,
    type AnimationCallbackEvent,
} from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import {
    describeApiError,
    type ApiError,
    groupFieldErrors,
    splitFieldPath,
    translateValidationMessage,
} from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, canManage, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    CardDirective,
    ErrorStateComponent,
    leavePane,
    PageHeaderComponent,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
    type HasUnsavedChanges,
} from "@app/shared";
import { roleStateOf } from "./group-context";
import type { LiOutcome } from "./li-outcome";
import { InvestmentMutations } from "./investments-mutations.service";
import { buildInvestmentBody, validateInvestmentForm, type Investment } from "./loans-investments-model";
import { LI_MESSAGES, LI_TEXTS } from "./loans-investments-texts";

type FieldKey = "name" | "rate";

const SERVER_FIELDS: Record<string, FieldKey> = { name: "name", expectedReturn: "rate" };

@Component({
    selector: "zx-investment-form-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CardDirective,
        ErrorStateComponent,
        PageHeaderComponent,
        RouterLink,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "flex w-full max-w-3xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title" [subtitle]="subtitle()" />

        @if (active.status() === "error") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (roleState() === "failed" && !isGlobalAdmin()) {
            <zx-error-state [title]="frame.rosterError" [message]="unknown.review" (retry)="retryRoster()" />
        } @else if (!allowed()) {
            <zx-skeleton kind="card" [rows]="3" />
        } @else {
            <form zxCard class="zx-content-in flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                <div class="grid grid-cols-1 gap-gutter-md">
                    <zx-text-field
                        [label]="texts.nameLabel"
                        autocomplete="off"
                        [value]="name()"
                        [invalid]="issue('name') !== null"
                        [touched]="attempted() || issue('name') !== null"
                        [errors]="errorsOf('name')"
                        (valueChange)="name.set($event)"
                    />
                    <div class="relative">
                        <zx-text-field
                            [label]="texts.rateLabel"
                            [hint]="texts.rateHint"
                            autocomplete="off"
                            inputmode="decimal"
                            placeholder="10.5"
                            [value]="rate()"
                            [invalid]="issue('rate') !== null"
                            [touched]="attempted() || issue('rate') !== null"
                            [errors]="errorsOf('rate')"
                            (valueChange)="rate.set($event)"
                        />
                        <span
                            class="pointer-events-none absolute right-gutter-md top-[50px] -translate-y-1/2 font-label text-label-lg text-on-surface-variant"
                            aria-hidden="true"
                            >{{ texts.rateSuffix }}</span
                        >
                    </div>
                </div>

                <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                    <a [class]="secondaryClasses" routerLink="/inversiones">{{ shared.backToInvestments }}</a>
                    <button
                        zxButton
                        type="submit"
                        data-testid="submit"
                        [loading]="sending()"
                        [loadingLabel]="shared.working"
                    >
                        {{ texts.submit }}
                    </button>
                </div>

                <div class="grid empty:hidden" data-testid="form-error-panel" aria-live="polite">
                    @if (formError(); as message) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0">
                                <zx-alert variant="error">{{ message }}</zx-alert>
                            </div>
                        </div>
                    }
                </div>
                <div class="grid empty:hidden" data-testid="unknown-panel" aria-live="polite">
                    @if (unknownResult()) {
                        <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                            <div class="min-h-0 flex flex-col gap-gutter-sm">
                                <zx-alert variant="warning" icon="help">{{ unknownText }}</zx-alert>
                                <button
                                    type="button"
                                    class="w-fit"
                                    [class]="secondaryClasses"
                                    data-testid="review"
                                    (click)="review()"
                                >
                                    {{ unknown.review }}
                                </button>
                            </div>
                        </div>
                    }
                </div>
            </form>
        }
    `,
})
export class InvestmentFormPageComponent implements HasUnsavedChanges {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly mutations = inject(InvestmentMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private leaving = false;
    private loadedGroup: string | null = null;

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = LI_TEXTS.investmentForm;
    protected readonly frame = LI_TEXTS.frame;
    protected readonly shared = LI_TEXTS;
    protected readonly unknown = LI_TEXTS.unknown;
    protected readonly unknownText = LI_TEXTS.unknown.message(LI_TEXTS.unknown.investmentList);
    protected readonly secondaryClasses = buttonClasses("secondary");

    protected readonly name = signal("");
    protected readonly rate = signal("");
    protected readonly attempted = signal(false);
    protected readonly sending = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    private readonly serverErrors = signal<Partial<Record<FieldKey, string[]>>>({});

    protected readonly isGlobalAdmin = computed(() => this.auth.role() === "HOUSEHOLD_ADMIN");
    protected readonly roleState = computed(() => roleStateOf(this.directory, this.active.activeId()));
    private readonly roster = computed(() => {
        const id = this.active.activeId();
        return id === null ? undefined : this.directory.rosterOf(id);
    });
    // Sin roster, solo el administrador global puede seguir: el servidor decide, esto es ergonomía.
    protected readonly allowed = computed(
        () => this.active.activeId() !== null && (this.isGlobalAdmin() || this.roster()?.status === "ready"),
    );
    private readonly errors = computed(() => (this.attempted() ? validateInvestmentForm(this.draft()) : {}));
    protected readonly subtitle = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? undefined : LI_TEXTS.household(name);
    });

    private draft() {
        return { name: this.name(), rate: this.rate() };
    }

    constructor() {
        effect(() => {
            const status = this.active.status();
            const id = this.active.activeId();
            untracked(() => {
                if (status === "idle" || status === "loading" || status === "error") {
                    return;
                }
                if (id === null) {
                    this.leave();
                    return;
                }
                if (id !== this.loadedGroup) {
                    this.loadedGroup = id;
                    this.directory.requestRosters([id]);
                }
            });
        });
        effect(() => {
            const roster = this.roster();
            if (this.active.activeId() === null || this.leaving) {
                return;
            }
            const admin = this.isGlobalAdmin();
            untracked(() => {
                if (roster?.status === "ready" && !canManage(this.auth.role(), roster.role) && !admin) {
                    this.toasts.show({ variant: "warning", message: this.texts.readOnly });
                    this.leave();
                }
            });
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.leaving && (this.name() !== "" || this.rate() !== "");
    }

    protected issue(field: FieldKey): string | null {
        return this.errors()[field] ?? this.serverErrors()[field]?.[0] ?? null;
    }

    protected errorsOf(field: FieldKey) {
        const own = this.errors()[field];
        return [...(own === undefined ? [] : [own]), ...(this.serverErrors()[field] ?? [])].map((message) => ({
            kind: field,
            message,
        }));
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected retryRoster(): void {
        const id = this.active.activeId();
        if (id !== null) {
            this.directory.invalidateRoster(id);
            this.directory.requestRosters([id]);
        }
    }

    protected review(): void {
        this.unknownResult.set(false);
        this.leaving = true;
        void this.router.navigate(["/inversiones"]);
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.sending()) {
            return;
        }
        this.formError.set(null);
        this.unknownResult.set(false);
        this.serverErrors.set({});
        this.attempted.set(true);
        const groupId = this.active.activeId();
        const body = groupId === null ? null : buildInvestmentBody(this.draft(), groupId);
        if (body === null) {
            afterNextRender(
                () => {
                    document.querySelector<HTMLElement>("zx-investment-form-page [aria-invalid='true']")?.focus();
                },
                { injector: this.injector },
            );
            return;
        }
        this.sending.set(true);
        try {
            this.handle(await this.mutations.create(body));
        } finally {
            if (!this.leaving) {
                this.sending.set(false);
            }
        }
    }

    private leave(): void {
        this.leaving = true;
        void this.router.navigate(["/inversiones"], { replaceUrl: true });
    }

    private handle(outcome: LiOutcome<Investment>): void {
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({ variant: "success", message: this.texts.created });
                this.leaving = true;
                void this.router.navigate(["/inversiones", outcome.value.id], { replaceUrl: true });
                return;
            case "validation":
                this.bindInvalid(outcome.error);
                return;
            case "forbidden":
                this.formError.set(this.texts.forbidden);
                return;
            case "throttled":
                this.formError.set(describeApiError(outcome.error));
                return;
            case "conflict":
            case "unprocessable":
            case "funds":
                this.formError.set(this.texts.generic);
                return;
            default:
                this.unknownResult.set(true);
        }
    }

    private bindInvalid(error: ApiError): void {
        const found: Partial<Record<FieldKey, string[]>> = {};
        let unbound = false;
        for (const [field, messages] of groupFieldErrors(error)) {
            const key = splitFieldPath(field)?.join(".") ?? field;
            const target = Object.hasOwn(SERVER_FIELDS, key) ? SERVER_FIELDS[key] : undefined;
            if (target === undefined) {
                unbound = true;
                continue;
            }
            found[target] = [...new Set(messages.map((text) => translateValidationMessage(key, text, LI_MESSAGES)))];
        }
        this.serverErrors.set(found);
        if (unbound) {
            this.formError.set(describeApiError(error));
        }
    }
}
