import { DIALOG_DATA } from "@angular/cdk/dialog";
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    computed,
    effect,
    inject,
    signal,
    untracked,
} from "@angular/core";
import { disabled, form, FormField, submit, validate } from "@angular/forms/signals";
import { describeApiError, toApiError, type ApiError } from "@app/core/api";
import type { ManagedReleaseNote, UpdateReleaseNoteBody } from "@app/core/release-notes/release-note-model";
import { ReleaseNotesApi } from "@app/core/release-notes/release-notes-api.service";
import { AlertComponent } from "@app/shared/alert/alert.component";
import { buttonClasses, ButtonComponent } from "@app/shared/button/button.component";
import { CheckboxComponent } from "@app/shared/checkbox/checkbox.component";
import { isCivilDate, todayCivil } from "@app/shared/format/civil-date";
import { NOW, TIME_ZONE } from "@app/shared/format/clock";
import { DateFieldComponent } from "@app/shared/form-field/date-field.component";
import { bindServerErrors } from "@app/shared/form-field/server-errors";
import { TextareaFieldComponent } from "@app/shared/form-field/textarea-field.component";
import { ModalFrameComponent } from "@app/shared/modal/modal-frame.component";
import type { ModalData } from "@app/shared/modal/modal-session";
import { leaveItem } from "@app/shared/overlay/pane-animation";
import { ReleaseNoteBodyComponent } from "@app/shared/release-note-body/release-note-body.component";
import { ToastService } from "@app/shared/toast/toast.service";
import { firstValueFrom } from "rxjs";
import { AdminAccess } from "../admin-access.service";
import { ADMIN_TEXTS } from "../admin-texts";
import { NewsAdminState } from "./news-admin-state.service";

export const NOTE_MAX_LENGTH = 4000;

// La misma normalización que aplica el servidor antes de medir y guardar.
const normalize = (text: string) => text.replace(/\r\n?/g, "\n").trim();

@Component({
    selector: "zx-news-editor-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        CheckboxComponent,
        DateFieldComponent,
        FormField,
        ModalFrameComponent,
        ReleaseNoteBodyComponent,
        TextareaFieldComponent,
    ],
    host: { class: "block" },
    template: `
        @if (!missing) {
            <zx-modal-frame [session]="session" [title]="id === null ? texts.newTitle : texts.editTitle">
                <form [id]="formId" class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
                    @if (failure(); as message) {
                        <zx-alert class="zx-content-in" variant="error" (animate.leave)="leave($event)">{{
                            message
                        }}</zx-alert>
                    }
                    <zx-date-field [label]="texts.date" [formField]="noteForm.date" />
                    <zx-textarea-field
                        [label]="texts.text"
                        [rows]="8"
                        [maxlength]="maxLength"
                        [hint]="hint()"
                        [formField]="noteForm.text"
                    />
                    <div class="flex flex-col gap-gutter-xs">
                        <zx-checkbox
                            [label]="texts.announce"
                            [hint]="locked() ? texts.announceLocked : undefined"
                            [formField]="noteForm.announce"
                        />
                        @if (announceError(); as message) {
                            <p
                                class="zx-error-msg m-0 font-label text-label-md text-error"
                                role="alert"
                                data-testid="announce-error"
                            >
                                {{ message }}
                            </p>
                        }
                    </div>
                    <section
                        class="flex flex-col gap-gutter-xs rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md"
                        [attr.aria-label]="texts.preview"
                        data-testid="preview"
                    >
                        <span class="font-label text-label-md text-on-surface-variant" aria-hidden="true">{{
                            texts.preview
                        }}</span>
                        @if (preview(); as note) {
                            <zx-release-note-body [date]="note.date" [text]="note.text" />
                        } @else {
                            <p class="m-0 font-body text-body-md text-on-surface-variant">{{ texts.previewEmpty }}</p>
                        }
                    </section>
                </form>
                <div zxModalFooter class="flex flex-wrap items-center justify-end gap-gutter-sm">
                    <button type="button" [class]="secondary" (click)="session.requestClose()">
                        {{ admin.cancel }}
                    </button>
                    <button
                        zxButton
                        type="submit"
                        data-testid="submit"
                        [attr.form]="formId"
                        [loading]="noteForm().submitting()"
                        [loadingLabel]="texts.saving"
                    >
                        {{ id === null ? texts.saveDraft : texts.save }}
                    </button>
                </div>
            </zx-modal-frame>
        }
    `,
})
export class NewsEditorDialogComponent {
    private readonly api = inject(ReleaseNotesApi);
    private readonly state = inject(NewsAdminState);
    private readonly access = inject(AdminAccess);
    private readonly toasts = inject(ToastService);
    protected readonly session = inject<ModalData>(DIALOG_DATA).session;

    protected readonly admin = ADMIN_TEXTS;
    protected readonly texts = ADMIN_TEXTS.newsEditor;
    protected readonly leave = leaveItem;
    protected readonly secondary = buttonClasses("secondary");
    protected readonly formId = "zx-news-form";
    protected readonly maxLength = NOTE_MAX_LENGTH;
    protected readonly id = this.session.params.get("id");
    private readonly original: ManagedReleaseNote | null = this.id === null ? null : this.state.selected(this.id);
    protected readonly missing = this.id !== null && this.original === null;
    protected readonly failure = signal<string | null>(null);
    protected readonly announceError = signal<string | null>(null);
    private readonly lockedByServer = signal(false);

