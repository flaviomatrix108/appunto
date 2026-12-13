// Pannello impostazioni: si apre dall'ingranaggio in alto a destra.

import { icons, type IconName } from "./icons";
import { getSettings, onSettingsChange, updateSettings, type Settings } from "./settings";
import { isMac } from "./platform";

type Option<V> = { value: V; label: string; icon?: IconName };

export interface PanelActions {
  newDoc(): void;
  open(): void;
  save(): void;
  exportHtml(): void;
}

const mod = isMac ? "⌘" : "Ctrl+";

export class SettingsPanel {
  private panel = document.createElement("div");
  private open = false;
  private refreshers: (() => void)[] = [];

  constructor(private button: HTMLElement, actions: PanelActions) {
    this.panel.className = "settings";
    this.panel.setAttribute("role", "dialog");
    this.panel.setAttribute("aria-label", "Impostazioni");
    this.build(actions);
    document.body.append(this.panel);

    button.addEventListener("click", () => this.toggle());
    document.addEventListener("mousedown", (e) => {
      if (this.open && !this.panel.contains(e.target as Node) && !button.contains(e.target as Node)) this.close();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.open) this.close();
    });
    onSettingsChange(() => this.refresh());
  }

  toggle() {
    this.open ? this.close() : this.show();
  }

  show() {
    this.refresh();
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

  // ---------------------------------------------------------------- costruzione

  private build(actions: PanelActions) {
    const p = this.panel;
    p.innerHTML = `<div class="settings-head"><span>Impostazioni</span></div>`;

    p.append(
      this.segmented("Tema", "theme", [
        { value: "light", label: "Chiaro", icon: "sun" },
        { value: "dark", label: "Scuro", icon: "moon" },
        { value: "system", label: "Sistema", icon: "monitor" },
      ]),
      this.segmented("Visualizzazione", "view", [
        { value: "rich", label: "Testo", icon: "eye" },
        { value: "source", label: "Codice", icon: "code" },
      ]),
      this.segmented("Carattere", "font", [
        { value: "sans", label: "Sans" },
        { value: "serif", label: "Serif" },
        { value: "mono", label: "Mono" },
      ]),
      this.slider("Dimensione", "fontSize", 13, 24),
      this.segmented("Larghezza", "width", [
        { value: "narrow", label: "Stretta" },
        { value: "medium", label: "Media" },
        { value: "wide", label: "Ampia" },
      ]),
      this.divider(),
      this.toggleRow("Conteggio parole", "wordCount"),
      this.toggleRow("Controllo ortografico", "spellcheck"),
      this.toggleRow("Apri a schermo intero", "fullscreen"),
      this.divider(),
    );

    const files = document.createElement("div");
    files.className = "settings-actions";
    const action = (icon: IconName, label: string, keys: string, fn: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "settings-action";
      b.innerHTML = `${icons[icon]}<span>${label}</span><kbd>${keys}</kbd>`;
      b.addEventListener("click", () => {
        this.close();
        fn();
      });
      files.append(b);
    };
    action("newFile", "Nuovo documento", `${mod}N`, actions.newDoc);
    action("folder", "Apri…", `${mod}O`, actions.open);
    action("save", "Salva", `${mod}S`, actions.save);
    action("export", "Esporta come HTML…", "", actions.exportHtml);
    p.append(files);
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

  private toggleRow(label: string, key: "wordCount" | "spellcheck" | "fullscreen") {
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
