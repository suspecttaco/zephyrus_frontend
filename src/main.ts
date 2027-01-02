import { bootstrapApplication } from "@angular/platform-browser";
import { AppComponent } from "@app/app.component";
import { appConfig } from "@app/app.config";
import { startWebAnalytics } from "@app/core/analytics/web-analytics";

bootstrapApplication(AppComponent, appConfig).catch((err: unknown) => {
    console.error(err);
});

// Un bloqueador puede impedir la carga: la app no depende de ello.
startWebAnalytics().catch(() => undefined);
