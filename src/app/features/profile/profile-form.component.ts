import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { form, FormField, required, requiredError, submit, validate, type FieldTree } from "@angular/forms/signals";
import { ApiClient, ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { AlertComponent, ButtonComponent, bindServerErrors, TextFieldComponent, ToastService } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { PROFILE_FIELDS } from "./field-classes";
import { PROFILE_MESSAGES, PROFILE_TEXTS } from "./profile-texts";

function focusFirstInvalid(root: FieldTree<unknown>): void {
    root().errorSummary().at(0)?.fieldTree().focusBoundControl();
}

@Component({
    selector: "zx-profile-form",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent, FormField, TextFieldComponent],
    host: { class: "block" },
    template: `
        <form [class]="formClasses" novalidate (submit)="onSubmit($event)">
            @if (formError(); as message) {
                <zx-alert variant="error">{{ message }}</zx-alert>
            }
            <zx-text-field [label]="texts.fullName" autocomplete="name" [formField]="profileForm.name" />
            <zx-text-field [label]="texts.email" type="email" autocomplete="email" [formField]="profileForm.email" />
            <div>
                <button
                    zxButton
                    [bare]="true"
                    class="min-h-11 w-full rounded-lg bg-primary px-gutter-lg font-label text-label-lg text-on-primary hover:opacity-95 sm:w-auto sm:rounded-full"
                    [class.sm:bg-primary-container]="!dirty()"
                    [class.sm:text-on-primary-container]="!dirty()"
                    [class.sm:hover:opacity-90]="!dirty()"
                    type="submit"
                    [blocked]="!dirty()"
                    [loading]="profileForm().submitting()"
                    [loadingLabel]="texts.saving"
                >
                    {{ texts.save }}
                </button>
            </div>
        </form>
    `,
})
export class ProfileFormComponent {
    private readonly auth = inject(AuthService);
    private readonly api = inject(ApiClient);
    private readonly toasts = inject(ToastService);

    protected readonly texts = PROFILE_TEXTS;
    protected readonly formClasses = `flex flex-col gap-3.5 sm:gap-gutter-md ${PROFILE_FIELDS}`;
    protected readonly formError = signal<string | null>(null);
    private readonly model = signal({ name: this.auth.user()?.name ?? "", email: this.auth.user()?.email ?? "" });
    protected readonly profileForm = form(this.model, (path) => {
        validate(path.name, ({ value }) =>
            value().trim() === "" ? requiredError({ message: PROFILE_TEXTS.nameRequired }) : undefined,
        );
        required(path.email, { message: PROFILE_TEXTS.emailRequired });
    });
    protected readonly dirty = computed(() => {
        const user = this.auth.user();
        const { name, email } = this.model();
        return user !== null && (name !== user.name || email !== user.email);
    });

    hasUnsavedChanges(): boolean {
        return this.dirty();
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (!this.dirty()) {
            return;
        }
        this.formError.set(null);
        const succeeded = await submit(this.profileForm, {
            action: async () => this.attempt(),
            onInvalid: () => {
                focusFirstInvalid(this.profileForm);
            },
        });
        if (!succeeded) {
            focusFirstInvalid(this.profileForm);
        }
    }

    private async attempt() {
        const user = this.auth.user();
        if (!user) {
            return undefined;
        }
        const { name, email } = this.model();
        const body: { name?: string; email?: string } = {};
        if (name !== user.name) {
            body.name = name;
        }
        if (email !== user.email) {
            body.email = email;
        }
        try {
            const updated = await firstValueFrom(
                this.api.patch("/usuarios/{id}", { params: { path: { id: user.id } }, body }),
            );
            this.auth.updateUser(updated);
            this.profileForm().reset({ name: updated.name, email: updated.email });
            this.toasts.show({ variant: "success", message: PROFILE_TEXTS.saved });
        } catch (error) {
            return this.handleError(error);
        }
        return undefined;
    }

    private handleError(error: unknown) {
        if (!(error instanceof ApiError)) {
            this.formError.set(describeApiError(error));
            return undefined;
        }
        if (error.status === 409) {
            return [{ kind: "server", fieldTree: this.profileForm.email, message: PROFILE_TEXTS.emailTaken }];
        }
        if (error.status === 400 && error.details.length > 0) {
            const bound = bindServerErrors(error, this.profileForm, PROFILE_MESSAGES);
            if (bound.unbound.length > 0) {
                this.formError.set(describeApiError(error));
            }
            return bound.errors;
        }
        this.formError.set(describeApiError(error));
        return undefined;
    }
}
