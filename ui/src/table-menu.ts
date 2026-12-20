// Pulsante "⋯" in alto a destra della tabella su cui si trova il mouse (o il cursore):
// sta accanto alla riga selezionata, o sopra la colonna selezionata, e apre un menu
// per intestazione, nuove righe e colonne, eliminazione e dimensioni.

import { icons } from "./icons";
import { t } from "./i18n";
import { openMenu, type MenuEntry } from "./menu";
import { openTableDialog } from "./table-dialog";
import type { RichEditor } from "./editor-rich";

export class TableMenu {
  private btn = document.createElement("button");
  private table: HTMLTableElement | null = null;
  private hovered: HTMLTableElement | null = null;
  private menuOpen = false;
  private sel: ReturnType<RichEditor["tableSelection"]> = null;

  constructor(private ed: RichEditor) {
    const b = this.btn;
    b.type = "button";
    b.className = "table-more";
    b.innerHTML = icons.more;
    b.hidden = true;
    b.addEventListener("mousedown", (e) => e.preventDefault()); // l'editor tiene focus e selezione
    b.addEventListener("click", () => this.openMenu());
    document.body.append(b);

    const host = ed.host;
    host.addEventListener("mousemove", (e) => {
      const tb = (e.target as HTMLElement).closest?.("table");
      this.hovered = tb && host.contains(tb) ? (tb as HTMLTableElement) : null;
      this.update();
    });
    host.addEventListener("mouseleave", (e) => {
      if (b.contains(e.relatedTarget as Node | null)) return;
      this.hovered = null;
      this.update();
    });
    b.addEventListener("mouseleave", (e) => {
      const to = e.relatedTarget as HTMLElement | null;
      if (to && host.contains(to) && to.closest("table") === this.table) return;
      this.hovered = null;
      this.update();
    });
    ed.onEditorEvent("selectionUpdate", () => this.update());
    ed.onEditorEvent("update", () => this.update());
    ed.onEditorEvent("blur", () => setTimeout(() => this.update(), 0));
    document.addEventListener("scroll", () => this.place(), true);
    window.addEventListener("resize", () => this.place());
    b.setAttribute("aria-label", t("table.options"));
    b.title = t("table.options");
  }

  /** La tabella dove sta il cursore, se l'editor ha il focus. */
  private caretTable(): HTMLTableElement | null {
    if (!this.ed.hasFocus()) return null;
    const { from } = this.ed.view.state.selection;
    const dom = this.ed.view.domAtPos(from).node;
    const el = dom instanceof HTMLElement ? dom : dom.parentElement;
    return (el?.closest("table") as HTMLTableElement | null) ?? null;
  }

  private update() {
    if (this.menuOpen) return;
    const caret = this.caretTable();
    const hovered = this.hovered?.isConnected ? this.hovered : null;
    // Il cursore in una tabella vince, a meno che il mouse non sia su un'altra tabella.
    this.table = hovered && hovered !== caret ? hovered : caret ?? hovered;
    this.sel = this.table && this.table === caret ? this.ed.tableSelection() : null;
    this.btn.hidden = !this.table;
    this.place();
  }

  private place() {
    if (!this.table || this.btn.hidden) return;
    if (!this.table.isConnected) {
      this.table = null;
      this.btn.hidden = true;
      return;
    }
    const SIZE = 26;
    const t = this.table.getBoundingClientRect();
    const sel = this.sel;
    let left = t.right + 6;
    let top = t.top + 4;
    if (sel?.kind === "column") {
      // Colonna selezionata: sopra la sua prima cella.
      const first = this.table.rows[0]?.cells;
      const a = first?.[sel.left]?.getBoundingClientRect();
      const b = first?.[sel.right - 1]?.getBoundingClientRect();
      if (a && b) {
        left = (a.left + b.right) / 2 - SIZE / 2;
        top = t.top - SIZE - 6;
      }
    } else if (sel) {
      // Cella o riga: accanto alla riga, a destra della tabella.
      const row = this.table.rows[sel.top]?.getBoundingClientRect();
      if (row) top = row.top + (row.height - SIZE) / 2;
    }
    this.btn.style.left = `${Math.round(left)}px`;
    this.btn.style.top = `${Math.round(top)}px`;
  }

  private openMenu() {
    const el = this.table;
    if (!el) return;
    const found = this.ed.tableAt(el.querySelector("td, th") ?? el);
    if (!found) return;
    const { pos, node } = found;
    const shape = this.ed.tableShape(node);
    const sel = this.sel;
    const canRow = !!sel && (sel.kind === "cell" || sel.kind === "row");
    const canCol = !!sel && (sel.kind === "cell" || sel.kind === "column");
    const entries: MenuEntry[] = [
      {
        label: t("table.header"),
        icon: "tableHeader",
        checked: shape.header,
        action: () => this.ed.toggleTableHeader(pos),
      },
      "sep",
      { label: t("table.addColumn"), icon: "columnAdd", action: () => this.ed.addToTable(pos, "column") },
      { label: t("table.addRow"), icon: "rowAdd", action: () => this.ed.addToTable(pos, "row") },
    ];
    if (canRow || canCol) entries.push("sep");
    if (canRow)
      entries.push({
        label: t("table.deleteRow"),
        icon: "rowDelete",
        disabled: shape.rows <= 1,
        action: () => this.ed.deleteFromTable("row"),
      });
    if (canCol)
      entries.push({
        label: t("table.deleteColumn"),
        icon: "columnDelete",
        disabled: shape.cols <= 1,
        action: () => this.ed.deleteFromTable("column"),
      });
    entries.push("sep", {
      label: t("table.resize"),
      icon: "tableResize",
      action: () =>
        openTableDialog(
          shape,
          "resize",
          (s) => this.ed.reshapeTable(pos, s),
          () => this.ed.focus(),
        ),
    }, {
      label: t("table.delete"),
      icon: "trash",
      action: () => this.ed.deleteTable(pos),
    });
    this.menuOpen = true;
    this.btn.classList.add("active");
    openMenu(entries, this.btn, () => {
      this.menuOpen = false;
      this.btn.classList.remove("active");
      this.hovered = null;
      setTimeout(() => this.update(), 0);
    });
  }
}
