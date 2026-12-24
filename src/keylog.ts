// Android keyboards rarely report which key was pressed, so derive everything
// from how the text length changes on each input event.
export class KeyLog {
  private firstAt: number | null = null;
  private lastAt: number | null = null;
  private length: number;
  deletions = 0;
  maxInsert = 0; // more than 1 means a suggestion, swipe or paste was used

  constructor(startLength = 0) {
    this.length = startLength;
  }

  record(text: string, now: number): void {
    const delta = text.length - this.length;
    this.length = text.length;
    this.firstAt ??= now;
    this.lastAt = now;
    if (delta < 0) this.deletions += 1;
    this.maxInsert = Math.max(this.maxInsert, delta);
  }

  // Negative when the learner starts typing before the audio ends
  firstKeyMs(audioEndedAt: number): number | null {
    return this.firstAt === null ? null : Math.round(this.firstAt - audioEndedAt);
  }

  typingMs(): number | null {
    return this.firstAt === null || this.lastAt === null ? null : Math.round(this.lastAt - this.firstAt);
  }
}
