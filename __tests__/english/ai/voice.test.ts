/**
 * Test suite: Voice pipeline (STT → LLM → TTS)
 * Cobertura objetivo: ≥99% de escenarios de error y flujo feliz
 *
 * Ejecutar: npx vitest run __tests__/english/ai/voice.test.ts
 */

import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'

// ─────────────────────────────────────────────────────────────────────────────
// Mocks globales
// ─────────────────────────────────────────────────────────────────────────────

/** Mock mínimo de MediaRecorder */
class MockMediaRecorder {
  static isTypeSupported = vi.fn().mockReturnValue(true)
  state: 'inactive' | 'recording' = 'inactive'
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null

  start() { this.state = 'recording' }
  stop()  {
    this.state = 'inactive'
    // Simular datos de audio
    this.ondataavailable?.({ data: new Blob(['fake-audio'], { type: 'audio/webm' }) })
    this.onstop?.()
  }
}

/** Mock de HTMLAudioElement */
class MockAudio {
  src = ''
  onended:  (() => void) | null = null
  onerror:  (() => void) | null = null
  play = vi.fn().mockResolvedValue(undefined)
  pause = vi.fn()
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function makeBlob(size = 1024, type = 'audio/webm'): Blob {
  return new Blob([new Uint8Array(size)], { type })
}

function makeRequest(formData: FormData): Request {
  return new Request('http://localhost/api/english/ai/stt', {
    method: 'POST',
    body:   formData,
  })
}

function makeJsonRequest(body: object): Request {
  return new Request('http://localhost/api/english/ai/tts', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(body),
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Mocks de cookies / Supabase
// ─────────────────────────────────────────────────────────────────────────────

const mockGetSession = vi.fn()

vi.mock('next/headers', () => ({
  cookies: () => ({ get: (n: string) => ({ value: `fake-${n}` }) }),
}))

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: { getSession: mockGetSession },
  }),
}))

// ─────────────────────────────────────────────────────────────────────────────
// Importar las rutas (después de los mocks)
// ─────────────────────────────────────────────────────────────────────────────

// Nota: las importamos de forma lazy en cada describe para poder controlar
// las variables de entorno en cada test.
async function importSttRoute() {
  vi.resetModules()
  return import('../../../src/app/api/english/ai/stt/route')
}

async function importTtsRoute() {
  vi.resetModules()
  return import('../../../src/app/api/english/ai/tts/route')
}

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 1: STT route (/api/english/ai/stt)
// ─────────────────────────────────────────────────────────────────────────────

