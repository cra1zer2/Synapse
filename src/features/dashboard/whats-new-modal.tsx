/**
 * Feature Modal: Mobile What's New Dialog (v0.5.0)
 * Centered iOS alert-style modal shown once on mobile devices to highlight key changes since v0.4.0.
 */

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, CheckCircle2, GraduationCap, Mail, PanelBottom } from 'lucide-react'
import { AppLanguage, pickText } from '@/config/dictionary.config'
import { cn } from '@/utils/cn.util'

export const WHATS_NEW_VERSION = '0.5.0'
export const WHATS_NEW_STORAGE_KEY = 'synapse_whats_new_seen_version'

interface WhatsNewModalProps {
  isOpen: boolean
  onClose: () => void
  lang: AppLanguage
}

export function WhatsNewModal({ isOpen, onClose, lang }: WhatsNewModalProps) {
  const [mounted, setMounted] = useState(false)
  const [isClosing, setIsClosing] = useState(false)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    setMounted(true)
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (isOpen) {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      setIsClosing(false)
    }
  }, [isOpen])

  const handleDismiss = useCallback(() => {
    if (isClosing) return
    setIsClosing(true)
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    closeTimerRef.current = setTimeout(() => {
      onClose()
    }, 220)
  }, [isClosing, onClose])

  if (!mounted || !isOpen) return null

  const items = [
    {
      icon: PanelBottom,
      title: pickText(lang, {
        pl: 'Dolny pasek jako domyślny',
        en: 'Bottom bar by default'
      }),
      desc: pickText(lang, {
        pl: 'Widżety nadal włączysz w Ustawienia → Ekran główny.',
        en: 'Widgets are still available in Settings → Home Screen.'
      })
    },
    {
      icon: CalendarDays,
      title: pickText(lang, {
        pl: 'Plan, terminy i zastępstwa',
        en: 'Schedule, deadlines & subs'
      }),
      desc: pickText(lang, {
        pl: 'Kalendarz połączono z Terminami, a zastępstwa pokazują co się zmieniło.',
        en: 'Calendar merged into Deadlines, and substitutions show original details.'
      })
    },
    {
      icon: GraduationCap,
      title: pickText(lang, {
        pl: 'Czytelniejsze oceny',
        en: 'Cleaner grades layout'
      }),
      desc: pickText(lang, {
        pl: 'Osobny blok ostatnich ocen, większe odstępy, bez górnej średniej.',
        en: 'Dedicated recent grades card, better spacing, no top GPA block.'
      })
    },
    {
      icon: Mail,
      title: pickText(lang, {
        pl: 'Wiadomości z Librus',
        en: 'Librus messages'
      }),
      desc: pickText(lang, {
        pl: 'Usuwanie i Odpowiedz na dole pisma, historia wątku i status odczytu.',
        en: 'Delete & Reply moved to the bottom bar, plus thread history and read status.'
      })
    },
    {
      icon: CheckCircle2,
      title: pickText(lang, {
        pl: 'Przedmioty zawodowe i „!”',
        en: 'Vocational subjects & “!”'
      }),
      desc: pickText(lang, {
        pl: 'Próg 75% ustawisz w Zaawansowanych, a braki „nb” oznacza wykrzyknik.',
        en: 'Set 75% subjects in Advanced settings; unexcused “nb” shows a red “!”.'
      })
    }
  ]

  return createPortal(
    <div
      className={cn(
        'fixed inset-0 z-[130] flex items-center justify-center p-4',
        isClosing ? 'ios-modal-backdrop-animate-out pointer-events-none' : 'ios-modal-backdrop-animate-in'
      )}
      role="dialog"
      aria-modal="true"
      aria-labelledby="whats-new-title"
    >
      <div className="fixed inset-0 bg-[var(--ios-subview-backdrop)] backdrop-blur-[10px]" />
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'relative z-10 w-full max-w-[360px] max-h-[82dvh] overflow-y-auto ios-glass-modal rounded-[34px] p-5 pt-6 flex flex-col gap-4 select-none',
          isClosing ? 'ios-modal-animate-out' : 'ios-modal-animate-in'
        )}
      >
        <div className="flex flex-col items-center text-center gap-1 px-2 shrink-0">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ios-blue)]">
            Synapse {WHATS_NEW_VERSION}
          </span>
          <h3
            id="whats-new-title"
            className="text-[21px] font-bold text-[var(--ios-label)] tracking-[-0.4px] leading-tight"
          >
            {pickText(lang, { pl: 'Co nowego', en: "What's new" })}
          </h3>
          <p className="text-[13px] font-normal text-[var(--ios-secondary)] leading-snug">
            {pickText(lang, {
              pl: 'Najważniejsze zmiany od 0.4.0',
              en: 'Key updates since 0.4.0'
            })}
          </p>
        </div>

        <div className="ios-well rounded-[22px] overflow-hidden divide-y divide-[var(--ios-separator)] text-left shrink-0">
          {items.map((item) => {
            const Icon = item.icon
            return (
              <div key={item.title} className="px-3.5 py-3.5 flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-[12px] bg-[var(--ios-blue-subtle)] text-[var(--ios-blue)] flex items-center justify-center shrink-0">
                  <Icon className="w-[19px] h-[19px]" strokeWidth={2} />
                </div>
                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <div className="text-[14px] font-semibold text-[var(--ios-label)] leading-snug tracking-[-0.15px]">
                    {item.title}
                  </div>
                  <p className="text-[12.5px] font-normal text-[var(--ios-secondary)] leading-snug">
                    {item.desc}
                  </p>
                </div>
              </div>
            )
          })}
        </div>

        <div className="pt-0.5 shrink-0">
          <button
            type="button"
            disabled={isClosing}
            onClick={handleDismiss}
            className="h-[48px] w-full px-4 rounded-full bg-[var(--ios-blue)] text-white shadow-[var(--ios-primary-pill-shadow)] text-[15px] font-semibold inline-flex items-center justify-center transition-transform duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.96] cursor-pointer disabled:cursor-default"
          >
            {pickText(lang, { pl: 'Rozumiem', en: 'Got it' })}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