    private readonly initial = {
        date: this.original?.date ?? todayCivil(inject(NOW)(), inject(TIME_ZONE)),
        text: this.original?.text ?? "",
        announce: this.original?.announce ?? true,
    };
    private readonly model = signal({ ...this.initial });
    private readonly stored = computed(() => (this.id === null ? null : this.state.current(this.id)));
    protected readonly locked = computed(
        () => this.lockedByServer() || (this.stored()?.firstPublishedAt ?? null) !== null,
    );
    protected readonly noteForm = form(this.model, (path) => {
        validate(path.date, ({ value }) =>
            isCivilDate(value()) ? undefined : { kind: "date", message: ADMIN_TEXTS.newsEditor.dateRequired },
        );
        validate(path.text, ({ value }) => {
            const length = normalize(value()).length;
            if (length === 0) {
                return { kind: "required", message: ADMIN_TEXTS.newsEditor.textRequired };
            }
            return length > NOTE_MAX_LENGTH
                ? { kind: "maxLength", message: ADMIN_TEXTS.newsEditor.textTooLong(NOTE_MAX_LENGTH) }
                : undefined;
        });
        disabled(path.announce, { when: () => this.locked() });
    });
    protected readonly hint = computed(
        () => `${this.texts.counter(this.model().text.length, NOTE_MAX_LENGTH)} · ${this.texts.textHint}`,
    );
    protected readonly preview = computed(() => {
        const { date, text } = this.model();
        return isCivilDate(date) && text.trim() !== "" ? { date, text: normalize(text) } : null;
    });
    private finished = false;
    private destroyed = false;

    constructor() {
        inject(DestroyRef).onDestroy(() => {
            this.destroyed = true;
        });
        if (this.missing) {
            // Se llegó por la dirección sin fila: el anfitrión aún no guarda el diálogo en este mismo turno.
            queueMicrotask(() => void this.session.complete());
        }
        // Bloqueada la casilla, muestra lo que tiene el servidor y no lo que se intentó guardar.
        effect(() => {
            const announce = this.lockedByServer() ? this.stored()?.announce : undefined;
            if (announce !== undefined) {
                untracked(() => {
                    this.model.update((value) => ({ ...value, announce }));
                });
            }
        });
    }

    hasUnsavedChanges(): boolean {
        const { date, text, announce } = this.model();
        return (
            !this.finished &&
            !this.missing &&
            (date !== this.initial.date ||
                text !== this.initial.text ||
                (!this.locked() && announce !== this.initial.announce))
        );
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (this.noteForm().submitting()) {
            return;
        }
        this.failure.set(null);
        this.announceError.set(null);
        const sent = await submit(this.noteForm, {
            action: async () => this.save(),
            onInvalid: () => {
                this.focusInvalid();
            },
        });
        if (!sent) {
            this.focusInvalid();
        }
    }

    private focusInvalid(): void {
        this.noteForm().errorSummary().at(0)?.fieldTree().focusBoundControl();
    }

    private changes(): UpdateReleaseNoteBody {
        const { date, text, announce } = this.model();
        const original = this.original;
        if (original === null) {
            return {};
        }
        return {
            ...(date === original.date ? {} : { date }),
            ...(normalize(text) === original.text ? {} : { text: normalize(text) }),
            ...(this.locked() || announce === original.announce ? {} : { announce }),
        };
    }

    private async save() {
        const { date, text, announce } = this.model();
        const body = this.changes();
        if (this.id !== null && Object.keys(body).length === 0) {
            await this.finish();
            return undefined;
        }
        try {
            await firstValueFrom(
                this.id === null
                    ? this.api.create({ date, text: normalize(text), announce })
                    : this.api.update(this.id, body),
            );
        } catch (error) {
            return this.handle(toApiError(error));
        }
        this.toasts.show({
            variant: "success",
            message: this.id === null ? ADMIN_TEXTS.news.created : ADMIN_TEXTS.news.saved,
        });
        this.state.reload();
        await this.finish();
        return undefined;
    }

    private async finish(): Promise<void> {
        this.finished = true;
        // Si ya se descartó el formulario, cerrar otra vez movería la vista en la que está la persona.
        if (!this.destroyed) {
            await this.session.complete();
        }
    }

    private async handle(error: ApiError) {
        switch (error.status) {
            case 400: {
                const bound = bindServerErrors(error, this.noteForm);
                if (bound.errors.length === 0 || bound.unbound.length > 0) {
                    this.failure.set(describeApiError(error));
                }
                return bound.errors;
            }
            case 403:
                await this.finish();
                await this.access.handleForbidden();
                return undefined;
            case 404:
                this.toasts.show({ variant: "warning", message: ADMIN_TEXTS.news.gone });
                this.state.reload();
                await this.finish();
                return undefined;
            case 409:
                return this.conflict(error);
            default: {
                const lost = error.status >= 500 || error.code === "network_error";
                this.failure.set(lost ? ADMIN_TEXTS.news.unknownResult : describeApiError(error));
                if (lost) {
                    this.state.reload();
                }
                return undefined;
            }
        }
    }

    private conflict(error: ApiError) {
        const reason = error.details.find((detail) => detail.reason !== undefined)?.reason;
        if (reason === "date_taken") {
            return [{ kind: "server", fieldTree: this.noteForm.date, message: this.texts.dateTaken }];
        }
        if (reason === "announce_locked") {
            this.lockedByServer.set(true);
            this.announceError.set(this.texts.announceLocked);
        } else {
            this.failure.set(ADMIN_TEXTS.news.changedElsewhere);
        }
        this.state.reload();
        return undefined;
    }
}