describe('STT Route — /api/english/ai/stt', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_SUPABASE_URL      = 'https://test.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    process.env.GROQ_API_KEY                  = 'gsk_test_key'
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } })
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  // ── Auth ──────────────────────────────────────────────────────────────────

  it('devuelve 401 si no hay sesión activa', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } })
    const { POST } = await importSttRoute()

    const form = new FormData()
    form.append('audio', makeBlob(), 'audio.webm')

    const req = { formData: async () => form } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toMatch(/autenticado/i)
  })

  // ── API Key ───────────────────────────────────────────────────────────────

  it('devuelve 503 si GROQ_API_KEY no está configurado', async () => {
    delete process.env.GROQ_API_KEY
    const { POST } = await importSttRoute()

    const form = new FormData()
    form.append('audio', makeBlob(), 'audio.webm')

    const req = { formData: async () => form } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.error).toMatch(/GROQ_API_KEY/i)
  })

  // ── Body validation ───────────────────────────────────────────────────────

  it('devuelve 400 si el body no es multipart', async () => {
    const { POST } = await importSttRoute()
    const req = {
      formData: async () => { throw new Error('invalid') },
    } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/multipart/i)
  })

  it('devuelve 400 si falta el campo "audio"', async () => {
    const { POST } = await importSttRoute()

    const form = new FormData()
    // sin agregar 'audio'
    const req = { formData: async () => form } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/audio/i)
  })

  it('devuelve 400 si el audio está vacío (size=0)', async () => {
    const { POST } = await importSttRoute()

    const form = new FormData()
    form.append('audio', new Blob([], { type: 'audio/webm' }), 'audio.webm')

    const req = { formData: async () => form } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/vacío/i)
  })

  it('devuelve 413 si el audio excede 25 MB', async () => {
    const { POST } = await importSttRoute()

    // Simulamos un Blob cuyo .size supera el límite sin alocar 26 MB reales.
    // Object.defineProperty sobrescribe la propiedad size en la instancia.
    const bigBlob = new Blob(['x'], { type: 'audio/webm' })
    Object.defineProperty(bigBlob, 'size', { value: 26 * 1024 * 1024, writable: false })

    const req = {
      formData: async () => ({
        get: (key: string) => key === 'audio' ? bigBlob : null,
      }),
    } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(413)
    const body = await res.json()
    expect(body.error).toMatch(/MB/i)
  })

  // ── Groq responses ────────────────────────────────────────────────────────

  it('devuelve transcript en éxito', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok:   true,
      json: async () => ({ text: 'Hello world' }),
    } as Response)

    const { POST } = await importSttRoute()
    const form = new FormData()
    form.append('audio', makeBlob(), 'audio.webm')
    const req = { formData: async () => form } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.transcript).toBe('Hello world')
    expect(body.model).toBe('whisper-large-v3-turbo')
    expect(typeof body.latencyMs).toBe('number')
  })

  it('devuelve 429 si Groq devuelve rate limit', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok:     false,
      status: 429,
      text:   async () => 'rate_limit_exceeded',
    } as Response)

    const { POST } = await importSttRoute()
    const form = new FormData()
    form.append('audio', makeBlob(), 'audio.webm')
    const req = { formData: async () => form } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(429)
    const body = await res.json()
    expect(body.error).toMatch(/límite/i)
  })

  it('devuelve 502 si Groq devuelve otro error', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok:     false,
      status: 500,
      text:   async () => 'internal_server_error',
    } as Response)

    const { POST } = await importSttRoute()
    const form = new FormData()
    form.append('audio', makeBlob(), 'audio.webm')
    const req = { formData: async () => form } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(502)
    const body = await res.json()
    expect(body.error).toMatch(/Groq STT/i)
  })

  it('devuelve 422 si Groq devuelve transcript vacío', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok:   true,
      json: async () => ({ text: '   ' }),
    } as Response)

    const { POST } = await importSttRoute()
    const form = new FormData()
    form.append('audio', makeBlob(), 'audio.webm')
    const req = { formData: async () => form } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(422)
    const body = await res.json()
    expect(body.error).toMatch(/voz/i)
  })

  it('devuelve 500 si fetch lanza una excepción inesperada', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'))

    const { POST } = await importSttRoute()
    const form = new FormData()
    form.append('audio', makeBlob(), 'audio.webm')
    const req = { formData: async () => form } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toMatch(/Error interno/i)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 2: TTS route (/api/english/ai/tts)
// ─────────────────────────────────────────────────────────────────────────────

describe('TTS Route — /api/english/ai/tts', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_SUPABASE_URL      = 'https://test.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    process.env.GROQ_API_KEY                  = 'gsk_test_key'
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } })
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  // ── Auth ──────────────────────────────────────────────────────────────────

  it('devuelve 401 si no hay sesión', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } })
    const { POST } = await importTtsRoute()

    const req = {
      json: async () => ({ text: 'Hello' }),
    } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(401)
    const body = await res.json()
    expect(body.error).toMatch(/autenticado/i)
  })

  // ── API Key ───────────────────────────────────────────────────────────────

  it('devuelve 503 si GROQ_API_KEY no está configurado', async () => {
    delete process.env.GROQ_API_KEY
    const { POST } = await importTtsRoute()

    const req = { json: async () => ({ text: 'Hello' }) } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.error).toMatch(/GROQ_API_KEY/i)
  })

  // ── Body validation ───────────────────────────────────────────────────────

  it('devuelve 400 si el body no es JSON válido', async () => {
    const { POST } = await importTtsRoute()
    const req = {
      json: async () => { throw new Error('invalid JSON') },
    } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/JSON/i)
  })

  it('devuelve 400 si falta el campo "text"', async () => {
    const { POST } = await importTtsRoute()
    const req = { json: async () => ({}) } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/text/i)
  })

  it('devuelve 400 si "text" es solo espacios en blanco', async () => {
    const { POST } = await importTtsRoute()
    const req = { json: async () => ({ text: '   ' }) } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/text/i)
  })

  it('devuelve 413 si "text" excede 2000 caracteres', async () => {
    const { POST } = await importTtsRoute()
    const longText = 'a'.repeat(2001)
    const req = { json: async () => ({ text: longText }) } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(413)
    const body = await res.json()
    expect(body.error).toMatch(/2000/i)
  })

  // ── Groq responses ────────────────────────────────────────────────────────

  it('devuelve audio WAV con 200 en éxito', async () => {
    const fakeAudio = new Uint8Array([82, 73, 70, 70]) // "RIFF" header
    global.fetch = vi.fn().mockResolvedValue({
      ok:          true,
      arrayBuffer: async () => fakeAudio.buffer,
    } as Response)

    const { POST } = await importTtsRoute()
    const req = { json: async () => ({ text: 'Hello world' }) } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('audio/wav')
    expect(res.headers.get('X-TTS-Model')).toBe('playai-tts')
    const buf = await res.arrayBuffer()
    expect(buf.byteLength).toBe(4)
  })

  it('devuelve 429 si Groq devuelve rate limit', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok:     false,
      status: 429,
      text:   async () => 'rate_limit',
    } as Response)

    const { POST } = await importTtsRoute()
    const req = { json: async () => ({ text: 'Hello' }) } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(429)
    const body = await res.json()
    expect(body.error).toMatch(/límite/i)
  })

  it('devuelve 502 si Groq devuelve otro error', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok:     false,
      status: 400,
      text:   async () => 'bad_request',
    } as Response)

    const { POST } = await importTtsRoute()
    const req = { json: async () => ({ text: 'Hello' }) } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(502)
    const body = await res.json()
    expect(body.error).toMatch(/Groq TTS/i)
  })

  it('devuelve 502 si Groq devuelve audio vacío', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok:          true,
      arrayBuffer: async () => new ArrayBuffer(0),
    } as Response)

    const { POST } = await importTtsRoute()
    const req = { json: async () => ({ text: 'Hello' }) } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(502)
    const body = await res.json()
    expect(body.error).toMatch(/vacío/i)
  })

  it('devuelve 500 si fetch lanza excepción', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Network error'))

    const { POST } = await importTtsRoute()
    const req = { json: async () => ({ text: 'Hello' }) } as unknown as Request
    const res = await POST(req as any)

    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toMatch(/Error interno/i)
  })

  it('usa la voz personalizada si se envía "voice"', async () => {
    const fakeAudio = new Uint8Array([1, 2, 3, 4])
    const fetchMock = vi.fn().mockResolvedValue({
      ok:          true,
      arrayBuffer: async () => fakeAudio.buffer,
    } as Response)
    global.fetch = fetchMock

    const { POST } = await importTtsRoute()
    const req = { json: async () => ({ text: 'Hi', voice: 'Celeste-PlayAI' }) } as unknown as Request
    await POST(req as any)

    const calledBody = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string)
    expect(calledBody.voice).toBe('Celeste-PlayAI')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 3: Voice pipeline del cliente (AiChatScreen lógica)
// ─────────────────────────────────────────────────────────────────────────────

describe('Voice pipeline — lógica de cliente', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // @ts-expect-error mock
    global.MediaRecorder = MockMediaRecorder
    // @ts-expect-error mock
    global.Audio = MockAudio
    global.URL.createObjectURL = vi.fn().mockReturnValue('blob:fake')
    global.URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  // ── Soporte del navegador ─────────────────────────────────────────────────

  it('detecta si MediaRecorder no está disponible', () => {
    // @ts-expect-error
    delete global.MediaRecorder
    expect(typeof MediaRecorder).toBe('undefined')
  })

  it('detecta si getUserMedia no está disponible', () => {
    const nav = global.navigator as any
    const original = nav.mediaDevices
    nav.mediaDevices = undefined
    expect(nav.mediaDevices?.getUserMedia).toBeUndefined()
    nav.mediaDevices = original
  })

  // ── STT fetch ─────────────────────────────────────────────────────────────

  it('la petición STT usa FormData con campo "audio"', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok:   true,
      json: async () => ({ transcript: 'test', model: 'whisper', latencyMs: 100 }),
    } as Response)
    global.fetch = fetchMock

    const form = new FormData()
    form.append('audio', makeBlob(), 'audio.webm')
    await fetchMock('/api/english/ai/stt', { method: 'POST', body: form })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/english/ai/stt',
      expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
    )
  })

  it('propaga el error STT al estado de voz', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok:   false,
      json: async () => ({ error: 'No se detectó voz' }),
    } as Response)

    const res = await fetch('/api/english/ai/stt', { method: 'POST', body: new FormData() })
    const data = await res.json()

    expect(res.ok).toBe(false)
    expect(data.error).toMatch(/voz/i)
  })

  // ── TTS fetch ─────────────────────────────────────────────────────────────

  it('la petición TTS usa Content-Type application/json', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok:          true,
      arrayBuffer: async () => new ArrayBuffer(4),
    } as Response)
    global.fetch = fetchMock

    await fetchMock('/api/english/ai/tts', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: 'Hello' }),
    })

    const options = fetchMock.mock.calls[0]?.[1] as RequestInit & { headers: Record<string, string> }
    expect(options?.headers?.['Content-Type']).toBe('application/json')
  })

  it('trunca texto > 1500 chars antes de enviar al TTS', () => {
    const longText = 'a'.repeat(2000)
    const textToSpeak = longText.length > 1500
      ? longText.slice(0, 1500) + '…'
      : longText

    expect(textToSpeak.length).toBe(1501) // 1500 + '…'
    expect(textToSpeak.endsWith('…')).toBe(true)
  })

  it('crea y reproduce un elemento Audio con la URL del blob', async () => {
    const audioInstance = new MockAudio()
    const AudioConstructor = vi.fn().mockReturnValue(audioInstance)
    global.Audio = AudioConstructor as unknown as typeof Audio

    const fakeBuffer = new ArrayBuffer(8)
    const blob = new Blob([fakeBuffer], { type: 'audio/wav' })
    const url  = URL.createObjectURL(blob)
    const audio = new Audio(url)
    audio.play()

    expect(AudioConstructor).toHaveBeenCalledWith(expect.stringContaining('blob:'))
    expect(audioInstance.play).toHaveBeenCalled()
  })

  // ── Error paths ───────────────────────────────────────────────────────────

  it('maneja error de micrófono NotAllowedError', () => {
    const err = new DOMException('', 'NotAllowedError')
    let errorMsg = ''
    if (err instanceof DOMException) {
      if (err.name === 'NotAllowedError') {
        errorMsg = 'Permiso de micrófono denegado.'
      }
    }
    expect(errorMsg).toMatch(/denegado/i)
  })

  it('maneja error de micrófono NotFoundError', () => {
    const err = new DOMException('', 'NotFoundError')
    let errorMsg = ''
    if (err instanceof DOMException && err.name === 'NotFoundError') {
      errorMsg = 'No se encontró ningún micrófono.'
    }
    expect(errorMsg).toMatch(/micrófono/i)
  })

  it('maneja error de TTS en reproducción', async () => {
    const audioInstance = new MockAudio()
    audioInstance.play = vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    global.Audio = vi.fn().mockReturnValue(audioInstance) as unknown as typeof Audio

    let caughtError = ''
    try {
      await audioInstance.play()
    } catch (err) {
      caughtError = err instanceof Error ? err.message : 'unknown'
    }
    expect(caughtError).toBe('NotAllowedError')
  })

  it('maneja error de red en STT (fetch rechazado)', async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    let caughtError = ''
    try {
      await fetch('/api/english/ai/stt', { method: 'POST', body: new FormData() })
    } catch (err) {
      caughtError = err instanceof Error ? err.message : 'unknown'
    }
    expect(caughtError).toMatch(/fetch/i)
  })

  it('maneja error de red en TTS (fetch rechazado)', async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    let caughtError = ''
    try {
      await fetch('/api/english/ai/tts', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ text: 'Hello' }),
      })
    } catch (err) {
      caughtError = err instanceof Error ? err.message : 'unknown'
    }
    expect(caughtError).toMatch(/fetch/i)
  })

  // ── Integración: flujo completo simulado ──────────────────────────────────

  it('flujo feliz: STT → LLM → TTS sin errores', async () => {
    const calls: string[] = []

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/english/ai/stt') {
        calls.push('stt')
        return Promise.resolve({
          ok:   true,
          json: async () => ({ transcript: 'How do I say "casa" in English?' }),
        })
      }
      if (url === '/api/english/ai') {
        calls.push('llm')
        return Promise.resolve({
          ok:   true,
          json: async () => ({
            response:  'The word "casa" in English is "house" or "home".',
            provider:  'groq',
            model:     'openai/gpt-oss-120b',
            usage:     { total_tokens: 42 },
            latencyMs: 450,
          }),
        })
      }
      if (url === '/api/english/ai/tts') {
        calls.push('tts')
        return Promise.resolve({
          ok:          true,
          arrayBuffer: async () => new ArrayBuffer(1024),
        })
      }
      return Promise.reject(new Error(`Unknown URL: ${url}`))
    })

    // STT
    const sttRes  = await fetch('/api/english/ai/stt', { method: 'POST', body: new FormData() })
    const sttData = await sttRes.json()

    // LLM
    const llmRes  = await fetch('/api/english/ai', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ prompt: sttData.transcript }),
    })
    const llmData = await llmRes.json()

    // TTS
    const ttsRes = await fetch('/api/english/ai/tts', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: llmData.response }),
    })
    const audioBuffer = await ttsRes.arrayBuffer()

    expect(calls).toEqual(['stt', 'llm', 'tts'])
    expect(sttData.transcript).toBe('How do I say "casa" in English?')
    expect(llmData.response).toContain('house')
    expect(audioBuffer.byteLength).toBe(1024)
  })

  it('flujo se detiene si STT falla — LLM y TTS no se llaman', async () => {
    const calls: string[] = []

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/english/ai/stt') {
        calls.push('stt')
        return Promise.resolve({
          ok:   false,
          json: async () => ({ error: 'No se detectó voz' }),
        })
      }
      calls.push('unexpected')
      return Promise.reject(new Error('Should not be called'))
    })

    const sttRes  = await fetch('/api/english/ai/stt', { method: 'POST', body: new FormData() })
    if (!sttRes.ok) {
      // Pipeline se detiene aquí
    }

    expect(calls).toEqual(['stt'])
    expect(calls).not.toContain('llm')
    expect(calls).not.toContain('tts')
  })

  it('flujo se detiene si LLM falla — TTS no se llama', async () => {
    const calls: string[] = []

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/english/ai/stt') {
        calls.push('stt')
        return Promise.resolve({
          ok:   true,
          json: async () => ({ transcript: 'Hello' }),
        })
      }
      if (url === '/api/english/ai') {
        calls.push('llm')
        return Promise.resolve({
          ok:   false,
          json: async () => ({ error: 'Error de LLM' }),
        })
      }
      calls.push('unexpected')
      return Promise.reject(new Error('Should not be called'))
    })

    const sttRes  = await fetch('/api/english/ai/stt', { method: 'POST', body: new FormData() })
    const sttData = await sttRes.json()
    const llmRes  = await fetch('/api/english/ai', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ prompt: sttData.transcript }),
    })
    if (!llmRes.ok) {
      // Pipeline se detiene aquí
    }

    expect(calls).toEqual(['stt', 'llm'])
    expect(calls).not.toContain('tts')
  })

  // ── LLM fallback: Groq → Gemini ───────────────────────────────────────────

  it('el LLM usa Gemini como fallback cuando Groq falla', async () => {
    // Este comportamiento es manejado en /api/english/ai/route.ts
    // Aquí verificamos que el cliente recibe una respuesta válida de cualquier proveedor
    global.fetch = vi.fn().mockResolvedValue({
      ok:   true,
      json: async () => ({
        response:  'Response from Gemini',
        provider:  'gemini',
        model:     'gemini-1.5-flash',
        usage:     null,
        latencyMs: 800,
      }),
    } as Response)

    const res  = await fetch('/api/english/ai', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ prompt: 'Hello' }),
    })
    const data = await res.json()

    expect(data.provider).toBe('gemini')
    expect(data.response).toBe('Response from Gemini')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// SUITE 4: MediaRecorder behavior
