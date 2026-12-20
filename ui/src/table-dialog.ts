// Finestrella per scegliere righe, colonne e riga di intestazione di una tabella:
// si usa per inserirne una nuova e per cambiare le dimensioni di una esistente.

import { t } from "./i18n";

export interface TableShape {
  rows: number;
  cols: number;
  header: boolean;
}

const GRID_COLS = 8;
const GRID_ROWS = 8;
const MAX = 50;

let open: (() => void) | null = null;

/** Apre la finestra; `done` riceve la scelta, `cancel` viene chiamata se si annulla. */
export function openTableDialog(init: TableShape, mode: "insert" | "resize", done: (s: TableShape) => void, cancel?: () => void) {
  open?.();
  const s = { ...init };

  const overlay = document.createElement("div");
  overlay.className = "export-overlay table-overlay";
  const card = document.createElement("div");
  card.className = "table-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", t(mode === "insert" ? "table.title" : "table.resizeTitle"));
  overlay.append(card);

  const title = document.createElement("div");
  title.className = "export-title";
  title.textContent = t(mode === "insert" ? "table.title" : "table.resizeTitle");
  // Dimensione scelta (o quella sotto il mouse), es. "3 × 4".
  const size = document.createElement("span");
  size.className = "table-size";
  title.append(size);

  // Griglia: passando sopra si vede la forma, cliccando la si sceglie.
  const grid = document.createElement("div");
  grid.className = "table-grid";
  grid.style.gridTemplateColumns = `repeat(${GRID_COLS}, 1fr)`;
  const cells: HTMLElement[] = [];
  for (let r = 1; r <= GRID_ROWS; r++) {
    for (let c = 1; c <= GRID_COLS; c++) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.tabIndex = -1;
      cell.className = "table-grid-cell";
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.addEventListener("mouseenter", () => paint(r, c));
      cell.addEventListener("click", () => {
        s.rows = r;
        s.cols = c;
        sync(r, c);
        // Un piccolo "battito" conferma la scelta.
        grid.classList.remove("picked");
        void grid.offsetWidth;
        grid.classList.add("picked");
      });
      cell.addEventListener("dblclick", () => submit());
      cells.push(cell);
      grid.append(cell);
    }
  }
  grid.addEventListener("mouseleave", () => paint());

  const stepper = (label: string, key: "rows" | "cols") => {
    const row = document.createElement("label");
    row.className = "settings-row";
    const l = document.createElement("span");
    l.className = "settings-label";
    l.textContent = label;
    const input = document.createElement("input");
    input.type = "number";
    input.min = "1";
    input.max = String(MAX);
    input.className = "table-number";
    input.addEventListener("input", () => {
      const n = Math.round(Number(input.value));
      if (n >= 1 && n <= MAX) {
        s[key] = n;
        paint();
      }
    });
    input.addEventListener("blur", () => sync());
    row.append(l, input);
    return { row, input };
  };
  const rowsField = stepper(t("table.rows"), "rows");
  const colsField = stepper(t("table.cols"), "cols");

  const headerRow = document.createElement("div");
  headerRow.className = "settings-row";
  const headerLabel = document.createElement("span");
  headerLabel.className = "settings-label";
  headerLabel.textContent = t("table.header");
  const sw = document.createElement("button");
  sw.type = "button";
  sw.className = "switch";
  sw.setAttribute("role", "switch");
  sw.setAttribute("aria-label", t("table.header"));
  sw.addEventListener("click", () => {
    s.header = !s.header;
    sync();
  });
  headerRow.append(headerLabel, sw);

  const actions = document.createElement("div");
  actions.className = "export-actions";
  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn";
  cancelBtn.textContent = t("table.cancel");
  cancelBtn.addEventListener("click", () => close(true));
  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "btn primary";
  okBtn.textContent = t(mode === "insert" ? "table.insert" : "table.apply");
  okBtn.addEventListener("click", () => submit());
  actions.append(cancelBtn, okBtn);

  card.append(title, grid, rowsField.row, colsField.row, headerRow, actions);

  /** Selezione in colore pieno; `hr`/`hc` (mouse) solo come anteprima a contorno. */
  function paint(hr = 0, hc = 0) {
    for (const cell of cells) {
      const r = Number(cell.dataset.r);
      const c = Number(cell.dataset.c);
      const sel = r <= s.rows && c <= s.cols;
      cell.classList.toggle("sel", sel);
      cell.classList.toggle("head", sel && s.header && r === 1);
      cell.classList.toggle("hover", r <= hr && c <= hc);
    }
    const hovering = hr > 0 && (hr !== s.rows || hc !== s.cols);
    size.textContent = hovering ? `${hr} × ${hc}` : `${s.rows} × ${s.cols}`;
    size.classList.toggle("preview", hovering);
  }

  function sync(hr = 0, hc = 0) {
    rowsField.input.value = String(s.rows);
    colsField.input.value = String(s.cols);
    sw.classList.toggle("on", s.header);
    sw.setAttribute("aria-checked", String(s.header));
    paint(hr, hc);
  }

  function submit() {
    // Un valore scritto ma non ancora confermato conta comunque.
    for (const [f, key] of [[rowsField, "rows"], [colsField, "cols"]] as const) {
      const n = Math.round(Number(f.input.value));
      if (n >= 1) s[key] = Math.min(n, MAX);
    }
    close(false);
    done({ ...s });
  }

  function close(cancelled: boolean) {
    if (open !== closeNow) return;
    open = null;
    overlay.remove();
    if (cancelled) cancel?.();
  }
  const closeNow = () => close(true);
  open = closeNow;

  overlay.addEventListener("mousedown", (e) => {
    if (e.target === overlay) close(true);
  });
  overlay.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement && e.target !== okBtn)) {
      e.preventDefault();
      e.stopPropagation();
      submit();
    }
  });

  sync();
  document.body.append(overlay);
  requestAnimationFrame(() => overlay.classList.add("visible"));
  okBtn.focus();
}
