// Appunto come app predefinita per i file Markdown: la domanda al primo avvio e
// l'azione usata anche dalle impostazioni.

import { isWindows, platform } from "./platform";
import { t } from "./i18n";

const ASKED = "appunto.askedDefaultApp";

/** Rende Appunto l'app predefinita; in caso di errore lo mostra. true se riuscito. */
export async function makeDefaultApp(): Promise<boolean> {
  const d = platform.desktop;
  if (!d) return false;
  try {
    await d.makeDefaultApp();
    return true;
  } catch (e) {
    await platform.error(`${t("default.failed")}\n\n${e}`);
    return false;
  }
}

/** Al primo avvio chiede se usare Appunto per aprire i .md (se non lo è già). */
export async function askDefaultAppOnce() {
  const d = platform.desktop;
  if (!d || localStorage.getItem(ASKED)) return;
  // Segnata subito: la domanda arriva una volta sola, anche con più finestre aperte.
  localStorage.setItem(ASKED, "1");
  if (await d.isDefaultApp()) return;
  const text = t("default.question") + (isWindows ? `\n\n${t("default.windowsHint")}` : "");
  if (await d.ask(text, t("default.title"), t("default.yes"), t("default.no"))) await makeDefaultApp();
}
