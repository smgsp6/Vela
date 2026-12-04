let context: AudioContext | undefined;

interface Chime {
  duration: number;
  decay: number;
  pitchBend: number;
  notes: readonly { start: number; frequency: number; volume: number }[];
}

const slideChime: Chime = {
  duration: 0.042,
  decay: 105,
  pitchBend: 550,
  notes: [
    { start: 0, frequency: 670, volume: 0.13 },
    { start: 0.052, frequency: 440, volume: 0.16 },
  ],
};

export const noticeSecondBeatMs = 224;

const noticeChime: Chime = {
  duration: 0.094,
  decay: 24,
  pitchBend: 0,
  notes: [
    { start: 0, frequency: 1046.5, volume: 0.13 },
    { start: noticeSecondBeatMs / 1000, frequency: 783.99, volume: 0.14 },
  ],
};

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
  playChime(slideChime, allowResume);
}

export function playNoticeChime() {
  playChime(noticeChime, false);
}

function playChime({ duration, decay, pitchBend, notes }: Chime, allowResume: boolean) {
  try {
    const audio = allowResume ? (context ??= new AudioContext()) : context;
    if (!audio || (!allowResume && audio.state !== 'running')) return;
    const length = notes.reduce((end, note) => Math.max(end, note.start + duration), 0);
    const sound = audio.createBuffer(
      1,
      Math.ceil(audio.sampleRate * length),
      audio.sampleRate,
    );
    const samples = sound.getChannelData(0);
    for (const { start, frequency, volume } of notes) {
      const offset = Math.round(start * audio.sampleRate);
      for (let i = 0; i < Math.floor(duration * audio.sampleRate); i++) {
        const time = i / audio.sampleRate;
        const envelope = Math.min(time / 0.003, 1) * Math.exp(-time * decay) * (1 - time / duration);
        const phase = 2 * Math.PI * (frequency * time - pitchBend * time * time);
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
