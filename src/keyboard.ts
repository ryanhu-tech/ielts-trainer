const ROWS = ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm'-"];

// On-page keyboard: the system keyboard and its suggestion bar never open
// `current` is asked on every key, so one keyboard can serve many gaps.
// `next` adds a key that moves on to the next gap.
export function mountKeyboard(root: HTMLElement, current: () => HTMLInputElement, next?: () => void): void {
  const press = (key: string) => {
    const input = current();
    if (key === "next") return next!();
    if (input.disabled) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    if (key === "back") {
      if (start === end && start === 0) return;
      input.setRangeText("", start === end ? start - 1 : start, end, "end");
    } else {
      input.setRangeText(key, start, end, "end");
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const key = (value: string, label = value, wide = false) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.dataset.key = value;
    if (wide) b.className = "wide";
    // pointerdown reacts faster than click and keeps focus in the input
    b.addEventListener("pointerdown", e => { e.preventDefault(); press(value); });
    return b;
  };
  for (const chars of ROWS) {
    const row = document.createElement("div");
    row.append(...[...chars].map(c => key(c)));
    root.append(row);
  }
  const last = document.createElement("div");
  if (next) last.append(key(" ", "空格", true), key("back", "刪除", true), key("next", "下一格", true));
  else last.append(key("."), key("/"), key(":"), key(" ", "空格", true), key("back", "刪除", true));
  root.append(last);
}
