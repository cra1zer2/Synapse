/**
 * Feature Modal: Lesson Details
 * Sheet presenting full subject title, lesson topic, teacher, room, duration, and live countdown during active periods.
 * Refreshes remaining minutes every 15 seconds while mounted.
 */

'use client'

import { useState, useEffect } from 'react'
import { UserX } from 'lucide-react'
import { LessonItem } from '@/models/timetable.model'
import { AppDictionary, AppLanguage, pickText } from '@/config/dictionary.config'
import { parseLessonTimeRange, getCurrentTimeMinutes } from '@/utils/time.util'
import { cn } from '@/utils/cn.util'
import { UiSheet } from '@/components/ui/ui-sheet'

interface LessonDetailModalProps {
  lesson: LessonItem | null
  onClose: () => void
  isToday: boolean
  lang?: AppLanguage
  t: AppDictionary
}

export function LessonDetailModal({
  lesson,
  onClose,
  isToday,
  lang = 'pl',
  t
}: LessonDetailModalProps) {
  const [cached, setCached] = useState<LessonItem | null>(lesson)
  const [currentMinutes, setCurrentMinutes] = useState(getCurrentTimeMinutes)

  useEffect(() => {
    if (lesson) {
      setCached(lesson)
    }
  }, [lesson])

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentMinutes(getCurrentTimeMinutes())
    }, 15000)
    return () => clearInterval(interval)
  }, [])

  const activeData = lesson || cached
  const range = activeData
    ? parseLessonTimeRange(activeData.time)
    : { startMinutes: 0, endMinutes: 0, isValid: false }
  const isActive = Boolean(
    activeData &&
      isToday &&
      range.isValid &&
      currentMinutes >= range.startMinutes &&
      currentMinutes <= range.endMinutes
  )
  const minutesLeft = isActive && range.isValid ? range.endMinutes - currentMinutes : null

  return (
    <UiSheet
      isOpen={Boolean(lesson)}
      onClose={onClose}
      title={activeData ? t.lessonNumberLabel(activeData.number) : t.lessonDetails}
      closeLabel={t.closeLabel}
      maxWidthClass="md:max-w-[380px]"
    >
      {activeData && (
        <div className="flex flex-col gap-3.5">
          <div className="px-1 flex flex-col gap-1">
            {activeData.isSubstitution && (
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--ios-secondary)]">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--ios-purple)] shrink-0" />
                <span>
                  {activeData.originalSubject
                    ? pickText(lang, {
                        pl: `Zastępstwo · zamiast: ${activeData.originalSubject}`,
                        en: `Substitution · instead of: ${activeData.originalSubject}`
                      })
                    : pickText(lang, { pl: 'Zastępstwo', en: 'Substitution' })}
                </span>
              </div>
            )}
            <h3 className="text-[20px] font-semibold text-[var(--ios-label)] tracking-[-0.35px] leading-snug break-words">
              {activeData.subject}
            </h3>
            <span className="text-[14px] font-normal text-[var(--ios-secondary)] tabular-nums">
              {activeData.time || activeData.flag || ''}
            </span>
          </div>

          {!activeData.isCancelled && !activeData.isSubstitution && activeData.teacherAbsent && (
            <div className="rounded-[18px] bg-[var(--ios-orange-subtle)] px-4 py-3 flex items-start gap-2.5 ios-tile">
              <UserX className="w-4 h-4 text-[var(--ios-orange)] shrink-0 mt-0.5" />
              <div className="min-w-0 flex flex-col gap-0.5">
                <span className="text-[12px] font-semibold text-[var(--ios-orange)]">
                  {pickText(lang, { pl: 'Nauczyciel nieobecny', en: 'Teacher absent' })}
                </span>
                {activeData.teacherAbsenceReason && (
                  <span className="text-[13px] text-[var(--ios-label)] leading-snug">
                    {activeData.teacherAbsenceReason}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="ios-well rounded-[20px] p-3.5 px-4 flex flex-col gap-1">
            <span className="text-[12px] font-medium text-[var(--ios-secondary)]">
              {t.lessonTopic}
            </span>
            <p className="text-[15px] font-normal text-[var(--ios-label)] leading-relaxed whitespace-pre-wrap select-text">
              {activeData.topic || t.noTopicRecorded}
            </p>
          </div>

          <div className="ios-well rounded-[20px] overflow-hidden divide-y divide-[var(--ios-separator)]">
            <div className="p-3 px-4 flex items-center justify-between gap-3 text-[14px]">
              <span className="text-[var(--ios-secondary)] shrink-0">{t.teacherLabel}</span>
              <div className="text-right min-w-0">
                <div className="text-[var(--ios-label)] font-medium break-words">
                  {activeData.teacher || t.notSpecified}
                </div>
                {activeData.isSubstitution && activeData.originalTeacher && (
                  <div className="text-[12px] text-[var(--ios-secondary)] mt-0.5 leading-snug">
                    {pickText(lang, {
                      pl: `za: ${activeData.originalTeacher}`,
                      en: `replaces: ${activeData.originalTeacher}`
                    })}
                  </div>
                )}
              </div>
            </div>

            {activeData.room && (
              <div className="p-3 px-4 flex items-center justify-between gap-3 text-[14px]">
                <span className="text-[var(--ios-secondary)] shrink-0">{t.roomLabel}</span>
                <div className="text-right tabular-nums">
                  <div
                    className={cn(
                      'font-semibold',
                      activeData.isSubstitution ? 'text-[var(--ios-purple)]' : 'text-[var(--ios-label)]'
                    )}
                  >
                    {activeData.room}
                  </div>
                  {activeData.isSubstitution && activeData.originalRoom && (
                    <div className="text-[12px] text-[var(--ios-secondary)] mt-0.5 leading-snug">
                      {pickText(lang, {
                        pl: `zamiast sali ${activeData.originalRoom}`,
                        en: `from room ${activeData.originalRoom}`
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeData.durationMinutes > 0 && (
              <div className="p-3 px-4 flex items-center justify-between text-[14px]">
                <span className="text-[var(--ios-secondary)]">{t.durationLabel}</span>
                <span className="text-[var(--ios-label)] font-medium tabular-nums">
                  {activeData.durationMinutes} min{' '}
                  {isActive && minutesLeft !== null
                    ? pickText(lang, {
                        pl: `(pozostało ${minutesLeft} min)`,
                        en: `(${minutesLeft} min left)`
                      })
                    : ''}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </UiSheet>
  )
}
