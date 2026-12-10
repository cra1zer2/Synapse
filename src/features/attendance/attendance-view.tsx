/**
 * Feature View: Subject Attendance Summary Screen
 * Shows overall attendance metrics, quick excuse shortcuts (when permitted), live status entrypoint, and subject rows.
 * Reconciles pending local justifications safely inside `useEffect` rather than during render.
 */

'use client'

import { useMemo, useState, useEffect } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { AttendanceResult, SubjectAttendance } from '@/models/attendance.model'
import { AppDictionary, AppLanguage, pickText } from '@/config/dictionary.config'
import { formatSubjectName } from '@/utils/text.util'
import { UiListSection, UiCell } from '@/components/ui/ui-list'
import { UiCard } from '@/components/ui/ui-controls'
import { UiEmptyState } from '@/components/ui/ui-empty-state'
import {
  PendingJustificationRecord,
  reconcilePendingJustifications,
  isLessonJustificationPending
} from '@/utils/justification.util'
import { cn } from '@/utils/cn.util'

interface AttendanceViewProps {
  attendanceData: AttendanceResult
  showFullSubjectNames?: boolean
  vocationalSubjects?: string[]
  isStudent?: boolean
  canSubmitExcuse?: boolean
  onSelectSubject: (sub: SubjectAttendance) => void
  onOpenManualExcuse?: () => void
  onOpenQuickNb?: () => void
  onOpenLiveJustifications?: () => void
  lang?: AppLanguage
  t: AppDictionary
}

