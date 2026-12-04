let context: AudioContext | undefined;

export function preparePanelChime(event: Event) {
  if (!event.isTrusted || context?.state === 'running') return;
  try {
    const audio = (context ??= new AudioContext());
    void audio.resume().catch(() => {});
  } catch {
    // The embedded browser can disable audio.
  }
}

export function playPanelChime({ allowResume = false } = {}) {
  try {
    const audio = allowResume ? (context ??= new AudioContext()) : context;
    if (!audio || (!allowResume && audio.state !== 'running')) return;
    const duration = 0.042;
    const secondTapStart = 0.052;
    const sound = audio.createBuffer(
      1,
      Math.ceil(audio.sampleRate * (secondTapStart + duration)),
      audio.sampleRate,
    );
    const samples = sound.getChannelData(0);
    for (const [start, frequency, volume] of [[0, 670, 0.13], [secondTapStart, 440, 0.16]]) {
      const offset = Math.round(start * audio.sampleRate);
      for (let i = 0; i < Math.floor(duration * audio.sampleRate); i++) {
        const time = i / audio.sampleRate;
        const envelope = Math.min(time / 0.003, 1) * Math.exp(-time * 105) * (1 - time / duration);
        const phase = 2 * Math.PI * (frequency * time - 550 * time * time);
        samples[offset + i] = volume * envelope * (Math.sin(phase) + 0.22 * Math.sin(2 * phase));
      }
    }

    const source = audio.createBufferSource();
    source.buffer = sound;
    source.connect(audio.destination);
    source.start();
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
  } catch {
    // Keep the visual feedback available when sound cannot play.
  }
}