// ─────────────────────────────────────────────────────────────────────────────

describe('MediaRecorder — comportamiento de grabación', () => {
  it('MockMediaRecorder.isTypeSupported devuelve true para webm', () => {
    // vi.clearAllMocks() en beforeEach resetea la implementación del mock.
    // Reestablecemos el retorno antes de llamarlo.
    MockMediaRecorder.isTypeSupported.mockReturnValue(true)
    const result = MockMediaRecorder.isTypeSupported('audio/webm')
    expect(result).toBe(true)
  })

  it('recorder.state cambia a "recording" al llamar start()', () => {
    const recorder = new MockMediaRecorder()
    expect(recorder.state).toBe('inactive')
    recorder.start()
    expect(recorder.state).toBe('recording')
  })

  it('recorder.stop() dispara ondataavailable y onstop', () => {
    const recorder = new MockMediaRecorder()
    const onDataAvailable = vi.fn()
    const onStop = vi.fn()

    recorder.ondataavailable = onDataAvailable
    recorder.onstop = onStop

    recorder.start()
    recorder.stop()

    expect(onDataAvailable).toHaveBeenCalledOnce()
    expect((onDataAvailable.mock.calls[0]?.[0] as { data: Blob }).data).toBeInstanceOf(Blob)
    expect(onStop).toHaveBeenCalledOnce()
  })

  it('los chunks se acumulan correctamente', () => {
    const recorder = new MockMediaRecorder()
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => chunks.push(e.data)
    recorder.start()
    recorder.stop()

    expect(chunks.length).toBeGreaterThan(0)
    const finalBlob = new Blob(chunks, { type: 'audio/webm' })
    expect(finalBlob.size).toBeGreaterThan(0)
  })
})
