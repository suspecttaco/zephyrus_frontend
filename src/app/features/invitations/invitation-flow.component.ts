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
    viewChild,
    type ElementRef,
    type OnInit,
} from "@angular/core";
import { form, FormField, submit, validate, type FieldTree } from "@angular/forms/signals";
import { RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import { codeFromInput, INVITATION_CODE_MAX } from "@app/core/invitations/invitation-link";
import { InvitationsApi, type InvitationPreview } from "@app/core/invitations/invitations-api.service";
import { PendingCode } from "@app/core/invitations/pending-code";
import { limitUsage } from "@app/core/limits/limit-usage";
import { AlertComponent } from "@app/shared/alert/alert.component";
import { ButtonComponent, buttonClasses } from "@app/shared/button/button.component";
import { waitLabel } from "@app/shared/countdown/countdown";
import { DatePipe } from "@app/shared/format/date.pipe";
import { bindServerErrors } from "@app/shared/form-field/server-errors";
import { TextFieldComponent } from "@app/shared/form-field/text-field.component";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";
import { SkeletonComponent } from "@app/shared/states/skeleton.component";
import { ToastService } from "@app/shared/toast/toast.service";
import { firstValueFrom } from "rxjs";
import { INVITATION_MESSAGES, INVITATION_TEXTS } from "./invitation-texts";

export type InvitationState =
    "anonymous" | "entry" | "loading" | "preview" | "member" | "unavailable" | "throttled" | "failed";

interface Problem {
    text: string;
    retryable: boolean;
}

const RETURN_TO = "/invitacion";

function isTransient(error: unknown): boolean {
    return !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
}

@Component({
    selector: "zx-invitation-flow",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        DatePipe,
        FormField,
        LimitNoticeComponent,
        RouterLink,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "block min-w-0" },
    template: `
        @for (current of [state()]; track "state-" + current) {
            <div class="zx-content-in flex min-w-0 flex-col gap-gutter-md" [attr.data-state]="current">
                @if (heading(); as title) {
                    @if (level() === 1) {
                        <h1 #titleRef tabindex="-1" [class]="titleClasses">{{ title }}</h1>
                    } @else {
                        <h3 #titleRef tabindex="-1" [class]="titleClasses">{{ title }}</h3>
                    }
                }
                @switch (current) {
                    @case ("anonymous") {
                        <p class="text-body-md text-on-surface-variant text-pretty">{{ texts.anonymousBody }}</p>
                        <div class="flex flex-col gap-gutter-sm">
                            <a
                                [class]="primaryClasses"
                                routerLink="/acceso"
                                [queryParams]="signInParams"
                                [replaceUrl]="true"
                                >{{ texts.signIn }}</a
                            >
                            <a
                                [class]="secondaryClasses"
                                routerLink="/acceso"
                                [queryParams]="registerParams"
                                [replaceUrl]="true"
                                >{{ texts.register }}</a
                            >
                        </div>
                    }
                    @case ("loading") {
                        <zx-skeleton kind="card" [rows]="3" [label]="texts.loading" />
                    }
                    @case ("preview") {
                        @if (preview(); as data) {
                            <div class="flex min-w-0 flex-col gap-gutter-xs text-body-md text-on-surface-variant">
                                <p class="text-on-surface [overflow-wrap:anywhere]">
                                    {{ texts.invitedBy(data.invitedBy.name, data.role) }}
                                </p>
                                <p>{{ texts.roleSummary[data.role] }}</p>
                                <p class="tabular-nums">{{ texts.expires(data.expiresAt | zxDate: "medium") }}</p>
                                <p>{{ texts.visibility }}</p>
                            </div>
                            <zx-limit-notice [usage]="limit" />
                            @if (problem(); as issue) {
                                <zx-alert variant="error" class="zx-content-in">
                                    {{ issue.text }}
                                    @if (issue.retryable) {
                                        <button
                                            type="button"
                                            class="ml-gutter-sm min-h-11 underline"
                                            (click)="accept()"
                                        >
                                            {{ texts.retry }}
                                        </button>
                                    }
                                </zx-alert>
                            }
                            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                                <button zxButton type="button" variant="secondary" (click)="dismiss()">
                                    {{ texts.dismiss }}
                                </button>
                                <button
                                    zxButton
                                    type="button"
                                    [blocked]="limit.full()"
                                    [loading]="accepting()"
                                    [loadingLabel]="texts.accepting"
                                    [attr.aria-describedby]="limit.blockedBy()"
                                    (click)="accept()"
                                >
                                    {{ texts.accept }}
                                </button>
                            </div>
                        }
                    }
                    @case ("member") {
                        <button zxButton type="button" (click)="toGroups.emit()">{{ texts.goToGroups }}</button>
                    }
                    @case ("unavailable") {
                        <p class="text-body-md text-on-surface-variant text-pretty" role="alert">
                            {{ texts.unavailable }}
                        </p>
                    }
                    @case ("throttled") {
                        <p class="text-body-md text-on-surface-variant text-pretty tabular-nums" role="alert">
                            {{ waitText() }}
                        </p>
                        <button zxButton type="button" (click)="consult()">{{ texts.retry }}</button>
                    }
                    @case ("failed") {
                        <p class="text-body-md text-on-surface-variant text-pretty" role="alert">
                            {{ problem()?.text }}
                        </p>
                        <button zxButton type="button" (click)="consult()">{{ texts.retry }}</button>
                    }
                }
                @if (current === "entry" || current === "unavailable") {
                    <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                        <zx-text-field
                            data-autofocus
                            autocomplete="off"
                            [label]="texts.codeLabel"
                            [hint]="texts.codeHint"
                            [mono]="true"
                            [formField]="codeForm.code"
                        />
                        <button zxButton type="submit">{{ texts.continue }}</button>
                    </form>
                }
            </div>
        }
    `,
})
export class InvitationFlowComponent implements OnInit {
    private readonly api = inject(InvitationsApi);
    private readonly pending = inject(PendingCode);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private readonly title = viewChild<ElementRef<HTMLElement>>("titleRef");
    private code = "";
    private attempt = 0;

