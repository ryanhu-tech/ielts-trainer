type Child = Node | string | null | false;
type Props = { [key: string]: string | number | boolean | EventListener | undefined };

// Text always goes in as text nodes, so restored backups cannot inject markup
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (typeof value === "function") el.addEventListener(key.replace(/^on/, ""), value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== false));
  return el;
}

export const message = (err: unknown) => err instanceof Error ? err.message : String(err);

let timer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string): void {
  const box = document.getElementById("toast")!;
  box.textContent = text;
  box.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { box.hidden = true; }, 6000);
}

// Run an async action and show why it failed instead of failing silently
export const attempt = (what: string, action: () => Promise<void>) => () => {
  void action().catch((err: unknown) => toast(`${what}失敗：${message(err)}`));
};

export const monthDay = (day: string) => `${Number(day.slice(5, 7))} 月 ${Number(day.slice(8, 10))} 日`;