export function AttendanceView({
  attendanceData,
  showFullSubjectNames = false,
  vocationalSubjects = [],
  isStudent = false,
  canSubmitExcuse,
  onSelectSubject,
  onOpenManualExcuse,
  onOpenQuickNb,
  onOpenLiveJustifications,
  lang = 'pl',
  t
}: AttendanceViewProps) {
  const allowExcuse = canSubmitExcuse !== undefined ? canSubmitExcuse : !isStudent
  const isDanger = attendanceData.overallStatus === 'danger'
  const isWarning = attendanceData.overallStatus === 'warning'
  const [pendingList, setPendingList] = useState<PendingJustificationRecord[]>([])

  useEffect(() => {
    setPendingList(reconcilePendingJustifications(attendanceData.subjects))
  }, [attendanceData.subjects])

  const statusColor = isDanger
    ? 'text-[var(--ios-red)]'
    : isWarning
      ? 'text-[var(--ios-orange)]'
      : 'text-[var(--ios-label)]'

  const barBg = isDanger
    ? 'bg-[var(--ios-red)]'
    : isWarning
      ? 'bg-[var(--ios-orange)]'
      : 'bg-[var(--ios-green)]'

  const vocationalSet = useMemo(
    () => new Set(vocationalSubjects.map((s) => s.trim().toLowerCase()).filter(Boolean)),
    [vocationalSubjects]
  )

  const sortedSubjects = useMemo(() => {
    return [...attendanceData.subjects].sort((a, b) => {
      if (a.unexcusedCount > 0 && b.unexcusedCount === 0) return -1
      if (b.unexcusedCount > 0 && a.unexcusedCount === 0) return 1
      if (a.percentage !== b.percentage) return a.percentage - b.percentage
      if (a.absentLessons > 0 && b.absentLessons === 0) return -1
      if (b.absentLessons > 0 && a.absentLessons === 0) return 1
      return a.subject.localeCompare(b.subject)
    })
  }, [attendanceData.subjects])

  const { vocationalList, regularList } = useMemo(() => {
    if (vocationalSet.size === 0) {
      return { vocationalList: [] as SubjectAttendance[], regularList: sortedSubjects }
    }
    const voc: SubjectAttendance[] = []
    const reg: SubjectAttendance[] = []
    for (const sub of sortedSubjects) {
      if (vocationalSet.has(sub.subject.trim().toLowerCase())) {
        voc.push(sub)
      } else {
        reg.push(sub)
      }
    }
    return { vocationalList: voc, regularList: reg }
  }, [sortedSubjects, vocationalSet])

  const renderSubjectCell = (sub: SubjectAttendance, isVocational: boolean) => {
    const formattedTitle = formatSubjectName(sub.subject, showFullSubjectNames)
    const activeUnexcusedCount = sub.absences.filter((a) => {
      const aIso = a.date.includes('.') ? a.date.split('.').reverse().join('-') : a.date
      return a.isUnexcused && !isLessonJustificationPending(pendingList, aIso, a.date, a.lessonNumber)
    }).length

    const isBelowThreshold = sub.percentage < (isVocational ? 75.0 : 50.0)

    return (
      <UiCell
        key={sub.subject}
        onClick={() => onSelectSubject(sub)}
        chevron={true}
        size="tall"
        title={
          <div className="flex items-center gap-1.5 min-w-0">
            {activeUnexcusedCount > 0 && (
              <span
                className="text-[15px] font-bold text-[var(--ios-red)] leading-none shrink-0"
                aria-label={`${activeUnexcusedCount} nb`}
              >
                !
              </span>
            )}
            <span className="text-[15px] font-medium leading-snug tracking-[-0.2px] truncate text-[var(--ios-label)]">
              {formattedTitle}
            </span>
          </div>
        }
        subtitle={t.missedLessonsCount(sub.absentLessons) + ' ' + t.ofScheduled(sub.totalLessons)}
        trailing={
          <span
            className={cn(
              'text-[16px] tabular-nums tracking-[-0.2px]',
              isBelowThreshold ? 'text-[var(--ios-red)] font-semibold' : 'text-[var(--ios-label)] font-medium'
            )}
          >
            {sub.percentage}%
          </span>
        }
      />
    )
  }

  const nbCount = useMemo(() => {
    return attendanceData.unexcusedAbsences.filter((abs) => {
      const iso = abs.date.includes('.') ? abs.date.split('.').reverse().join('-') : abs.date
      return !isLessonJustificationPending(pendingList, iso, abs.date, abs.lessonNumber)
    }).length
  }, [attendanceData.unexcusedAbsences, pendingList])

  return (
    <div className="w-full flex flex-col gap-3.5 pb-12">
      <UiCard className="p-4 flex flex-col gap-2.5 select-none">
        <div className="flex items-end justify-between">
          <div className="flex flex-col">
            <p className="text-[12px] font-normal text-[var(--ios-secondary)] tracking-[-0.1px] leading-tight">
              {t.attendanceRate}
            </p>
            <h2 className={cn('text-[34px] font-semibold tracking-[-0.8px] leading-none mt-1 tabular-nums', statusColor)}>
              {attendanceData.overallPercentage}%
            </h2>
          </div>

          <div className="text-right">
            <span className="text-[13px] font-normal text-[var(--ios-secondary)] tracking-[-0.1px] tabular-nums">
              {attendanceData.totalAbsent} / {attendanceData.totalScheduled}{' '}
              {pickText(lang, { pl: 'opuszczonych', en: 'missed' })}
            </span>
          </div>
        </div>

        <div className="w-full bg-[var(--ios-element)] shadow-[var(--ios-segmented-track-shadow)] h-[6px] rounded-full overflow-hidden">
          <div
            className={cn('h-full rounded-full ios-progress-fill transition-[width] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]', barBg)}
            style={{ width: Math.min(Math.max(attendanceData.overallPercentage, 0), 100) + '%' }}
          />
        </div>
      </UiCard>

      {allowExcuse && (
        <div className="flex flex-col gap-3 select-none">
          <div className="grid grid-cols-2 gap-3">
            <UiCard
              onClick={onOpenManualExcuse}
              className="p-4 flex flex-col justify-between min-h-[92px] hover:bg-[var(--ios-row-hover)]"
            >
              <div className="flex items-center justify-between">
                <span className="w-8 h-8 rounded-[9px] bg-[var(--ios-element)] text-[var(--ios-blue)] flex items-center justify-center">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                    <path d="m15 5 4 4" />
                  </svg>
                </span>
                <svg width="16" height="16" className="w-4 h-4 text-[var(--ios-tertiary)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </div>
              <div className="mt-3">
                <h4 className="text-[15px] font-medium text-[var(--ios-label)] tracking-[-0.2px] leading-snug">
                  {pickText(lang, { pl: 'Ręczne', en: 'Manual' })}
                </h4>
                <p className="text-[12px] font-normal text-[var(--ios-secondary)] tracking-[-0.1px] leading-[16px] mt-0.5">
                  {pickText(lang, { pl: 'Zakres lub godziny', en: 'Date range or hours' })}
                </p>
              </div>
            </UiCard>

            <UiCard
              onClick={onOpenQuickNb}
              className="p-4 flex flex-col justify-between min-h-[92px] hover:bg-[var(--ios-row-hover)]"
            >
              <div className="flex items-center justify-between">
                <span className="w-8 h-8 rounded-[9px] bg-[var(--ios-element)] text-[var(--ios-label)] flex items-center justify-center">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </span>
                <span
                  className={cn(
                    'text-[12px] font-semibold px-2 py-0.5 rounded-full tabular-nums',
                    nbCount > 0
                      ? 'bg-[var(--ios-red-subtle)] text-[var(--ios-red)]'
                      : 'bg-[var(--ios-element)] text-[var(--ios-secondary)]'
                  )}
                >
                  {nbCount} nb
                </span>
              </div>
              <div className="mt-3">
                <h4 className="text-[15px] font-medium text-[var(--ios-label)] tracking-[-0.2px] leading-snug">
                  {pickText(lang, { pl: 'Zaległe nb', en: 'Unexcused nb' })}
                </h4>
                <p className="text-[12px] font-normal text-[var(--ios-secondary)] tracking-[-0.1px] leading-[16px] mt-0.5 truncate">
                  {nbCount > 0
                    ? pickText(lang, { pl: 'Szybkie usprawiedliwienie', en: 'Quick justification' })
                    : pickText(lang, { pl: 'Wszystko usprawiedliwione', en: 'All excused' })}
                </p>
              </div>
            </UiCard>
          </div>

          <UiCard
            onClick={onOpenLiveJustifications}
            className="p-3.5 px-4 flex items-center justify-between gap-3 hover:bg-[var(--ios-row-hover)]"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <span className="w-8 h-8 rounded-[10px] ios-element-pill text-[var(--ios-secondary)] flex items-center justify-center shrink-0">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
              </span>

              <div className="flex flex-col min-w-0 flex-1">
                <h4 className="text-[15px] font-medium text-[var(--ios-label)] tracking-[-0.2px] leading-snug truncate">
                  {pickText(lang, { pl: 'Statusy usprawiedliwień', en: 'Justification statuses' })}
                </h4>
                <p className="text-[12px] font-normal text-[var(--ios-secondary)] tracking-[-0.1px] leading-[16px] mt-0.5 truncate">
                  {pickText(lang, { pl: 'Wysłane, przyjęte i odrzucone', en: 'Sent, accepted and rejected' })}
                </p>
              </div>
            </div>

            <svg width="16" height="16" className="w-4 h-4 text-[var(--ios-tertiary)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </UiCard>
        </div>
      )}

      {sortedSubjects.length > 0 ? (
        vocationalList.length > 0 ? (
          <>
            <UiListSection
              header={pickText(lang, {
                pl: 'Przedmioty zawodowe (próg 75%)',
                en: 'Vocational subjects (75% threshold)'
              })}
            >
              {vocationalList.map((sub) => renderSubjectCell(sub, true))}
            </UiListSection>
            {regularList.length > 0 && (
              <UiListSection
                header={pickText(lang, {
                  pl: 'Pozostałe przedmioty',
                  en: 'Other subjects'
                })}
              >
                {regularList.map((sub) => renderSubjectCell(sub, false))}
              </UiListSection>
            )}
          </>
        ) : (
          <UiListSection header={t.subjectsSection}>
            {regularList.map((sub) => renderSubjectCell(sub, false))}
          </UiListSection>
        )
      ) : (
        <UiListSection header={t.subjectsSection}>
          <UiEmptyState
            compact
            iconTone="green"
            icon={<CheckCircle2 className="w-[20px] h-[20px]" strokeWidth={1.9} />}
            title={t.noAbsencesRecorded}
          />
        </UiListSection>
      )}
    </div>
  )
}
