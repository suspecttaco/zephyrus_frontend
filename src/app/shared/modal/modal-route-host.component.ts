import { BreakpointObserver } from "@angular/cdk/layout";
import { Dialog, DialogConfig, type DialogRef } from "@angular/cdk/dialog";
import { Location } from "@angular/common";
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    ErrorHandler,
    Injector,
    inject,
    type OnDestroy,
    type Type,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, NavigationCancel, NavigationEnd, NavigationError, Router } from "@angular/router";
import { filter, firstValueFrom } from "rxjs";
import { BROWSER_WINDOW } from "@app/core/install/browser-window";
import { clearModalChunkReloadMark, reloadOnMissingModalChunk } from "@app/core/install/chunk-reload";
import { ConfirmDialogService } from "../dialog/confirm-dialog.service";
import { nextFieldId } from "../form-field/field-ids";
import type { HasUnsavedChanges, UnsavedChangesTexts } from "../guards/unsaved-changes.guard";
import { waitForExit } from "../overlay/exit-animation";
import { MOBILE_SHEET_QUERY, positionModal } from "./modal-layout";
import { ModalOutcome, type ModalEvent } from "./modal-outcome.service";
import { ModalSession, type ModalData, type ModalHost, type ModalSize } from "./modal-session";
import { withoutModal } from "./without-modal";

export interface ModalRouteData {
    load: () => Promise<Type<unknown>>;
    size: ModalSize;
    // Ausente en los modales sin formulario: no hay nada que descartar.
    discard?: UnsavedChangesTexts;
}

@Component({
    selector: "zx-modal-route-host",
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: "",
})
export class ModalRouteHostComponent implements ModalHost, OnDestroy {
    private readonly dialog = inject(Dialog);
    private readonly injector = inject(Injector);
    private readonly router = inject(Router);
    private readonly location = inject(Location);
    private readonly confirmDialog = inject(ConfirmDialogService);
    private readonly outcome = inject(ModalOutcome);
    private readonly breakpoints = inject(BreakpointObserver);
    private readonly view = inject(BROWSER_WINDOW);
    private readonly errorHandler = inject(ErrorHandler);
    private readonly config = inject(ActivatedRoute).snapshot.data["modal"] as ModalRouteData;
    private readonly params = inject(ActivatedRoute).snapshot.paramMap;
    private readonly fromOrigin = this.openedFromOrigin();
    private readonly session: ModalSession;
    private ref: DialogRef | null = null;
    private leaving = false;
    private asking = false;
    private destroyed = false;

    constructor() {
        const id = nextFieldId();
        this.session = new ModalSession(this.params, this.config.size, `${id}-title`, `${id}-description`, this);
        this.session.mobile.set(this.breakpoints.isMatched(MOBILE_SHEET_QUERY));
        this.breakpoints
            .observe(MOBILE_SHEET_QUERY)
            .pipe(takeUntilDestroyed(inject(DestroyRef)))
            .subscribe((state) => {
                this.session.mobile.set(state.matches);
                if (this.ref) {
                    positionModal(this.ref, this.injector, state.matches, this.config.size);
                }
            });
        void this.open();
    }

    hasUnsavedChanges(): boolean {
        const form = this.ref?.componentInstance as Partial<HasUnsavedChanges> | null | undefined;
        return !this.leaving && form?.hasUnsavedChanges?.() === true;
    }

    confirmLeave(): boolean | Promise<boolean> {
        const texts = this.config.discard;
        if (!texts || !this.hasUnsavedChanges()) {
            return true;
        }
        const decision = this.confirmDialog.confirm({
            title: texts.discardTitle,
            message: texts.discardMessage,
            confirmLabel: texts.discardConfirm,
            cancelLabel: texts.discardCancel,
            destructive: true,
        });
        this.session.leaveDecision = decision;
        return decision;
    }

    async requestClose(): Promise<void> {
        if (this.leaving || this.asking) {
            return;
        }
        this.asking = true;
        try {
            if (await this.confirmLeave()) {
                await this.leave();
            }
        } finally {
            this.asking = false;
        }
    }

    async complete(event?: ModalEvent): Promise<void> {
        if (this.leaving) {
            return;
        }
        await this.leave();
        if (event) {
            this.outcome.emit(event);
        }
    }

    ngOnDestroy(): void {
        this.destroyed = true;
        this.ref?.close();
    }

    private async open(): Promise<void> {
        let component: Type<unknown>;
        try {
            component = await this.config.load();
        } catch (error) {
            if (!this.destroyed && !reloadOnMissingModalChunk(this.view, error)) {
                this.errorHandler.handleError(error);
            }
            return;
        }
        clearModalChunkReloadMark(this.view);
        if (this.destroyed) {
            return;
        }
        const options = Object.assign(new DialogConfig<ModalData, DialogRef>(), {
            data: { session: this.session },
            role: "dialog",
            ariaModal: true,
            ariaLabelledBy: this.session.titleId,
            ariaDescribedBy: this.session.descriptionId,
            autoFocus: "[data-autofocus] input",
            restoreFocus: true,
            hasBackdrop: true,
            backdropClass: "zx-scrim",
            disableClose: true,
            closeOnNavigation: false,
        });
        const ref = this.dialog.open<unknown, ModalData>(component, options);
        this.ref = ref;
        positionModal(ref, this.injector, this.session.mobile(), this.config.size);
        ref.backdropClick.subscribe(() => {
            void this.requestClose();
        });
        ref.keydownEvents.pipe(filter((event) => event.key === "Escape")).subscribe((event) => {
            event.preventDefault();
            void this.requestClose();
        });
        // Mientras carga el formulario no hay campo que enfocar: el foco debe quedar dentro del diálogo, no en la página de fondo.
        queueMicrotask(() => {
            const container = ref.overlayRef.overlayElement;
            if (!container.contains(document.activeElement)) {
                container.querySelector<HTMLElement>(".cdk-dialog-container")?.focus();
            }
        });
    }

    private async leave(): Promise<void> {
        this.leaving = true;
        this.session.closing.set(true);
        const overlay = this.ref?.overlayRef;
        overlay?.backdropElement?.classList.add("zx-scrim-out");
        await waitForExit(overlay?.overlayElement.querySelector<HTMLElement>("zx-modal-frame"));
        if (this.fromOrigin) {
            const settled = firstValueFrom(
                this.router.events.pipe(
                    filter(
                        (event) =>
                            event instanceof NavigationEnd ||
                            event instanceof NavigationCancel ||
                            event instanceof NavigationError,
                    ),
                ),
            );
            this.location.back();
            await settled;
            return;
        }
        await this.router.navigate([{ outlets: { modal: null } }], {
            queryParamsHandling: "preserve",
            replaceUrl: true,
        });
    }

    // Volver atrás deja el historial sin entradas repetidas, pero solo si la entrada anterior es el origen del que se abrió.
    private openedFromOrigin(): boolean {
        const navigation = this.router.currentNavigation();
        const previous = navigation?.previousNavigation;
        if (!navigation || !previous || navigation.trigger !== "imperative") {
            return false;
        }
        const before = this.router.serializeUrl(previous.finalUrl ?? previous.initialUrl);
        const now = this.router.serializeUrl(navigation.finalUrl ?? navigation.initialUrl);
        return before === withoutModal(now) && before !== now;
    }
}
