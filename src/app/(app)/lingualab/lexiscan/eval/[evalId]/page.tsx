'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'

interface Question {
  id:             string
  questionNumber: number
  questionType:   string
  questionText:   string
  options:        { label: string; value: string }[] | null
}

export default function LexiScanEvalPage() {
  const { evalId } = useParams<{ evalId: string }>()
  const router      = useRouter()

  const [questions,  setQuestions]  = useState<Question[]>([])
  const [current,    setCurrent]    = useState(0)
  const [answer,     setAnswer]     = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedback,   setFeedback]   = useState<{
    isCorrect: boolean
    grade: string
    feedback: string
    correctAnswer?: string
    isEvalComplete?: boolean
    answeredCount?: number
    totalQuestions?: number
  } | null>(null)
  const [loading,    setLoading]    = useState(true)
  const [score,      setScore]      = useState<{ correct: number; total: number } | null>(null)

  useEffect(() => {
    if (!evalId) return
    fetch(`/api/lingualab/lexiscan/eval/${evalId}/questions`)
      .then((r) => r.json())
      .then((d: { questions?: Question[] }) => {
        setQuestions(d.questions ?? [])
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [evalId])

  async function handleSubmit() {
    const q = questions[current]
    if (!q || !answer.trim()) return
    setSubmitting(true)

    try {
      const res  = await fetch(`/api/lingualab/lexiscan/eval/${evalId}/answer`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ questionId: q.id, studentAnswer: answer }),
      })
      const data = await res.json() as {
        isCorrect: boolean
        grade: string
        feedback: string
        correctAnswer?: string
        isEvalComplete?: boolean
        answeredCount?: number
        totalQuestions?: number
      }

      setFeedback(data)

      if (data.isEvalComplete) {
        const correct = questions.filter((_, i) => i < current).length + (data.isCorrect ? 1 : 0)
        setScore({ correct, total: questions.length })
      }
    } catch {
      setFeedback({
        isCorrect: false,
        grade:     'incorrect',
        feedback:  'Error al enviar respuesta. Intenta de nuevo.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  function handleNext() {
    setFeedback(null)
    setAnswer('')
    setCurrent((c) => c + 1)
  }

  // ── Loading ──────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-gray-400">Cargando evaluación…</p>
        </div>
      </div>
    )
  }

  if (questions.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center space-y-3">
          <span className="text-4xl">⚠️</span>
          <p className="text-sm text-red-400">No se encontraron preguntas para esta evaluación.</p>
          <button
            onClick={() => router.push('/lingualab/lexiscan' as never)}
            className="text-sm text-indigo-400 hover:text-indigo-300 underline"
          >
            Volver a LexiScan
          </button>
        </div>
      </div>
    )
  }

  // ── Evaluación completa ──────────────────────────────────────────
  if (score || (feedback?.isEvalComplete && current >= questions.length - 1)) {
    const correct = score?.correct ?? feedback?.answeredCount ?? 0
    const total   = score?.total   ?? questions.length
    const pct     = Math.round((correct / total) * 100)
    const emoji   = pct >= 80 ? '🎉' : pct >= 60 ? '👍' : '📚'

    return (
      <div className="max-w-lg mx-auto py-16 px-4 text-center space-y-6">
        <span className="text-6xl">{emoji}</span>
        <div>
          <h1 className="text-2xl font-bold text-white mb-1">¡Evaluación completada!</h1>
          <p className="text-gray-400 text-sm">Resultados de tu práctica de lectura</p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-8 space-y-4">
          <div className="text-5xl font-bold text-white">{pct}%</div>
          <div className="text-sm text-gray-400">
            {correct} correctas de {total} preguntas
          </div>
          <div className="w-full bg-gray-700 rounded-full h-2">
            <div
              className={`h-2 rounded-full transition-all ${
                pct >= 80 ? 'bg-green-500' : pct >= 60 ? 'bg-yellow-500' : 'bg-red-500'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-sm text-gray-300">
            {pct >= 80
              ? '¡Excelente trabajo! Tienes una comprensión sólida del texto.'
              : pct >= 60
              ? 'Buen trabajo. Sigue practicando para mejorar tu comprensión.'
              : 'Sigue practicando. La lectura regular mejora la comprensión.'}
          </p>
        </div>

        <div className="flex gap-3 justify-center">
          <button
            onClick={() => router.push('/lingualab/lexiscan' as never)}
            className="rounded-lg border border-border text-gray-300 hover:text-white px-5 py-2.5 text-sm transition-colors"
          >
            ← Volver a LexiScan
          </button>
          <button
            onClick={() => router.push('/lingualab/lexiscan/upload' as never)}
            className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 text-sm font-medium transition-colors"
          >
            Nueva lectura
          </button>
        </div>
      </div>
    )
  }

  // ── Pregunta actual ──────────────────────────────────────────────
  const q      = questions[current]
  const isLast = current >= questions.length - 1

  if (!q) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <p className="text-sm text-gray-400">Evaluación completada.</p>
      </div>
    )
  }

  const qTypeLabel: Record<string, string> = {
    multiple_choice: 'Selección múltiple',
    fill_blank:      'Completa la frase',
    translation:     'Traducción',
    open_ended:      'Respuesta abierta',
  }

  return (
    <div className="max-w-2xl mx-auto py-10 px-4">

      {/* Back link */}
      <button
        onClick={() => router.push('/lingualab/lexiscan' as never)}
        className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-300 mb-6 transition-colors"
      >
        ← LexiScan
      </button>

      {/* Progreso */}
      <div className="mb-6">
        <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 mb-1">
          <span>Pregunta {current + 1} de {questions.length}</span>
          <span className="text-indigo-400">{qTypeLabel[q.questionType] ?? q.questionType}</span>
        </div>
        <div className="w-full bg-gray-700 rounded-full h-1.5">
          <div
            className="bg-indigo-500 h-1.5 rounded-full transition-all"
            style={{ width: `${(current / questions.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Tarjeta de pregunta */}
      <div className="rounded-xl border border-border bg-surface p-6 mb-5">
        <p className="text-base font-medium text-white mb-5">
          {q.questionText}
        </p>

        {/* Selección múltiple */}
        {q.questionType === 'multiple_choice' && q.options && (
          <div className="space-y-2">
            {q.options.map((opt) => (
              <button
                key={opt.value}
                onClick={() => !feedback && setAnswer(opt.value)}
                disabled={!!feedback}
                className={`w-full text-left rounded-lg border px-4 py-3 text-sm transition-colors ${
                  answer === opt.value
                    ? 'border-indigo-500 bg-indigo-500/10 text-indigo-300'
                    : 'border-border text-gray-300 hover:border-indigo-400 hover:text-white'
                } disabled:cursor-default`}
              >
                <span className="font-semibold mr-2 text-gray-400">{opt.label}.</span>
                {opt.value}
              </button>
            ))}
          </div>
        )}

        {/* Input de texto */}
        {q.questionType !== 'multiple_choice' && (
          <input
            type="text"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !feedback && !submitting && handleSubmit()}
            disabled={!!feedback}
            placeholder={
              q.questionType === 'fill_blank'  ? 'Escribe la palabra que falta…' :
              q.questionType === 'translation' ? 'Escribe tu traducción…' :
              'Escribe tu respuesta…'
            }
            className="w-full rounded-lg border border-border bg-gray-800 text-white px-4 py-2.5 text-sm
                       placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500
                       disabled:opacity-60"
          />
        )}
      </div>

      {/* Feedback */}
      {feedback && (
        <div className={`rounded-xl px-5 py-4 mb-5 text-sm border ${
          feedback.isCorrect
            ? 'bg-green-500/10 border-green-500/30 text-green-300'
            : 'bg-red-500/10 border-red-500/30 text-red-300'
        }`}>
          <p className="font-semibold mb-1">
            {feedback.isCorrect ? '✅ Correcto' : '❌ Incorrecto'}
          </p>
          {!feedback.isCorrect && feedback.correctAnswer && (
            <p className="mb-1 text-gray-300">
              Respuesta correcta: <strong className="text-white">{feedback.correctAnswer}</strong>
            </p>
          )}
          <p className="text-gray-300">{feedback.feedback}</p>
        </div>
      )}

      {/* Acciones */}
      {!feedback ? (
        <button
          onClick={handleSubmit}
          disabled={!answer.trim() || submitting}
          className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50
                     text-white py-3 text-sm font-medium transition-colors flex items-center justify-center gap-2"
        >
          {submitting ? (
            <>
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              Calificando…
            </>
          ) : 'Responder'}
        </button>
      ) : feedback.isEvalComplete ? (
        <button
          onClick={() => {
            const correct = questions.filter((_, i) => i <= current).length
            setScore({ correct: feedback.answeredCount ?? correct, total: questions.length })
          }}
          className="w-full rounded-lg bg-green-600 hover:bg-green-700
                     text-white py-3 text-sm font-medium transition-colors"
        >
          Ver resultados →
        </button>
      ) : (
        <button
          onClick={isLast
            ? () => setScore({ correct: 0, total: questions.length })
            : handleNext
          }
          className="w-full rounded-lg bg-gray-700 hover:bg-gray-600
                     text-white py-3 text-sm font-medium transition-colors"
        >
          {isLast ? 'Ver resultados →' : 'Siguiente pregunta →'}
        </button>
      )}
    </div>
  )
}
