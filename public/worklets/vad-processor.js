/**
 * VAD AudioWorkletProcessor
 * Corre en el hilo de audio — cero latencia
 * Detecta voz por energía RMS y envía eventos al main thread
 */
class VadProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this._silenceThreshold = 0.01   // RMS mínimo para considerar voz
    this._silenceFrames = 0
    this._voiceFrames = 0
    this._isSpeaking = false
    this._silenceLimit = 60         // ~1.3s a 44100Hz / 128 samples
    this._voiceLimit = 3            // frames para confirmar voz
    this._buffer = []
    this._maxBuffer = 480           // ~10s de audio a 48000Hz
  }

  process(inputs) {
    const input = inputs[0]
    if (!input || !input[0]) return true

    const samples = input[0]
    // Calcular RMS (energía del frame)
    let sum = 0
    for (let i = 0; i < samples.length; i++) {
      sum += samples[i] * samples[i]
    }
    const rms = Math.sqrt(sum / samples.length)

    // Acumular audio en buffer (para enviar cuando hay silencio)
    this._buffer.push(...samples)
    if (this._buffer.length > this._maxBuffer * 128) {
      this._buffer = this._buffer.slice(-this._maxBuffer * 128)
    }

    if (rms > this._silenceThreshold) {
      this._voiceFrames++
      this._silenceFrames = 0

      if (!this._isSpeaking && this._voiceFrames >= this._voiceLimit) {
        this._isSpeaking = true
        this.port.postMessage({ type: 'speech_start' })
      }
    } else {
      this._silenceFrames++
      this._voiceFrames = 0

      if (this._isSpeaking && this._silenceFrames >= this._silenceLimit) {
        this._isSpeaking = false
        // Enviar el audio acumulado al main thread
        const audioData = Float32Array.from(this._buffer)
        this.port.postMessage({ type: 'speech_end', audio: audioData }, [audioData.buffer])
        this._buffer = []
        this._silenceFrames = 0
      }
    }

    // Enviar nivel de volumen para animación del orbe
    this.port.postMessage({ type: 'volume', rms })

    return true
  }
}

registerProcessor('vad-processor', VadProcessor)
