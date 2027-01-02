import { Dialog } from "@angular/cdk/dialog";
import { DOCUMENT } from "@angular/common";
import { Injectable, inject, signal } from "@angular/core";
import { NavigationCancel, NavigationEnd, NavigationError, Router } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { filter, firstValueFrom } from "rxjs";
import { NEWS_NOTICE_LOADER } from "./news-notice-loader";
import type { ReleaseNote } from "./release-note-model";
import { ReleaseNotesApi } from "./release-notes-api.service";

export interface PendingNotice {
    userId: string;
    notes: readonly ReleaseNote[];
    through: string;
}

const NOT_TEXT = new Set(["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"]);

function isTextField(element: Element | null): boolean {
    if (element instanceof HTMLInputElement) {
        return !NOT_TEXT.has(element.type);
    }
    return (
        element instanceof HTMLTextAreaElement ||
        element?.closest("[contenteditable]:not([contenteditable=false])") != null
    );
}

@Injectable({ providedIn: "root" })
export class ReleaseNotesNotice {
    private readonly api = inject(ReleaseNotesApi);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly dialog = inject(Dialog);
    private readonly document = inject(DOCUMENT);
    private readonly load = inject(NEWS_NOTICE_LOADER);
    private notice: PendingNotice | null = null;
    private entry = 0;
    private readonly shown = signal(false);

    // Lo fija el diálogo mientras está montado.
    readonly open = this.shown.asReadonly();

    setOpen(open: boolean): void {
        this.shown.set(open);
    }

    async check(): Promise<void> {
        const entry = ++this.entry;
        this.notice = null;
        const userId = this.auth.user()?.id;
        if (userId === undefined) {
            return;
        }
        const stale = () => entry !== this.entry || this.auth.user()?.id !== userId;
        try {
            const { data, through } = await firstValueFrom(this.api.pending());
            if (stale() || data.length === 0 || through === null) {
                return;
            }
            // Antes de navegar: si el chunk ya no existe, el anfitrión del modal recargaría la página.
            await this.load();
            await this.navigationSettled();
            if (stale() || !this.screenIsFree()) {
                return;
            }
            this.notice = { userId, notes: data, through };
            await this.router.navigate([{ outlets: { modal: ["aviso"] } }], {
                queryParamsHandling: "preserve",
                preserveFragment: true,
            });
        } catch {
            // El aviso es accesorio: un fallo lo deja para la siguiente entrada.
        }
    }

    cancel(): void {
        this.entry++;
    }

    current(): PendingNotice | null {
        return this.notice !== null && this.notice.userId === this.auth.user()?.id ? this.notice : null;
    }

    markSeen(notice: PendingNotice): void {
        if (this.notice !== notice) {
            return;
        }
        this.notice = null;
        // Si la sesión terminó, el aviso no se dio por leído.
        if (this.auth.user()?.id !== notice.userId) {
            return;
        }
        this.api.markSeen(notice.through).subscribe({ error: () => undefined });
    }

    private async navigationSettled(): Promise<void> {
        while (this.router.currentNavigation() !== null) {
            await firstValueFrom(
                this.router.events.pipe(
                    filter(
                        (event) =>
                            event instanceof NavigationEnd ||
                            event instanceof NavigationCancel ||
                            event instanceof NavigationError,
                    ),
                ),
            );
            // Una redirección arranca la siguiente navegación después del evento que cierra la anterior.
            await new Promise((resolve) => setTimeout(resolve));
        }
    }

    private screenIsFree(): boolean {
        const path = this.router.url.split(/[?#]/)[0] ?? "";
        return (
            !path.includes("modal:") &&
            this.dialog.openDialogs.length === 0 &&
            this.document.querySelector("[role=dialog], [role=alertdialog]") === null &&
            !isTextField(this.document.activeElement)
        );
    }
}
