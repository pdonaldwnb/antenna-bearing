// Styled "are you sure?" and "name this" boxes, in place of the browser's grey ones.
// Each returns a Promise: askConfirm → true/false, askText → the text, or null if cancelled.
// Escape cancels, Tab stays inside the box, and focus returns to where it was.

function openBox({ title, text, input, okLabel, danger }) {
  return new Promise((resolve) => {
    const back = document.activeElement;
    const shade = document.createElement("div");
    shade.className = "ask-shade";
    const box = document.createElement("div");
    box.className = "ask";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const h = document.createElement("h2");
    h.id = "askTitle";
    h.textContent = title;
    box.setAttribute("aria-labelledby", "askTitle");
    box.append(h);
    if (text) { const p = document.createElement("p"); p.textContent = text; box.append(p); }
    let field = null;
    if (input) {
      field = document.createElement("input");
      field.type = "text";
      field.value = input.value || "";
      field.setAttribute("aria-label", title);
      field.autocomplete = "off";
      box.append(field);
    }
    const row = document.createElement("div");
    row.className = "ask-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = danger ? "danger" : "primary";
    ok.textContent = okLabel;
    row.append(cancel, ok);
    box.append(row);
    shade.append(box);
    document.body.append(shade);

    const close = (value) => {
      document.removeEventListener("keydown", onKey, true);
      shade.remove();
      if (back && back.focus) back.focus();
      resolve(value);
    };
    const accept = () => {
      if (!field) return close(true);
      const v = field.value.trim();
      if (!v) { field.focus(); return; }
      close(v);
    };
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); close(field ? null : false); }
      else if (e.key === "Enter" && field && document.activeElement === field) { e.preventDefault(); accept(); }
      else if (e.key === "Tab") {
        const items = [field, cancel, ok].filter(Boolean);
        const i = items.indexOf(document.activeElement);
        e.preventDefault();
        const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i + 1) % items.length;
        items[next].focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    cancel.onclick = () => close(field ? null : false);
    ok.onclick = accept;
    shade.onclick = (e) => { if (e.target === shade) close(field ? null : false); };
    (field || cancel).focus();
    if (field) field.select();
  });
}

export const askConfirm = (title, text, okLabel = "Delete") => openBox({ title, text, okLabel, danger: true });
export const askText = (title, value = "", okLabel = "Save") => openBox({ title, input: { value }, okLabel });
