'use client'
import { useEffect, useRef, useState } from 'react'

/**
 * Two-phase fade-out (130ms) -> swap -> fade-in (220ms) transition for sub-tabs,
 * matching the primary bottom tab bar transition rhythm.
 */
export function useSubtabTransition<T>(target: T) {
  const [displayed, setDisplayed] = useState<T>(target)
  const [phase, setPhase] = useState<'idle' | 'out' | 'in'>('idle')
  const outTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const displayedRef = useRef<T>(target)

  useEffect(() => {
    if (Object.is(target, displayedRef.current)) return
    if (outTimerRef.current) clearTimeout(outTimerRef.current)
    if (inTimerRef.current) clearTimeout(inTimerRef.current)
    setPhase('out')
    outTimerRef.current = setTimeout(() => {
      displayedRef.current = target
      setDisplayed(target)
      setPhase('in')
      inTimerRef.current = setTimeout(() => {
        setPhase('idle')
      }, 230)
    }, 130)
  }, [target])

  useEffect(() => {
    return () => {
      if (outTimerRef.current) clearTimeout(outTimerRef.current)
      if (inTimerRef.current) clearTimeout(inTimerRef.current)
    }
  }, [])

  const transitionClass =
    phase === 'out'
      ? 'ios-tab-fade-out pointer-events-none'
      : phase === 'in'
        ? 'ios-tab-reveal'
        : ''

  return { displayed, transitionClass }
}
