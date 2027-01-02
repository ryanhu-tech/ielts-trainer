import { toast } from "./dom";
import { type Look, LOOKS } from "./looks";

// Generates a shareable PNG daily check-in card with the learner's anime tutor (no band pressure).
export interface DailyCardData {
  look: Look;
  weekDays: number;
  weekGoal: number;
  todayDone: number;
  rescuedWords: string[];
  date: string;
}

export function cardQuote(weekDays: number, weekGoal: number, todayDone: number): string {
  if (weekDays >= weekGoal) return "Consistency beats cramming! 這週已經達標了，保持節奏。";
  if (todayDone >= 3) return "Nice momentum today! 今天的練習量很紮實。";
  if (todayDone >= 1) return "Small steps every day build fluency. 每天一點點最有效。";
  return "Ready when you are! 隨時開始今天的小練習。";
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const CARD_BG: Record<Look, [string, string]> = {
  elf: ["#1f4f55", "#0c1322"],
  cat: ["#3c326e", "#101226"],
  human: ["#2c406a", "#0e1324"],
};

export async function renderDailyCard(data: DailyCardData): Promise<Blob> {
  const W = 720, H = 900;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  const [c1, c2] = CARD_BG[data.look];
  const grad = ctx.createRadialGradient(W * 0.6, H * 0.25, 40, W * 0.5, H * 0.4, W * 0.9);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Draw anime tutor bust portrait in upper-right region
  const spec = LOOKS[data.look];
  const img = await loadImg(spec.base);
  if (img) {
    const drawH = 540;
    const drawW = (img.width / img.height) * drawH;
    ctx.drawImage(img, W - drawW + 18, 28, drawW, drawH);
  }

  // Title header on upper-left
  ctx.fillStyle = "#ffe04a";
  ctx.font = "bold 24px system-ui, sans-serif";
  ctx.fillText("雅思每日打卡", 48, 86);
  ctx.fillStyle = "#d5daf0";
  ctx.font = "22px system-ui, sans-serif";
  ctx.fillText(data.date, 48, 122);

  ctx.fillStyle = "#fff";
  ctx.font = "bold 56px system-ui, sans-serif";
  ctx.fillText(`${data.todayDone} 項`, 48, 232);
  ctx.fillStyle = "#d5daf0";
  ctx.font = "22px system-ui, sans-serif";
  ctx.fillText("今天完成的練習", 48, 268);

  // Frosted summary panel
  roundRect(ctx, 36, 488, W - 72, 372, 24);
  ctx.fillStyle = "rgba(15, 19, 38, 0.84)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Weekly goal dots
  ctx.fillStyle = "#fff";
  ctx.font = "bold 26px system-ui, sans-serif";
  ctx.fillText(`本週進度 ${data.weekDays} / ${data.weekGoal} 天`, 68, 548);
  for (let i = 0; i < data.weekGoal; i++) {
    ctx.beginPath();
    ctx.arc(84 + i * 48, 594, 15, 0, Math.PI * 2);
    ctx.fillStyle = i < data.weekDays ? "#ffe04a" : "rgba(255,255,255,0.18)";
    ctx.fill();
  }

  // Rescued word chips
  const words = data.rescuedWords.slice(0, 4);
  ctx.fillStyle = "#d5daf0";
  ctx.font = "bold 20px system-ui, sans-serif";
  ctx.fillText(words.length > 0 ? "最近救回來的字" : "持續累積你的單字與語感", 68, 666);
  let cx = 68;
  ctx.font = "bold 22px system-ui, sans-serif";
  for (const w of words) {
    const tw = ctx.measureText(w).width + 28;
    if (cx + tw > W - 68) break;
    roundRect(ctx, cx, 684, tw, 44, 12);
    ctx.fillStyle = spec.accent;
    ctx.fill();
    ctx.fillStyle = "#121629";
    ctx.fillText(w, cx + 14, 714);
    cx += tw + 12;
  }

  // Nora's encouraging quote
  const quote = cardQuote(data.weekDays, data.weekGoal, data.todayDone);
  ctx.fillStyle = "#ffe04a";
  ctx.font = "bold 20px system-ui, sans-serif";
  ctx.fillText("Nora：", 68, 780);
  ctx.fillStyle = "#fff";
  ctx.font = "22px system-ui, sans-serif";
  ctx.fillText(quote, 68, 818, W - 136);

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("無法產生圖片")), "image/png");
  });
}

export async function shareDailyCard(data: DailyCardData): Promise<void> {
  const blob = await renderDailyCard(data);
  const file = new File([blob], `ielts-card-${data.date}.png`, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  toast(`已匯出打卡小卡 ${file.name}`);
}
