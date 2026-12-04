'use client'

import { useEffect, useRef } from 'react'

export interface Message {
  role: 'user' | 'assistant'
  content: string
}

interface TranscriptPanelProps {
  messages: Message[]
  isThinking?: boolean
  isStreaming?: boolean   // cursor parpadeante en último mensaje assistant
}

export function TranscriptPanel({ messages, isThinking = false, isStreaming = false }: TranscriptPanelProps) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isThinking, isStreaming])

  return (
    <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-gray-700">
      {messages.length === 0 && !isThinking && (
        <p className="text-center text-gray-600 text-sm mt-8 select-none">
          Pulsa el orbe y empieza a hablar en inglés
        </p>
      )}

      {messages.map((msg, i) => {
        const isLastAssistant = msg.role === 'assistant' && i === messages.length - 1
        const showCursor = isLastAssistant && isStreaming

        return (
          <div
            key={i}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            {msg.role === 'assistant' && (
              <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center text-xs mr-2 mt-1 flex-shrink-0">
                AI
              </div>
            )}

            <div
              className={`
                max-w-[78%] rounded-2xl px-3 py-2 text-sm leading-relaxed
                ${msg.role === 'user'
                  ? 'bg-indigo-600 text-white rounded-br-sm'
                  : 'bg-gray-800 text-gray-100 rounded-bl-sm'}
              `}
            >
              {msg.content}
              {showCursor && (
                <span className="inline-block w-[2px] h-[1em] bg-blue-400 ml-[2px] align-middle animate-blink" />
              )}
            </div>

            {msg.role === 'user' && (
              <div className="w-6 h-6 rounded-full bg-indigo-500 flex items-center justify-center text-xs ml-2 mt-1 flex-shrink-0">
                Tú
              </div>
            )}
          </div>
        )
      })}

      {/* Indicador de thinking (puntos) */}
      {isThinking && (
        <div className="flex justify-start">
          <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center text-xs mr-2 mt-1 flex-shrink-0">
            AI
          </div>
          <div className="bg-gray-800 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-yellow-400 animate-bounce [animation-delay:0ms]" />
            <span className="w-2 h-2 rounded-full bg-yellow-400 animate-bounce [animation-delay:150ms]" />
            <span className="w-2 h-2 rounded-full bg-yellow-400 animate-bounce [animation-delay:300ms]" />
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  )
}
