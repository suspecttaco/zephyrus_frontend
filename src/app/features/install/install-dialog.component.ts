import { DIALOG_DATA } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { ButtonComponent } from "@app/shared/button/button.component";
import { ModalFrameComponent } from "@app/shared/modal/modal-frame.component";
import type { ModalData } from "@app/shared/modal/modal-session";
import { INSTALL_TEXTS } from "./install-texts";

@Component({
    selector: "zx-install-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent, ModalFrameComponent],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="texts.title">
            <div class="zx-content-in flex flex-col gap-gutter-md text-body-md text-on-surface">
                <ol class="m-0 flex list-decimal flex-col gap-gutter-sm pl-5">
                    @for (step of texts.steps; track step) {
                        <li>{{ step }}</li>
                    }
                </ol>
                <p class="text-on-surface-variant text-pretty">{{ texts.note }}</p>
            </div>
            <div zxModalFooter class="flex justify-end">
                <button zxButton type="button" class="rounded-full! px-gutter-lg!" (click)="session.requestClose()">
                    {{ texts.done }}
                </button>
            </div>
        </zx-modal-frame>
    `,
})
export class InstallDialogComponent {
    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly texts = INSTALL_TEXTS;
}
