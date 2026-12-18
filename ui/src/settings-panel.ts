// Pannello impostazioni: si apre dall'ingranaggio in alto a destra.

import { icons, type IconName } from "./icons";
import { getSettings, onSettingsChange, updateSettings, type Settings } from "./settings";
import { onLangChange, t } from "./i18n";
import { platform } from "./platform";
import { makeDefaultApp } from "./default-app";

type Option<V> = { value: V; label: string; icon?: IconName };

export class SettingsPanel {
  private panel = document.createElement("div");
  private open = false;
  private refreshers: (() => void)[] = [];

  constructor(private button: HTMLElement) {
    this.panel.className = "settings";
    this.panel.setAttribute("role", "dialog");
    this.build();
    document.body.append(this.panel);

    button.addEventListener("click", () => this.toggle());
    document.addEventListener("mousedown", (e) => {
      if (this.open && !this.panel.contains(e.target as Node) && !button.contains(e.target as Node)) this.close();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.open) this.close();
    });
    onSettingsChange(() => this.refresh());
    onLangChange(() => {
      this.build();
      this.refresh();
    });
  }

  toggle() {
    this.open ? this.close() : this.show();
  }

  show() {
    this.refresh();
    this.refreshDefaultApp();
    this.open = true;
    this.panel.classList.add("visible");
    this.button.classList.add("active");
  }

  close() {
    this.open = false;
    this.panel.classList.remove("visible");
    this.button.classList.remove("active");
  }

  private refresh() {
    this.refreshers.forEach((r) => r());
  }

  /** Lo stato dell'app predefinita viene dal sistema: si rilegge a ogni apertura. */
  private refreshDefaultApp: () => void = () => {};

  // ---------------------------------------------------------------- costruzione

  private build() {
    const p = this.panel;
    this.refreshers = [];
    p.setAttribute("aria-label", t("settings"));
    p.innerHTML = `<div class="settings-head"><span>${t("settings")}</span></div>`;

    p.append(
      this.segmented(t("settings.theme"), "theme", [
        { value: "light", label: t("settings.light"), icon: "sun" },
        { value: "dark", label: t("settings.dark"), icon: "moon" },
        { value: "system", label: t("settings.system"), icon: "monitor" },
      ]),
      this.segmented(t("settings.view"), "view", [
        { value: "rich", label: t("settings.rich"), icon: "eye" },
        { value: "source", label: t("settings.source"), icon: "code" },
      ]),
      this.segmented(t("settings.font"), "font", [
        { value: "sans", label: "Sans" },
        { value: "serif", label: "Serif" },
        { value: "mono", label: "Mono" },
      ]),
      this.slider(t("settings.size"), "fontSize", 13, 24),
      this.segmented(t("settings.width"), "width", [
        { value: "narrow", label: t("settings.narrow") },
        { value: "medium", label: t("settings.medium") },
        { value: "wide", label: t("settings.wide") },
      ]),
      this.divider(),
      this.toggleRow(t("settings.wordCount"), "wordCount"),
      this.toggleRow(t("settings.spellcheck"), "spellcheck"),
      this.divider(),
      // I nomi delle lingue restano nella loro lingua, così si trovano sempre.
      this.select(t("settings.language"), "language", [
        { value: "system", label: t("settings.system") },
        { value: "en", label: "English" },
        { value: "it", label: "Italiano" },
      ]),
    );

    // App predefinita: solo nell'app desktop.
    if (platform.desktop) {
      p.append(this.divider(), this.defaultAppRow());
    }
  }

  /** "App predefinita per .md": un pulsante, oppure "✓ Appunto" se lo è già. */
  private defaultAppRow() {
    const r = this.row(t("settings.defaultApp"));
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "settings-action";
    btn.textContent = t("settings.makeDefault");
    const done = document.createElement("span");
    done.className = "settings-done";
    done.innerHTML = `${icons.check}<span>${t("settings.isDefault")}</span>`;
    const show = (isDefault: boolean) => {
      btn.hidden = isDefault;
      done.hidden = !isDefault;
    };
    show(false);
    this.refreshDefaultApp = () => {
      platform.desktop?.isDefaultApp().then(show, () => show(false));
    };
    btn.addEventListener("click", async () => {
      // Su Windows la scelta si fa nelle Impostazioni di sistema: si ricontrolla dopo.
      if (await makeDefaultApp()) this.refreshDefaultApp();
    });
    window.addEventListener("focus", () => this.open && this.refreshDefaultApp());
    r.append(btn, done);
    return r;
  }

  private row(label: string) {
    const r = document.createElement("div");
    r.className = "settings-row";
    const l = document.createElement("span");
    l.className = "settings-label";
    l.textContent = label;
    r.append(l);
    return r;
  }

  private divider() {
    const d = document.createElement("div");
    d.className = "settings-sep";
    return d;
  }

  private segmented<K extends keyof Settings>(label: string, key: K, options: Option<Settings[K]>[]) {
    const r = this.row(label);
    r.classList.add("stacked");
    const seg = document.createElement("div");
    seg.className = "segmented";
    const btns = options.map((o) => {
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = `${o.icon ? icons[o.icon] : ""}<span>${o.label}</span>`;
      b.addEventListener("click", () => updateSettings({ [key]: o.value } as Partial<Settings>));
      seg.append(b);
      return b;
    });
    this.refreshers.push(() => btns.forEach((b, i) => b.classList.toggle("active", getSettings()[key] === options[i].value)));
    r.append(seg);
    return r;
  }

  private slider(label: string, key: "fontSize", min: number, max: number) {
    const r = this.row(label);
    const wrap = document.createElement("div");
    wrap.className = "slider";
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    const out = document.createElement("output");
    input.addEventListener("input", () => {
      out.textContent = `${input.value}px`;
      updateSettings({ [key]: Number(input.value) });
    });
    this.refreshers.push(() => {
      input.value = String(getSettings()[key]);
      out.textContent = `${input.value}px`;
    });
    wrap.append(input, out);
    r.append(wrap);
    return r;
  }

  /** Menu a tendina (nativo del sistema), con l'etichetta a sinistra. */
  private select<K extends keyof Settings>(label: string, key: K, options: Option<Settings[K]>[]) {
    const r = this.row(label);
    const wrap = document.createElement("div");
    wrap.className = "select";
    const sel = document.createElement("select");
    sel.setAttribute("aria-label", label);
    for (const o of options) sel.append(new Option(o.label, String(o.value)));
    sel.addEventListener("change", () => {
      const o = options.find((x) => String(x.value) === sel.value);
      if (o) updateSettings({ [key]: o.value } as Partial<Settings>);
    });
    this.refreshers.push(() => (sel.value = String(getSettings()[key])));
    wrap.append(sel);
    wrap.insertAdjacentHTML("beforeend", icons.chevronDown);
    r.append(wrap);
    return r;
  }

  private toggleRow(label: string, key: "wordCount" | "spellcheck") {
    const r = this.row(label);
    const sw = document.createElement("button");
    sw.type = "button";
    sw.className = "switch";
    sw.setAttribute("role", "switch");
    sw.addEventListener("click", () => updateSettings({ [key]: !getSettings()[key] }));
    this.refreshers.push(() => {
      const on = getSettings()[key];
      sw.classList.toggle("on", on);
      sw.setAttribute("aria-checked", String(on));
    });
    r.append(sw);
    r.addEventListener("click", (e) => {
      if (e.target !== sw) sw.click();
    });
    return r;
  }
}
