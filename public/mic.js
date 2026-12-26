// Runs on the audio thread: hands the microphone to the page in blocks of 2,048 samples
registerProcessor("mic", class extends AudioWorkletProcessor {
  block = new Float32Array(2048);
  at = 0;
  process([input]) {
    if (input[0]) {
      this.block.set(input[0], this.at);
      this.at += input[0].length;
      if (this.at >= this.block.length) { this.port.postMessage(this.block.slice()); this.at = 0; }
    }
    return true;
  }
});
