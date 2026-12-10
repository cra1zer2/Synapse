/**
 * Feature View: Weekly Timetable Screen
 * Full interactive week switcher, day selector strip, daily calendar banners, and live lesson list.
 * Supports arbitrary target languages via `getDayAbbr` and `pickText`.
 */

'use client'

import { useRef, useState, useEffect, useMemo, Fragment } from 'react'
import { Calendar, ChevronDown, UserX } from 'lucide-react'
import { SmartTimetableResult, DaySchedule, LessonItem, TimetableEvent } from '@/models/timetable.model'
import { AppDictionary, AppLanguage, pickText } from '@/config/dictionary.config'
import { formatSubjectName } from '@/utils/text.util'
import {
  getEventCategoryStyle,
  getEventPrimaryTitle,
  resolveEventBadgeLabel
} from '@/utils/badge.util'
import { UiBreakDivider, UiCard } from '@/components/ui/ui-controls'
import { UiEmptyState } from '@/components/ui/ui-empty-state'
import { UiSpinner } from '@/components/ui/ui-spinner'
import { getDayAbbr, computeLiveWeekDays, getTodayIsoString, getSchoolWeekMondayIso, getSchoolDayName } from '@/utils/date.util'
import {
  parseLessonTimeRange,
  getCurrentTimeMinutes,
  calculateBreakDuration,
  getBreakRemainingMinutes
} from '@/utils/time.util'
import { cn } from '@/utils/cn.util'
import { useSubtabTransition } from '@/hooks/subtab-transition.hook'
import {
  formatTeacherAbsenceSpan,
  getTeacherAbsencesForDate
} from '@/utils/teacher-absence.util'

interface ScheduleViewProps {
  timetableData?: SmartTimetableResult | null
  selectedDay: string
  onSelectDay: (day: string) => void
  onSelectLesson: (lesson: LessonItem) => void
  onSelectEvent?: (event: TimetableEvent) => void
  currentWeekPivot: string
  onShiftWeek: (deltaDays: number) => void
  onSelectDate?: (dateIso: string) => void
  isLoadingWeek?: boolean
  showFullSubjectNames?: boolean
  showHomeworks?: boolean
  hideDayEvents?: boolean
  disableAutoScroll?: boolean
  lang?: AppLanguage
  t: AppDictionary
}

function getFocusLessonIndex(lessons: LessonItem[], currentMinutes: number): number {
  if (!lessons || lessons.length === 0) return -1

  const valid = lessons
    .map((l, index) => ({ lesson: l, index, range: parseLessonTimeRange(l.time) }))
    .filter((item) => item.range.isValid && !item.lesson.isCancelled)

  if (valid.length === 0) return 0

  if (currentMinutes < valid[0].range.startMinutes) {
    return valid[0].index
  }

  for (let i = 0; i < valid.length; i++) {
    const curr = valid[i]
    const next = valid[i + 1]

    if (currentMinutes >= curr.range.startMinutes && currentMinutes <= curr.range.endMinutes) {
      return curr.index
    }

    if (next && currentMinutes > curr.range.endMinutes && currentMinutes < next.range.startMinutes) {
      return curr.index
    }
  }

  return valid[valid.length - 1].index
}

function hasDayIndicator(day?: DaySchedule): boolean {
  if (!day) return false

  const hasCancelled = day.lessons.some((l) => l.isCancelled)
  const hasHoliday = Boolean(day.events && day.events.some((e) => e.category === 'holiday'))
  const hasEventsOrExams = Boolean(day.events && day.events.length > 0)
  const hasSubstitution = day.lessons.some((l) => l.isSubstitution)
  const hasShortened = day.lessons.some((l) => l.isShortened)
  return hasCancelled || hasHoliday || hasEventsOrExams || hasSubstitution || hasShortened
}

function LessonSkeletonRow() {
  return (
    <div className="w-full bg-[var(--ios-card-solid)] rounded-[14px] p-3.5 flex items-center justify-between gap-3">
      <div className="flex-1 min-w-0 flex flex-col gap-1.5 justify-center py-0.5">
        <div className="w-20 h-[12px] rounded-full ios-skeleton" />
        <div className="w-44 h-[16px] rounded-full ios-skeleton" />
        <div className="w-28 h-[12px] rounded-full ios-skeleton" />
      </div>
      <div className="w-10 h-[16px] rounded-full ios-skeleton shrink-0" />
    </div>
  )
}

