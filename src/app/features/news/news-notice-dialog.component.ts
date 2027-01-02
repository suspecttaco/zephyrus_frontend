import { DIALOG_DATA } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from "@angular/core";
import { Router } from "@angular/router";
import { ReleaseNotesNotice } from "@app/core/release-notes/release-notes-notice.service";
import { ButtonComponent } from "@app/shared/button/button.component";
import { ModalFrameComponent } from "@app/shared/modal/modal-frame.component";
import type { ModalData } from "@app/shared/modal/modal-session";
import { ReleaseNoteBodyComponent } from "@app/shared/release-note-body/release-note-body.component";
import { NEWS_TEXTS } from "./news-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-news-notice-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent, ModalFrameComponent, ReleaseNoteBodyComponent],
    host: { class: "block" },
    template: `
        @if (notice; as current) {
            <zx-modal-frame [session]="session" [title]="texts.title">
                <ul class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                    @for (note of current.notes; track note.date; let index = $index) {
                        <li class="zx-item-in py-gutter-md first:pt-0 last:pb-0" [style.--zx-index]="stagger(index)">
                            <zx-release-note-body [date]="note.date" [text]="note.text" />
                        </li>
                    }
                </ul>
                <div zxModalFooter class="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <a
                        class="inline-flex min-h-11 items-center font-label text-label-lg text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        href="/novedades"
                        (click)="seeAll($event)"
                        >{{ texts.seeAll }}</a
                    >
                    <button zxButton type="button" class="ml-auto" (click)="session.requestClose()">
                        {{ texts.acknowledge }}
                    </button>
                </div>
            </zx-modal-frame>
        }
    `,
})
export class NewsNoticeDialogComponent {
    private readonly router = inject(Router);
    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly texts = NEWS_TEXTS;
    protected readonly notice;

    constructor() {
        const notices = inject(ReleaseNotesNotice);
        const notice = notices.current();
        this.notice = notice;
        if (notice === null) {
            // Se llegó por la dirección sin nada pendiente: el anfitrión aún no guarda el diálogo en este mismo turno.
            queueMicrotask(() => void this.session.complete());
            return;
        }
        notices.setOpen(true);
        inject(DestroyRef).onDestroy(() => {
            notices.setOpen(false);
            notices.markSeen(notice);
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected async seeAll(event: MouseEvent): Promise<void> {
        if (event.ctrlKey || event.metaKey || event.shiftKey) {
            return;
        }
        event.preventDefault();
        await this.session.complete();
        await this.router.navigateByUrl("/novedades");
    }
}
