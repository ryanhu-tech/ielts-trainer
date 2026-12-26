import { attempt as guarded, h, toast } from "./dom";
import { useKey } from "./gemini";

// One key serves both the conversation and the writing review
export function connectParts(ready: () => void, back: () => void): Node[] {
  const box = h("input", { id: "key", type: "text", lang: "en", autocomplete: "off", autocapitalize: "none", spellcheck: "false", placeholder: "在這裡貼上金鑰" });
  const send = h("button", { id: "save-key", class: "primary", type: "button", onclick: guarded("設定", async () => {
    send.disabled = true;
    send.textContent = "檢查中";
    try {
      await useKey(box.value);
    } finally {
      send.disabled = false;
      send.textContent = "檢查並儲存";
    }
    if (!send.isConnected) return;
    toast("接上了。");
    ready();
  }) }, "檢查並儲存");
  return [h("h1", {}, "接上 Gemini"),
    h("p", {}, "你需要一組自己的金鑰，它像密碼，讓這個網頁用你的帳號連 Gemini。設定一次，和 Nora 對話、批改作文都能用。"),
    h("ol", { class: "points" },
      h("li", {}, h("a", { id: "get-key", href: "https://aistudio.google.com/apikey", target: "_blank", rel: "noopener noreferrer" }, "打開 Google 的金鑰頁面"), "，用 Google 帳號登入。"),
      h("li", {}, "同意條款。如果已經有一組金鑰，直接複製；沒有就按 Create API key 建一組。"),
      h("li", {}, "回到這裡貼上。")),
    h("label", { class: "file" }, "金鑰", box), send,
    h("div", { class: "notice" }, h("h2", {}, "先知道這些"),
      h("ul", { class: "points" },
        h("li", {}, "你的聲音和送去批改的作文會直接傳給 Google。用免費額度時，Google 會拿內容改進產品，也可能有真人看到或聽到，所以不要放姓名、地址這類私人資料。"),
        h("li", {}, "要滿 18 歲才能用。"),
        h("li", {}, "沒有設定付款就不會收費。免費額度有次數限制。"),
        h("li", {}, "金鑰只存在這支手機，不會放進備份。不要傳給別人。"))),
    h("button", { id: "back", type: "button", onclick: back }, "先不要")];
}
