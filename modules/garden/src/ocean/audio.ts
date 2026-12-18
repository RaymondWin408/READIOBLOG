// Procedural ocean soundscape (Web Audio) — no audio files.
type Env = 'day' | 'dusk' | 'night'

function noiseBuffer(ctx: AudioContext, seconds: number, kind: 'white' | 'brown') {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate)
  const d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1
    if (kind === 'white') d[i] = w
    else {
      last = (last + 0.02 * w) / 1.02
      d[i] = last * 3.5
    }
  }
  return buf
}

class OceanAudio {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private surfGain!: GainNode
  private flowGain!: GainNode
  private flowFilter!: BiquadFilterNode
  private surfFilter!: BiquadFilterNode
  private enabled = false
  private volume = 0.6
  private bubbleTimer = 0
  private env: Env = 'day'
  private splashNoise: AudioBuffer | null = null
  private sleepTimer = 0

  private init() {
    if (this.ctx) return
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = 0
    const comp = ctx.createDynamicsCompressor()
    this.master.connect(comp).connect(ctx.destination)

    // surf: brown noise, slow swell
    const surf = ctx.createBufferSource()
    surf.buffer = noiseBuffer(ctx, 6, 'brown')
    surf.loop = true
    this.surfFilter = ctx.createBiquadFilter()
    this.surfFilter.type = 'lowpass'
    this.surfFilter.frequency.value = 520
    this.surfGain = ctx.createGain()
    this.surfGain.gain.value = 0.35
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.11
    const lfoG = ctx.createGain()
    lfoG.gain.value = 0.22
    lfo.connect(lfoG).connect(this.surfGain.gain)
    surf.connect(this.surfFilter).connect(this.surfGain).connect(this.master)
    lfo.start()
    surf.start()

    // underwater flow: band-passed noise
    const flow = ctx.createBufferSource()
    flow.buffer = noiseBuffer(ctx, 4, 'white')
    flow.loop = true
    this.flowFilter = ctx.createBiquadFilter()
    this.flowFilter.type = 'bandpass'
    this.flowFilter.frequency.value = 900
    this.flowFilter.Q.value = 0.7
    this.flowGain = ctx.createGain()
    this.flowGain.gain.value = 0.05
    const lfo2 = ctx.createOscillator()
    lfo2.frequency.value = 0.07
    const lfo2G = ctx.createGain()
    lfo2G.gain.value = 300
    lfo2.connect(lfo2G).connect(this.flowFilter.frequency)
    flow.connect(this.flowFilter).connect(this.flowGain).connect(this.master)
    lfo2.start()
    flow.start()

    document.addEventListener('visibilitychange', () => {
      if (!this.enabled) return
      if (document.hidden) void ctx.suspend()
      else void ctx.resume()
    })
    this.setEnv(this.env)
    this.scheduleBubble()
  }

  private scheduleBubble() {
    window.clearTimeout(this.bubbleTimer)
    this.bubbleTimer = window.setTimeout(() => {
      if (this.enabled && this.ctx?.state === 'running') this.bubble(0.3 + Math.random() * 0.4)
      this.scheduleBubble()
    }, 900 + Math.random() * 3200)
  }

  private bubble(v: number) {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    const f0 = 380 + Math.random() * 700
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(f0 * 2.3, t + 0.09)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.05 * v, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + 0.15)
  }

  enable(on: boolean, volume: number) {
    this.enabled = on
    this.volume = volume
    window.clearTimeout(this.sleepTimer)
    if (on) {
      this.init()
      void this.ctx?.resume()
    } else {
      // stop processing audio once the fade-out has finished
      this.sleepTimer = window.setTimeout(() => void this.ctx?.suspend(), 2500)
    }
    if (this.ctx) this.master.gain.setTargetAtTime(on ? volume * 0.8 : 0, this.ctx.currentTime, 0.4)
  }

  setVolume(v: number) {
    this.volume = v
    if (this.ctx && this.enabled) this.master.gain.setTargetAtTime(v * 0.8, this.ctx.currentTime, 0.1)
  }

  setEnv(env: Env) {
    this.env = env
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const night = env === 'night'
    this.surfFilter.frequency.setTargetAtTime(night ? 380 : env === 'dusk' ? 460 : 560, t, 1.5)
    this.surfGain.gain.setTargetAtTime(night ? 0.28 : 0.35, t, 1.5)
    this.flowGain.gain.setTargetAtTime(night ? 0.035 : 0.05, t, 1.5)
  }

  splash(strength = 0.6) {
    if (!this.ctx || !this.enabled) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.splashNoise ??= noiseBuffer(ctx, 0.5, 'white')
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.setValueAtTime(1400, t)
    f.frequency.exponentialRampToValueAtTime(380, t + 0.35)
    f.Q.value = 0.9
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.18 * strength, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4)
    src.connect(f).connect(g).connect(this.master)
    src.start(t)
    src.stop(t + 0.5)
    this.bubble(strength)
  }
}

export const audio = new OceanAudio()