    readonly autoConsult = input(true);
    readonly level = input<1 | 3>(1);
    readonly joined = output<string>();
    readonly dismissed = output();
    readonly toGroups = output();

    protected readonly texts = INVITATION_TEXTS;
    protected readonly titleClasses =
        "font-headline text-headline-md text-on-surface text-balance [overflow-wrap:anywhere] focus:outline-none";
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly signInParams = { retorno: RETURN_TO };
    protected readonly registerParams = { modo: "registro", retorno: RETURN_TO };

    protected readonly state = signal<InvitationState>("loading");
    protected readonly preview = signal<InvitationPreview | null>(null);
    protected readonly problem = signal<Problem | null>(null);
    protected readonly waitSeconds = signal<number | null>(null);
    protected readonly accepting = signal(false);
    protected readonly heading = computed(() => {
        switch (this.state()) {
            case "anonymous":
                return INVITATION_TEXTS.anonymousTitle;
            case "preview": {
                const data = this.preview();
                return data === null ? null : INVITATION_TEXTS.previewTitle(data.household.name);
            }
            case "member":
                return INVITATION_TEXTS.memberTitle;
            case "unavailable":
                return INVITATION_TEXTS.unavailableTitle;
            case "throttled":
                return INVITATION_TEXTS.throttledTitle;
            case "failed":
                return INVITATION_TEXTS.failedTitle;
            case "entry":
                // En el modal la cabecera ya dice lo mismo.
                return this.level() === 1 ? INVITATION_TEXTS.joinTitle : null;
            default:
                return null;
        }
    });
    protected readonly waitText = computed(() => {
        const seconds = this.waitSeconds();
        return INVITATION_TEXTS.throttled(seconds === null ? null : waitLabel(seconds));
    });

    private readonly rejected = signal<{ value: string; message: string } | null>(null);
    private readonly model = signal({ code: "" });
    protected readonly codeForm = form(this.model, (path) => {
        validate(path.code, ({ value }) => {
            const refused = this.rejected();
            if (refused?.value === value()) {
                return { kind: "server", message: refused.message };
            }
            const code = codeFromInput(value());
            if (code === "") {
                return { kind: "required", message: INVITATION_TEXTS.codeRequired };
            }
            return code.length > INVITATION_CODE_MAX
                ? { kind: "max_length", message: INVITATION_TEXTS.codeTooLong }
                : undefined;
        });
    });

