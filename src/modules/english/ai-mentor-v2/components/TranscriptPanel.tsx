'use client'

import { useEffect, useRef } from 'react'

export interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp: number
}

interface TranscriptPanelProps {
  messages: Message[]
  isThinking?: boolean
}

export function TranscriptPanel({ messages, isThinking }: TranscriptPanelProps) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isThinking])

  if (messages.length === 0 && !isThinking) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-600 text-sm">
        La conversación aparecerá aquí
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto space-y-3 px-2 py-4">
      {messages.map((msg) => (
        <div
          key={msg.id}
          className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
        >
          <div
            className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm leading-relaxed ${
              msg.role === 'user'
                ? 'bg-indigo-600/30 text-indigo-100 rounded-br-sm'
                : 'bg-gray-800/60 text-gray-100 rounded-bl-sm'
            }`}
          >
            {msg.text}
          </div>
        </div>
      ))}

      {isThinking && (
        <div className="flex justify-start">
          <div className="bg-gray-800/60 rounded-2xl rounded-bl-sm px-4 py-3">
            <div className="flex gap-1 items-center">
              <span className="w-2 h-2 rounded-full bg-yellow-400 animate-bounce [animation-delay:0ms]" />
              <span className="w-2 h-2 rounded-full bg-yellow-400 animate-bounce [animation-delay:150ms]" />
              <span className="w-2 h-2 rounded-full bg-yellow-400 animate-bounce [animation-delay:300ms]" />
            </div>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  )
}