/* === Main Schedule Screen Component === */

export function ScheduleView({
  timetableData,
  selectedDay,
  onSelectDay,
  onSelectLesson,
  onSelectEvent,
  currentWeekPivot,
  onShiftWeek,
  onSelectDate,
  isLoadingWeek = false,
  showFullSubjectNames = false,
  showHomeworks = false,
  hideDayEvents = false,
  disableAutoScroll = false,
  lang = 'pl',
  t
}: ScheduleViewProps) {
  const isNonPolish = lang !== 'pl'
  const [currentMinutes, setCurrentMinutes] = useState(getCurrentTimeMinutes)
  const [cachedLessonCount, setCachedLessonCount] = useState<number>(6)
  const activeLessonRef = useRef<HTMLDivElement>(null)
  const dateInputRef = useRef<HTMLInputElement>(null)
  const hasAutoScrolledRef = useRef(false)
  const { displayed: displayedDay, transitionClass: dayTransitionClass } = useSubtabTransition(selectedDay)

  const currentDaySchedule: DaySchedule | undefined = timetableData?.schedule?.find(
    (d) => d.dayName === selectedDay
  )
  const displayedDaySchedule: DaySchedule | undefined = timetableData?.schedule?.find(
    (d) => d.dayName === displayedDay
  )

  const liveWeek = useMemo(() => computeLiveWeekDays(currentWeekPivot), [currentWeekPivot])

  const selectedDayIndex = useMemo(() => {
    const idx = liveWeek.days.findIndex((d) => d.dayName === selectedDay)
    return idx >= 0 ? idx : 0
  }, [liveWeek.days, selectedDay])

  const realTodayIso = useMemo(() => getTodayIsoString(), [])

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentMinutes(getCurrentTimeMinutes())
    }, 15000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (currentDaySchedule?.lessons && currentDaySchedule.lessons.length > 0) {
      setCachedLessonCount(currentDaySchedule.lessons.length)
    }
  }, [currentDaySchedule])

  const selectedIsoDate = liveWeek.days[selectedDayIndex]?.isoDate || currentWeekPivot
  const displayedIsoDate =
    liveWeek.days.find((d) => d.dayName === displayedDay)?.isoDate || selectedIsoDate

  const handleDaySelect = (dayName: string) => {
    if (dayName === selectedDay) return
    hasAutoScrolledRef.current = false
    onSelectDay(dayName)
  }

  const handleOpenDatePicker = () => {
    const input = dateInputRef.current
    if (!input) return
    try {
      if (typeof input.showPicker === 'function') {
        input.showPicker()
        return
      }
    } catch {
      // Fallback below for browsers where showPicker is unsupported or restricted
    }
    input.focus()
    input.click()
  }

  const handleDatePick = (isoDate: string) => {
    if (!isoDate) return
    const targetDayName = getSchoolDayName(isoDate)
    const targetWeekMonday = getSchoolWeekMondayIso(isoDate)

    if (targetWeekMonday !== currentWeekPivot && onSelectDate) {
      onSelectDate(targetWeekMonday)
    }
    handleDaySelect(targetDayName)
  }

  const focusIndex = useMemo(() => {
    if (!currentDaySchedule?.isToday || !currentDaySchedule.lessons) return -1
    return getFocusLessonIndex(currentDaySchedule.lessons, currentMinutes)
  }, [currentDaySchedule, currentMinutes])

  useEffect(() => {
    if (!disableAutoScroll && currentDaySchedule?.isToday && !hasAutoScrolledRef.current && activeLessonRef.current) {
      hasAutoScrolledRef.current = true
      const timer = setTimeout(() => {
        if (activeLessonRef.current) {
          activeLessonRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }, 200)
      return () => clearTimeout(timer)
    }
  }, [currentDaySchedule?.isToday, selectedDay, focusIndex])

  const getLessonLiveState = (lesson: LessonItem, dayIso: string, isToday: boolean): 'active' | 'passed' | 'upcoming' => {
    if (dayIso < realTodayIso) return 'passed'
    if (!isToday) return 'upcoming'
    const range = parseLessonTimeRange(lesson.time)
    if (!range.isValid) return 'upcoming'
    if (currentMinutes >= range.startMinutes && currentMinutes <= range.endMinutes) return 'active'
    if (currentMinutes > range.endMinutes) return 'passed'
    return 'upcoming'
  }

  const isBreakActive = (prevLesson: LessonItem, nextLesson: LessonItem, isToday: boolean): boolean => {
    if (!isToday) return false
    const r1 = parseLessonTimeRange(prevLesson.time)
    const r2 = parseLessonTimeRange(nextLesson.time)
    if (!r1.isValid || !r2.isValid) return false
    return currentMinutes > r1.endMinutes && currentMinutes < r2.startMinutes
  }

  const displayEvents = useMemo(() => {
    if (!displayedDaySchedule?.events) return []
    return displayedDaySchedule.events.filter((ev) => {
      if (!showHomeworks && ev.category === 'homework') return false
      const lower = (ev.title || '').toLowerCase()
      if (lower.includes('zastępstw') || lower.includes('zastepstw') || lower.includes('nieobecn')) {
        return false
      }
      return true
    })
  }, [displayedDaySchedule, showHomeworks])

  const dayLessons = displayedDaySchedule?.lessons || []
  const [showDayAbsences, setShowDayAbsences] = useState(false)
  const dayAbsences = useMemo(
    () => getTeacherAbsencesForDate(timetableData?.teacherAbsences, displayedIsoDate),
    [timetableData?.teacherAbsences, displayedIsoDate]
  )

  return (
    <section className="w-full flex flex-col gap-3 pb-12 select-none">
      <UiCard className="overflow-hidden">
        <div
          className={cn(
            'px-3 py-2 flex items-center justify-between',
            '[border-bottom-width:0.5px] border-b border-[var(--ios-separator)]'
          )}
        >
          <button
            type="button"
            onClick={() => onShiftWeek(-7)}
            className="w-[30px] h-[30px] rounded-full ios-element-pill text-[var(--ios-label)] flex items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer"
            aria-label={pickText(lang, { pl: 'Poprzedni tydzień', en: 'Previous week' })}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>

          <div className="flex items-center gap-1.5">
            <span className="text-[14px] font-semibold text-[var(--ios-label)] tracking-tight tabular-nums">
              {liveWeek.rangeLabel}
            </span>

            {isLoadingWeek ? (
              <div className="w-5 h-5 flex items-center justify-center">
                <UiSpinner size="small" className="text-[var(--ios-blue)]" />
              </div>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={handleOpenDatePicker}
                  aria-label={pickText(lang, { pl: 'Wybierz datę', en: 'Pick date' })}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--ios-secondary)] hover:text-[var(--ios-blue)] active:scale-90 transition-all cursor-pointer"
                >
                  <Calendar className="w-4 h-4 pointer-events-none" strokeWidth={2} />
                </button>
                <input
                  ref={dateInputRef}
                  type="date"
                  value={selectedIsoDate}
                  onChange={(e) => handleDatePick(e.target.value)}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="absolute inset-0 w-0 h-0 opacity-0 pointer-events-none"
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onShiftWeek(7)}
            className="w-[30px] h-[30px] rounded-full ios-element-pill text-[var(--ios-label)] flex items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer"
            aria-label={pickText(lang, { pl: 'Następny tydzień', en: 'Next week' })}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>

        <div className="px-1.5 py-1.5">
          {(() => {
            const selectedSlot = liveWeek.days[selectedDayIndex]
            const selectedSlotData = selectedSlot
              ? timetableData?.schedule?.find((d) => d.dayName === selectedSlot.dayName)
              : undefined
            const selectedIsToday = Boolean(
              selectedSlot && (selectedSlotData?.isToday || selectedSlot.isoDate === realTodayIso)
            )
            return (
              <div className="relative grid grid-cols-5 items-center">
                <div
                  className={cn(
                    'pointer-events-none absolute inset-y-0 left-0 w-1/5 px-1 transition-[transform,opacity] duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-transform',
                    selectedIsToday ? 'opacity-0' : 'opacity-100'
                  )}
                  style={{
                    transform: 'translate3d(' + selectedDayIndex * 100 + '%, 0, 0)'
                  }}
                >
                  <div className="w-full h-full rounded-[14px] bg-[var(--ios-element)] shadow-[var(--ios-tile-shadow)]" />
                </div>

                {liveWeek.days.map((daySlot) => {
                  const dayData = timetableData?.schedule?.find((d) => d.dayName === daySlot.dayName)
                  const isToday = Boolean(dayData?.isToday || daySlot.isoDate === realTodayIso)
                  const hasDot = hasDayIndicator(dayData)
                  const isSelected = selectedDay === daySlot.dayName

                  return (
                    <button
                      key={daySlot.dayName}
                      type="button"
                      onClick={() => handleDaySelect(daySlot.dayName)}
                      className="relative z-10 py-1.5 flex flex-col items-center justify-center select-none cursor-pointer gap-0.5 w-full active:scale-[0.94] transition-transform duration-150"
                    >
                      {isToday && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'pointer-events-none absolute inset-y-0 inset-x-1 rounded-[14px] bg-[var(--ios-blue)] transition-opacity duration-150',
                            isSelected ? 'opacity-100' : 'opacity-75'
                          )}
                        />
                      )}
                      <span
                        className={cn(
                          'relative z-10 text-[10.5px] uppercase font-semibold tracking-wide transition-colors duration-150',
                          isToday
                            ? 'text-white/85'
                            : isSelected
                              ? 'text-[var(--ios-label)]'
                              : 'text-[var(--ios-secondary)]'
                        )}
                      >
                        {getDayAbbr(daySlot.dayName, lang)}
                      </span>
                      <span
                        className={cn(
                          'relative z-10 text-[15px] leading-tight transition-colors duration-150 tabular-nums',
                          isToday
                            ? 'text-white font-bold'
                            : isSelected
                              ? 'text-[var(--ios-label)] font-bold'
                              : 'text-[var(--ios-label)] font-medium'
                        )}
                      >
                        {daySlot.dateNum}
                      </span>
                      <span
                        className={cn(
                          'relative z-10 w-1.5 h-1.5 rounded-full mt-0.5',
                          !hasDot
                            ? 'opacity-0'
                            : isToday
                              ? 'bg-white/90'
                              : 'bg-[var(--ios-blue)]'
                        )}
                      />
                    </button>
                  )
                })}
              </div>
            )
          })()}
        </div>
      </UiCard>

      <div className="flex flex-col gap-3 select-none">
        {isLoadingWeek ? (
          <div className="flex flex-col gap-2.5">
            {Array.from({ length: Math.min(Math.max(cachedLessonCount, 4), 7) }).map((_, i) => (
              <LessonSkeletonRow key={i} />
            ))}
          </div>
        ) : (
          <div className={cn('flex flex-col gap-3.5', dayTransitionClass)}>
            {!hideDayEvents && displayEvents.length > 0 && (
              <UiCard className="overflow-hidden flex flex-col divide-y divide-[var(--ios-separator)] rounded-[16px]">
                {displayEvents.map((ev, i) => {
                  const style = getEventCategoryStyle(ev.category, ev.eventType)
                  const badgeText = resolveEventBadgeLabel(ev, isNonPolish)
                  const isNeutralInfo = ev.category === 'info' && style.variant === 'blue'
                  const lessonInfo =
                    ev.lessonNumber !== undefined && ev.lessonNumber !== null
                      ? t.lessonNumberLabel(ev.lessonNumber) + ' • '
                      : ''
                  const displayTitle = getEventPrimaryTitle(ev, Boolean(showFullSubjectNames), isNonPolish)

                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => onSelectEvent?.(ev)}
                      className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 hover:bg-[var(--ios-row-hover)] active:bg-[var(--ios-row-active)] transition-colors duration-150 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className={cn(
                            'w-1.5 h-1.5 rounded-full shrink-0',
                            isNeutralInfo ? 'bg-[var(--ios-secondary)]' : style.dotClass
                          )}
                        />
                        <span
                          className="text-[12px] font-medium text-[var(--ios-secondary)] shrink-0 max-w-[40%] truncate"
                          title={badgeText}
                        >
                          {badgeText}
                        </span>
                        <p className="truncate text-[13.5px] text-[var(--ios-label)] font-medium leading-snug">
                          {lessonInfo + displayTitle}
                        </p>
                      </div>
                      <svg
                        className="w-4 h-4 text-[var(--ios-tertiary)] shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      >
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    </button>
                  )
                })}
              </UiCard>
            )}

            {dayAbsences.length > 0 && (
              <UiCard className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowDayAbsences((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left active:bg-[var(--ios-row-active)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-[var(--ios-orange-subtle)] text-[var(--ios-orange)] flex items-center justify-center shrink-0 ios-tile">
                      <UserX className="w-3.5 h-3.5" strokeWidth={2.2} />
                    </span>
                    <div className="min-w-0 flex flex-col">
                      <span className="text-[13px] font-semibold text-[var(--ios-label)] leading-tight">
                        {currentDaySchedule?.isToday
                          ? pickText(lang, {
                              pl: `Nieobecni dzisiaj (${dayAbsences.length})`,
                              en: `Absent today (${dayAbsences.length})`
                            })
                          : pickText(lang, {
                              pl: `Nieobecni nauczyciele (${dayAbsences.length})`,
                              en: `Absent teachers (${dayAbsences.length})`
                            })}
                      </span>
                      {!showDayAbsences && (
                        <span className="text-[11.5px] text-[var(--ios-secondary)] truncate">
                          {dayAbsences.map((a) => a.teacherName).join(', ')}
                        </span>
                      )}
                    </div>
                  </div>
                  <ChevronDown
                    className={cn(
                      'w-4 h-4 text-[var(--ios-tertiary)] shrink-0 transition-transform duration-200',
                      showDayAbsences && 'rotate-180'
                    )}
                  />
                </button>
                {showDayAbsences && (
                  <div className="[border-top-width:0.5px] border-t border-[var(--ios-separator)] divide-y divide-[var(--ios-separator)]">
                    {dayAbsences.map((abs) => (
                      <div key={abs.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0 flex flex-col">
                          <span className="text-[13px] font-medium text-[var(--ios-label)] truncate">
                            {abs.teacherName}
                          </span>
                          {abs.reason && (
                            <span className="text-[11.5px] text-[var(--ios-secondary)] truncate">
                              {abs.reason}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-[var(--ios-orange)] bg-[var(--ios-orange-subtle)] ios-tile px-2 py-0.5 rounded-full shrink-0 tabular-nums">
                          {formatTeacherAbsenceSpan(abs, lang, { includeDate: false })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </UiCard>
            )}

            {currentDaySchedule && dayLessons.length > 0 ? (
              <UiCard className={cn('overflow-hidden', '')}>
                {dayLessons.map((lesson, idx) => {
                  const nextLesson = dayLessons[idx + 1]
                  const isToday = Boolean(currentDaySchedule.isToday)
                  const liveState = getLessonLiveState(lesson, currentDaySchedule.isoDate, isToday)
                  const isFocusLesson = isToday && idx === focusIndex
                  const breakActive = nextLesson ? isBreakActive(lesson, nextLesson, isToday) : false
                  const breakMinutes = nextLesson ? calculateBreakDuration(lesson.time, nextLesson.time) : 0
                  const breakRemaining = nextLesson ? getBreakRemainingMinutes(nextLesson.time) : 0

                  const isCancelled = Boolean(lesson.isCancelled)
                  const isSub = Boolean(lesson.isSubstitution)
                  const displayTitle = formatSubjectName(lesson.subject, showFullSubjectNames)
                  const shouldShowCountdown = breakActive && breakRemaining > 0

                  return (
                    <Fragment key={lesson.number + '-' + lesson.subject + '-' + lesson.time + '-' + idx}>
                      <div ref={isFocusLesson ? activeLessonRef : null} className="w-full scroll-my-16">
                        <div
                          onClick={() => onSelectLesson(lesson)}
                          className={cn(
                            'w-full flex items-center justify-between gap-3 cursor-pointer select-none',
                            'p-3.5 px-4 transition-colors duration-150 hover:bg-[var(--ios-row-hover)] active:bg-[var(--ios-row-active)]',
                            isCancelled && 'opacity-45'
                          )}
                        >
                          <div className="flex-1 min-w-0 flex flex-col gap-0.5 justify-center">
                            <div className="flex items-center gap-1.5">
                              {liveState === 'active' && !isCancelled && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[var(--ios-blue)] shrink-0 animate-pulse" />
                              )}
                              <span
                                className={cn(
                                  'text-[12px] tracking-[-0.1px] leading-[16px] tabular-nums',
                                  isCancelled
                                    ? 'line-through text-[var(--ios-secondary)]'
                                    : liveState === 'active'
                                      ? 'text-[var(--ios-blue)] font-semibold'
                                      : 'text-[var(--ios-secondary)] font-normal'
                                )}
                              >
                                {lesson.time}
                              </span>
                              {lesson.number !== undefined && lesson.number !== null && (
                                <span className="text-[11px] font-medium tabular-nums text-[var(--ios-tertiary)]">
                                  #{lesson.number}
                                </span>
                              )}
                            </div>

                            <h4
                              className={cn(
                                'text-[15px] tracking-[-0.2px] leading-snug truncate',
                                isCancelled
                                  ? 'line-through text-[var(--ios-secondary)] font-medium'
                                  : liveState === 'active'
                                    ? 'text-[var(--ios-label)] font-semibold'
                                    : 'text-[var(--ios-label)] font-medium'
                              )}
                            >
                              {displayTitle}
                            </h4>

                            <p
                              className={cn(
                                'text-[12px] font-normal tracking-[-0.1px] leading-[16px] truncate text-[var(--ios-secondary)]',
                                isCancelled && 'line-through'
                              )}
                            >
                              {lesson.teacher || t.notSpecified}
                            </p>
                          </div>

                          <div className="shrink-0 flex items-center gap-2 self-center pr-1">
                            {!isCancelled && !isSub && lesson.teacherAbsent && (
                              <span className="text-[10.5px] font-semibold text-[var(--ios-orange)] bg-[var(--ios-orange-subtle)] ios-tile px-2 py-0.5 rounded-full whitespace-nowrap">
                                {pickText(lang, { pl: 'Nieobecny', en: 'Absent' })}
                              </span>
                            )}
                            {lesson.room ? (
                              <span
                                className={cn(
                                  'text-[12.5px] tracking-tight font-medium',
                                  isCancelled
                                    ? 'text-[var(--ios-secondary)] line-through'
                                    : isSub
                                      ? 'text-[var(--ios-purple)] font-semibold'
                                      : 'text-[var(--ios-label)]'
                                )}
                              >
                                {lesson.room}
                              </span>
                            ) : null}

                            {lesson.isShortened && !isCancelled && (
                              <span className="text-[11px] font-medium text-[var(--ios-orange)] bg-[var(--ios-orange-subtle)] ios-tile px-2.5 py-0.5 rounded-full whitespace-nowrap">
                                {lesson.durationMinutes} min
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {idx < dayLessons.length - 1 &&
                        (shouldShowCountdown ? (
                          <UiBreakDivider
                            label={t.breakWord}
                            minutes={breakMinutes}
                            isCountdown={true}
                            countdownText={t.breakCountdownLabel(breakRemaining)}
                          />
                        ) : (
                          <div className="h-[0.5px] bg-[var(--ios-separator)] mx-4" />
                        ))}
                    </Fragment>
                  )
                })}
              </UiCard>
            ) : (
              <UiEmptyState
                inCard
                iconTone="neutral"
                icon={<Calendar className="w-[22px] h-[22px]" strokeWidth={1.9} />}
                title={t.noLessonsDay}
              />
            )}
          </div>
        )}
      </div>
    </section>
  )
}
