// Aggiornamenti: all'avvio controlla se su GitHub c'è una versione più recente
// e, se l'utente accetta, la scarica, la installa e riavvia l'app.

import { getCurrentWindow } from "@tauri-apps/api/window";
import { platform } from "./platform";
import { t } from "./i18n";

/** Controlla gli aggiornamenti una volta per avvio (solo dalla prima finestra). */
export async function checkForUpdate() {
  const d = platform.desktop;
  if (!d || getCurrentWindow().label !== "doc-0") return;

  const { check } = await import("@tauri-apps/plugin-updater");
  // Senza rete, o se il controllo non riesce, non si disturba l'utente.
  const update = await check().catch(() => null);
  if (!update) return;

  const text = t("update.question", { version: update.version, current: update.currentVersion });
  if (!(await d.ask(text, t("update.title"), t("update.yes"), t("update.no")))) return;

  try {
    await update.downloadAndInstall();
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch (e) {
    await platform.error(`${t("update.failed")}\n\n${e}`);
  }
}