    protected readonly limit = limitUsage({
        resources: ["households"],
        enabled: () => this.state() === "preview",
        writes: true,
    });

    constructor() {
        let first = true;
        let focused: InvitationState | null = null;
        effect(() => {
            const state = this.state();
            const title = this.title();
            // Lo que ya está al abrir no se lleva el foco; los cambios posteriores sí.
            if (first) {
                first = false;
                focused = state;
            } else if (title && state !== focused) {
                focused = state;
                title.nativeElement.focus();
            }
        });
    }

    ngOnInit(): void {
        const stored = this.pending.read();
        if (stored !== null && this.autoConsult()) {
            this.code = stored;
            void this.resolve();
            return;
        }
        this.model.set({ code: stored ?? "" });
        this.state.set("entry");
        this.focusInitial();
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        await submit(this.codeForm, {
            action: async () => {
                this.code = codeFromInput(this.model().code);
                this.pending.save(this.code);
                await this.resolve();
            },
            onInvalid: () => {
                this.codeForm.code().focusBoundControl();
            },
        });
    }

    protected async consult(): Promise<void> {
        const current = ++this.attempt;
        this.problem.set(null);
        this.state.set("loading");
        try {
            const preview = await firstValueFrom(this.api.preview(this.code));
            if (current !== this.attempt) {
                return;
            }
            if (preview.alreadyMember) {
                this.settle("member");
                return;
            }
            this.preview.set(preview);
            this.state.set("preview");
        } catch (error) {
            if (current === this.attempt) {
                this.fail(error, "failed");
            }
        }
    }

    protected async accept(): Promise<void> {
        if (this.accepting() || this.limit.full()) {
            return;
        }
        this.accepting.set(true);
        this.problem.set(null);
        try {
            const group = await firstValueFrom(this.api.accept(this.code));
            this.pending.clear();
            // Se pide aquí: al crearse carga la lista de grupos, que la vista previa no necesita.
            const active = this.injector.get(ActiveGroup);
            active.upsert(group);
            active.select(group.id);
            active.refresh();
            this.directory.invalidateRoster(group.id);
            this.toasts.show({ variant: "success", message: INVITATION_TEXTS.joined(group.name) });
            this.joined.emit(group.id);
        } catch (error) {
            this.accepting.set(false);
            this.fail(error, "preview");
        }
    }

    protected dismiss(): void {
        this.pending.clear();
        this.dismissed.emit();
    }

    private async resolve(): Promise<void> {
        this.state.set("loading");
        await this.auth.ready;
        if (!this.auth.isAuthenticated()) {
            this.state.set("anonymous");
            return;
        }
        await this.consult();
    }

    private settle(state: "member" | "unavailable"): void {
        this.pending.clear();
        this.model.set({ code: "" });
        this.codeForm().reset();
        this.state.set(state);
    }

    private fail(error: unknown, fallback: "failed" | "preview"): void {
        if (error instanceof ApiError) {
            if (error.status === 404) {
                this.settle("unavailable");
                return;
            }
            if (error.code === "conflict") {
                this.settle("member");
                return;
            }
            if (error.code === "too_many_requests") {
                this.waitSeconds.set(error.retryAfterSeconds);
                this.state.set("throttled");
                return;
            }
            if (error.status === 400 && error.details.length > 0) {
                this.rejectCode(error);
                return;
            }
        }
        this.problem.set({ text: describeApiError(error), retryable: isTransient(error) });
        this.state.set(fallback);
    }

    private rejectCode(error: ApiError): void {
        const field = { code: this.codeForm.code } as unknown as FieldTree<unknown>;
        const bound = bindServerErrors(error, field, INVITATION_MESSAGES);
        this.rejected.set({ value: this.code, message: bound.errors.at(0)?.message ?? describeApiError(error) });
        this.model.set({ code: this.code });
        this.codeForm.code().markAsTouched();
        this.state.set("entry");
    }

    private focusInitial(): void {
        if (this.level() === 1) {
            return;
        }
        // El marco del modal ya repartió el foco antes de que existiera el campo.
        afterNextRender(
            () => {
                this.codeForm.code().focusBoundControl();
            },
            { injector: this.injector },
        );
    }
}
