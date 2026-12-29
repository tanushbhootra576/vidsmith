import { useEffect, useState } from 'react'

/** Types out a string whenever `text` changes. Falls back to instant text when reduced motion is on. */
export function useTypedText(text: string, speed = 11) {
  const [state, setState] = useState(() => ({
    text,
    count: typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? text.length : 0,
  }))

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    let count = 0
    const id = window.setInterval(() => {
      count += 1
      setState({ text, count })
      if (count >= text.length) window.clearInterval(id)
    }, speed)
    return () => window.clearInterval(id)
  }, [text, speed])

  return state.text === text ? text.slice(0, state.count) : ''
}
