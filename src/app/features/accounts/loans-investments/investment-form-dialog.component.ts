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
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { Router, RouterLink } from "@angular/router";
import {
    type ApiError,
    describeApiError,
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
    ErrorStateComponent,
    leavePane,
    ModalFrameComponent,
    SHARED_TEXTS,
    SkeletonComponent,
    TextFieldComponent,
    ToastService,
    type ModalData,
} from "@app/shared";
import { roleStateOf } from "./group-context";
import { InvestmentMutations } from "./investments-mutations.service";
import type { LiOutcome } from "./li-outcome";
import { buildInvestmentBody, validateInvestmentForm, type Investment } from "./loans-investments-model";
import { LI_MESSAGES, LI_TEXTS } from "./loans-investments-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

type FieldKey = "name" | "rate";

const SERVER_FIELDS: Record<string, FieldKey> = { name: "name", expectedReturn: "rate" };
const PILL = "rounded-full! px-gutter-lg!";

type DialogState = "active-error" | "no-house" | "blocked" | "roster-error" | "loading" | "form";

@Component({
    selector: "zx-investment-form-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        ErrorStateComponent,
        ModalFrameComponent,
        RouterLink,
        SkeletonComponent,
        TextFieldComponent,
        LimitNoticeComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [compactLabels]="true" [session]="session" [title]="texts.title" [subtitle]="subtitle()">
            @switch (state()) {
                @case ("active-error") {
                    <zx-error-state (retry)="active.refresh()" />
                }
                @case ("no-house") {
                    <div class="flex flex-col gap-gutter-md">
                        <zx-alert variant="warning" icon="family_restroom" data-testid="no-house">
                            {{ frame.noHouseMessage }}
                        </zx-alert>
                        <a [class]="secondaryClasses" routerLink="/grupo">{{ frame.goToGroup }}</a>
                    </div>
                }
                @case ("blocked") {
                    <div class="flex flex-col gap-gutter-md">
                        <zx-alert variant="warning" icon="lock" data-testid="read-only">{{ texts.readOnly }}</zx-alert>
                        <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                            {{ closeLabel }}
                        </button>
                    </div>
                }
                @case ("roster-error") {
                    <zx-error-state [title]="frame.rosterError" [message]="unknown.review" (retry)="retryRoster()" />
                }
                @case ("loading") {
                    <zx-skeleton kind="card" [rows]="3" />
                }
                @default {
                    <form
                        [id]="formId"
                        class="zx-content-in flex flex-col gap-gutter-md"
                        novalidate
                        (submit)="onSubmit($event)"
                    >
                        <zx-text-field
                            [label]="texts.nameLabel"
                            [placeholder]="texts.namePlaceholder"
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
                                [placeholder]="texts.ratePlaceholder"
                                [mono]="true"
                                autocomplete="off"
                                inputmode="decimal"
                                [value]="rate()"
                                [invalid]="issue('rate') !== null"
                                [touched]="attempted() || issue('rate') !== null"
                                [errors]="errorsOf('rate')"
                                (valueChange)="rate.set($event)"
                            />
                            <span
                                class="pointer-events-none absolute right-gutter-md top-[50px] -translate-y-1/2 font-mono text-body-md text-on-surface-variant"
                                aria-hidden="true"
                                >{{ texts.rateSuffix }}</span
                            >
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
                        <zx-limit-notice [usage]="limit" />
                    </form>
                }
            }
            @if (state() === "form") {
                <div zxModalFooter class="flex flex-wrap items-center justify-end gap-gutter-sm">
                    <button type="button" [class]="backClasses" (click)="session.requestClose()">
                        {{ shared.backToInvestments }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        class="rounded-full! px-gutter-lg!"
                        data-testid="submit"
                        [attr.form]="formId"
                        [loading]="sending()"
                        [loadingLabel]="shared.working"
                        [blocked]="limit.full()"
                        [attr.aria-describedby]="limit.blockedBy()"
                    >
                        {{ texts.submit }}
                    </button>
                </div>
            }
        </zx-modal-frame>
    `,
})
export class InvestmentFormDialogComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly mutations = inject(InvestmentMutations);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private finished = false;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = LI_TEXTS.investmentForm;
    protected readonly frame = LI_TEXTS.frame;
    protected readonly shared = LI_TEXTS;
    protected readonly unknown = LI_TEXTS.unknown;
    protected readonly unknownText = LI_TEXTS.unknown.message(LI_TEXTS.unknown.investmentList);
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly backClasses = `${buttonClasses("secondary")} ${PILL}`;
    protected readonly closeLabel = SHARED_TEXTS.closeDialog;
    protected readonly formId = "zx-investment-form";

    protected readonly name = signal("");
    protected readonly rate = signal("");
    protected readonly attempted = signal(false);
    protected readonly sending = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly unknownResult = signal(false);
    private readonly serverErrors = signal<Partial<Record<FieldKey, string[]>>>({});

    protected readonly state = computed<DialogState>(() => {
        const status = this.active.status();
        const id = this.active.activeId();
        const role = this.auth.role();
        if (status === "error") {
            return "active-error";
        }
        if (role === "READER") {
            return "blocked";
        }
        if (id === null) {
            return status === "ready" ? "no-house" : "loading";
        }
        const roster = this.directory.rosterOf(id);
        const roleState = roleStateOf(this.directory, id);
        if (roleState !== "ready") {
            return roleState === "failed" ? "roster-error" : "loading";
        }
        return roster?.status === "ready" && canManage(role, roster.role) ? "form" : "blocked";
    });
    protected readonly subtitle = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? undefined : LI_TEXTS.household(name);
    });
    private readonly errors = computed(() => (this.attempted() ? validateInvestmentForm(this.draft()) : {}));

    protected readonly limit = limitUsage({
        resources: ["investments"],
        groupId: () => this.active.activeId(),
        writes: true,
    });

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            untracked(() => {
                if (id !== null) {
                    this.directory.requestRosters([id]);
                }
            });
        });
        let focused = false;
        effect(() => {
            if (this.state() === "form" && !focused) {
                focused = true;
                afterNextRender(
                    () => {
                        document.querySelector<HTMLElement>("zx-investment-form-dialog input")?.focus();
                    },
                    { injector: this.injector },
                );
            }
        });
    }

    hasUnsavedChanges(): boolean {
        return !this.finished && (this.name() !== "" || this.rate() !== "");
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

    protected async review(): Promise<void> {
        this.finished = true;
        await this.session.complete({ type: "investment-saved", id: "" });
        await this.router.navigate(["/inversiones"], { queryParamsHandling: "preserve" });
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.limit.full()) {
            return;
        }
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
                    document.querySelector<HTMLElement>("zx-investment-form-dialog [aria-invalid='true']")?.focus();
                },
                { injector: this.injector },
            );
            return;
        }
        this.sending.set(true);
        try {
            await this.handle(await this.mutations.create(body));
        } finally {
            if (!this.finished) {
                this.sending.set(false);
            }
        }
    }

    private draft() {
        return { name: this.name(), rate: this.rate() };
    }

    private async handle(outcome: LiOutcome<Investment>): Promise<void> {
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({
                    variant: "success",
                    message: this.texts.created,
                    action: { label: this.texts.viewCreated, link: ["/inversiones", outcome.value.id] },
                });
                this.finished = true;
                await this.session.complete({ type: "investment-saved", id: outcome.value.id });
                return;
            case "validation":
                this.bindInvalid(outcome.error);
                return;
            case "forbidden":
                this.formError.set(this.texts.forbidden);
                return;
            case "limited":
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
