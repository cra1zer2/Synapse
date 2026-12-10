/**
 * Service: Smart Timetable & Calendar
 * Fetches weekly schedules, lesson realizations, substitutions, and calendar exams/homework from Gateway v2.
 * Translates dynamic school text into the active target language via translation.service.ts.
 */

'use server'

import {
    LessonItem,
    DaySchedule,
    SmartTimetableResult,
    TimetableEvent,
    TeacherAbsenceItem
} from '@/models/timetable.model'
import { translateBatch, resolveTranslateTarget } from '@/services/translation.service'
import { fetchGatewayEndpoint } from '@/services/gateway.service'
import { parseLessonTimeRange } from '@/utils/time.util'
import { getTodayIsoString } from '@/utils/date.util'
import { doesAbsenceCoverLesson } from '@/utils/teacher-absence.util'

function calculateDuration(timeRange: string): { durationMinutes: number; isShortened: boolean } {
    const parsed = parseLessonTimeRange(timeRange)
    if (!parsed.isValid) {
        return { durationMinutes: 45, isShortened: false }
    }
    const duration = parsed.endMinutes - parsed.startMinutes
    return {
        durationMinutes: duration,
        isShortened: duration > 0 && duration !== 45
    }
}

function getWeekDates(pivotDate: Date): { monday: Date; friday: Date; weekDates: Record<string, { dateStr: string; isoStr: string }> } {
    const current = new Date(pivotDate.getFullYear(), pivotDate.getMonth(), pivotDate.getDate())
    const day = current.getDay()
    const diffToMonday = day === 0 ? -6 : 1 - day

    const monday = new Date(current)
    monday.setDate(current.getDate() + diffToMonday)

    const friday = new Date(monday)
    friday.setDate(monday.getDate() + 4)

    const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
    const weekDates: Record<string, { dateStr: string; isoStr: string }> = {}

    dayNames.forEach((name, idx) => {
        const d = new Date(monday)
        d.setDate(monday.getDate() + idx)
        const y = d.getFullYear()
        const m = String(d.getMonth() + 1).padStart(2, '0')
        const dayNum = String(d.getDate()).padStart(2, '0')
        weekDates[name] = {
            dateStr: dayNum + '.' + m + '.' + y,
            isoStr: y + '-' + m + '-' + dayNum
        }
    })

    return { monday, friday, weekDates }
}

function parseRawDayLessons(
    periodsRaw: any,
    userNames: Map<number, string>,
    classroomMap: Map<number, string>,
    dayRealized: Record<number, string>,
    dayIso?: string,
    dayAbsences?: TeacherAbsenceItem[]
): LessonItem[] {
    const dayLessons: LessonItem[] = []
    const periods = Array.isArray(periodsRaw) ? periodsRaw : (periodsRaw && typeof periodsRaw === 'object' ? Object.values(periodsRaw) : [])

    periods.forEach((period: any, pIdx: number) => {
        const slots = Array.isArray(period) ? period : (period && typeof period === 'object' ? [period] : [])
        slots.forEach((slot: any) => {
            if (!slot) return

            const subjectName = String(slot.Subject?.Name || slot.Subject?.Short || 'Zajęcia szkolne').trim()
            const newFirst = String(slot.Teacher?.FirstName || '').trim()
            const newLast = String(slot.Teacher?.LastName || '').trim()
            const newTeacher = [newFirst, newLast].filter(Boolean).join(' ')

            const isCancelled = Boolean(slot.IsCanceled)
            const isSubstitution = Boolean(slot.IsSubstitutionClass)

            let finalTeacherName = newTeacher
            let teacherAbsenceReason: string | undefined = undefined
            let originalSubject: string | undefined = undefined
            let originalTeacher: string | undefined = undefined
            let originalRoom: string | undefined = undefined

            const hourFrom = String(slot.HourFrom || '').trim()
            const hourTo = String(slot.HourTo || '').trim()
            const timeStr = hourFrom && hourTo ? hourFrom + ' - ' + hourTo : ''

            const lessonNum = Number(slot.LessonNo ?? (pIdx + 1))
            const { durationMinutes, isShortened } = calculateDuration(timeStr)

            const classroomId = slot.Classroom ? Number(slot.Classroom.Id) : undefined
            const resolvedRoom = (classroomId && classroomMap.get(classroomId)) || slot.Classroom?.Symbol || ''

            if (isSubstitution) {
                const orgSubjectRaw = String(slot.OrgSubject?.Name || slot.OrgSubject?.Short || '').trim()
                if (orgSubjectRaw && orgSubjectRaw !== subjectName) {
                    originalSubject = orgSubjectRaw
                }
                const orgTeacherId = slot.OrgTeacher?.Id ? Number(slot.OrgTeacher.Id) : undefined
                const orgTeacherJoined = [slot.OrgTeacher?.FirstName, slot.OrgTeacher?.LastName]
                    .filter(Boolean)
                    .join(' ')
                    .trim()
                const orgTeacherName =
                    (orgTeacherId && userNames.has(orgTeacherId) ? userNames.get(orgTeacherId) : undefined) ||
                    orgTeacherJoined ||
                    undefined

                finalTeacherName = newTeacher || orgTeacherName || ''
                if (orgTeacherName && newTeacher && newTeacher !== orgTeacherName) {
                    originalTeacher = orgTeacherName
                    teacherAbsenceReason = 'Zastępstwo za: ' + orgTeacherName
                } else {
                    teacherAbsenceReason = 'Zastępstwo'
                }

                const orgClassroomId = slot.OrgClassroom ? Number(slot.OrgClassroom.Id) : undefined
                const orgRoomRaw =
                    (orgClassroomId && classroomMap.get(orgClassroomId)) ||
                    String(slot.OrgClassroom?.Symbol || '').trim()
                if (orgRoomRaw && orgRoomRaw !== resolvedRoom) {
                    originalRoom = orgRoomRaw
                }
            }

            const realizedTopic = dayRealized[lessonNum] || ''

            const slotTeacherId = slot.Teacher?.Id ? Number(slot.Teacher.Id) : undefined
            let teacherAbsent = isCancelled
            if (!isCancelled && !isSubstitution && dayIso && dayAbsences && dayAbsences.length > 0) {
                const matchedAbsence = dayAbsences.find((abs) =>
                    doesAbsenceCoverLesson(abs, dayIso, timeStr, finalTeacherName, slotTeacherId)
                )
                if (matchedAbsence) {
                    teacherAbsent = true
                    if (!teacherAbsenceReason) {
                        const timeRange = matchedAbsence.timeFrom && matchedAbsence.timeTo
                            ? `${matchedAbsence.timeFrom.slice(0, 5)}–${matchedAbsence.timeTo.slice(0, 5)}`
                            : ''
                        const parts = [matchedAbsence.reason, timeRange].filter(Boolean)
                        teacherAbsenceReason = parts.length > 0 ? parts.join(' · ') : 'Nieobecność nauczyciela'
                    }
                }
            }

            dayLessons.push({
                number: lessonNum,
                subject: subjectName,
                teacher: finalTeacherName,
                room: resolvedRoom,
                time: timeStr,
                durationMinutes,
                isShortened,
                isCancelled,
                isSubstitution,
                originalSubject,
                originalTeacher,
                originalRoom,
                flag: isCancelled ? 'Odwołane' : isSubstitution ? 'Zastępstwo' : null,
                teacherAbsent,
                teacherAbsenceReason,
                topic: realizedTopic || undefined
            })
        })
    })

    dayLessons.sort((a, b) => a.number - b.number)
    return dayLessons
}

export async function fetchSmartTimetable(
    username: string,
    pass: string,
    translate: boolean | string = false,
    targetDateIso?: string
): Promise<{ success: boolean; data?: SmartTimetableResult; error?: string }> {
    const targetCode = resolveTranslateTarget(translate)
    try {
        let pivotDate: Date
        if (targetDateIso) {
            const p = targetDateIso.split('-').map(Number)
            pivotDate = new Date(p[0], p[1] - 1, p[2])
        } else {
            const tp = getTodayIsoString().split('-').map(Number)
            pivotDate = new Date(tp[0], tp[1] - 1, tp[2])
        }
        const { monday, friday, weekDates } = getWeekDates(pivotDate)

        const formatIso = (d: Date) => {
            const y = d.getFullYear()
            const m = String(d.getMonth() + 1).padStart(2, '0')
            const dayNum = String(d.getDate()).padStart(2, '0')
            return y + '-' + m + '-' + dayNum
        }

        const mondayIso = formatIso(monday)
        const fridayIso = formatIso(friday)
        const daysIso = Object.values(weekDates).map((w) => w.isoStr)

        const [gatewayTimetableRes, usersRes, meRes, subjectsRes, ...realizationsList] = await Promise.all([
            fetchGatewayEndpoint(username, pass, 'gateway/api/2.0/Timetables?weekStart=' + mondayIso).catch((err) => {
                console.error('[Timetable] API error:', err?.message || err)
                return null
            }),
            fetchGatewayEndpoint(username, pass, 'gateway/api/2.0/Users').catch(() => null),
            fetchGatewayEndpoint(username, pass, 'gateway/api/2.0/Me').catch(() => null),
            fetchGatewayEndpoint(username, pass, 'gateway/api/2.0/Subjects').catch(() => null),
            ...daysIso.map((iso) => {
                const timeoutPromise = new Promise<{ iso: string; data: null }>((resolve) =>
                    setTimeout(() => resolve({ iso, data: null }), 2500)
                )
                const fetchPromise = fetchGatewayEndpoint(username, pass, 'gateway/api/2.0/Realizations?date=' + iso)
                    .then((res) => ({ iso, data: res }))
                    .catch(() => ({ iso, data: null }))
                return Promise.race([fetchPromise, timeoutPromise])
            })
        ])

        if (!gatewayTimetableRes || typeof gatewayTimetableRes === 'string') {
            return { success: false, error: 'Nie udało się pobrać planu lekcji z serwera Librus' }
        }

        const userNames = new Map<number, string>()
        const rawUsers = Array.isArray(usersRes?.Users) ? usersRes.Users : []
        for (const u of rawUsers) {
            const uId = Number(u.Id)
            const first = String(u.FirstName || '').trim()
            const last = String(u.LastName || '').trim()
            const full = [first, last].filter(Boolean).join(' ')
            if (full) {
                userNames.set(uId, full)
            }
        }

        const subjectNames = new Map<number, string>()
        const rawSubjects = Array.isArray(subjectsRes?.Subjects) ? subjectsRes.Subjects : []
        for (const s of rawSubjects) {
            const sId = Number(s.Id)
            const name = String(s.Name || s.Short || '').trim()
            if (!isNaN(sId) && name) {
                subjectNames.set(sId, name)
            }
        }

        const topicsMap: Record<string, Record<number, string>> = {}
        for (const item of realizationsList) {
            if (!item || !item.iso) continue
            const list = Array.isArray(item.data?.Realizations) ? item.data.Realizations : []
            topicsMap[item.iso] = {}
            for (const r of list) {
                const lNum = Number(r.LessonNumber ?? r.LessonNo)
                if (!isNaN(lNum) && r.Topic) {
                    topicsMap[item.iso][lNum] = String(r.Topic).trim()
                }
            }
        }

        const classroomIds = new Set<number>()
        const rawWeekTimetable = (gatewayTimetableRes?.Timetable && typeof gatewayTimetableRes.Timetable === 'object') ? gatewayTimetableRes.Timetable : {}

        const collectClassroomsFromTimetable = (rawTable: any, isoList: string[]) => {
            for (const iso of isoList) {
                const periodsRaw = rawTable[iso]
                const periods = Array.isArray(periodsRaw) ? periodsRaw : (periodsRaw && typeof periodsRaw === 'object' ? Object.values(periodsRaw) : [])
                for (const period of periods) {
                    const slots = Array.isArray(period) ? period : (period && typeof period === 'object' ? [period] : [])
                    for (const slot of slots) {
                        if (!slot) continue
                        const sId = Number(slot.Subject?.Id)
                        const sName = String(slot.Subject?.Name || slot.Subject?.Short || '').trim()
                        if (sId && sName && !subjectNames.has(sId)) {
                            subjectNames.set(sId, sName)
                        }

                        const tId = Number(slot.Teacher?.Id)
                        const tFirst = String(slot.Teacher?.FirstName || '').trim()
                        const tLast = String(slot.Teacher?.LastName || '').trim()
                        const tFull = [tFirst, tLast].filter(Boolean).join(' ')
                        if (tId && tFull && !userNames.has(tId)) {
                            userNames.set(tId, tFull)
                        }

                        const cId = Number(slot.Classroom?.Id)
                        if (!isNaN(cId) && cId > 0) {
                            classroomIds.add(cId)
                        }
                        const orgCId = Number(slot.OrgClassroom?.Id)
                        if (!isNaN(orgCId) && orgCId > 0) {
                            classroomIds.add(orgCId)
                        }
                    }
                }
            }
        }

        collectClassroomsFromTimetable(rawWeekTimetable, daysIso)

        const todayIso = getTodayIsoString()
        let hasActiveFutureOrTodayInCurrentWeek = false
        for (const iso of daysIso) {
            if (iso < todayIso) continue
            const periodsRaw = rawWeekTimetable[iso]
            const periods = Array.isArray(periodsRaw) ? periodsRaw : (periodsRaw && typeof periodsRaw === 'object' ? Object.values(periodsRaw) : [])
            for (const period of periods) {
                const slots = Array.isArray(period) ? period : (period && typeof period === 'object' ? [period] : [])
                if (slots.some((s: any) => s && !s.IsCanceled)) {
                    if (iso > todayIso) {
                        hasActiveFutureOrTodayInCurrentWeek = true
                    }
                }
            }
        }

        let futureCandidateRaw: { dayName: string; dateStr: string; isoStr: string; periodsRaw: any } | null = null
        if (!hasActiveFutureOrTodayInCurrentWeek) {
            for (let weekOffset = 1; weekOffset <= 3; weekOffset++) {
                const nextPivot = new Date(monday)
                nextPivot.setDate(monday.getDate() + weekOffset * 7)
                const nextInfo = getWeekDates(nextPivot)
                const nextMondayIso = formatIso(nextInfo.monday)
                const nextRes = await fetchGatewayEndpoint(username, pass, 'gateway/api/2.0/Timetables?weekStart=' + nextMondayIso).catch(() => null)
                const nextTable = (nextRes?.Timetable && typeof nextRes.Timetable === 'object') ? nextRes.Timetable : null
                if (!nextTable) continue

                const nextIsos = Object.values(nextInfo.weekDates).map((w) => w.isoStr)
                collectClassroomsFromTimetable(nextTable, nextIsos)

                for (const dName of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) {
                    const slotInfo = nextInfo.weekDates[dName]
                    if (slotInfo.isoStr <= todayIso) continue
                    const pRaw = nextTable[slotInfo.isoStr]
                    const pArr = Array.isArray(pRaw) ? pRaw : (pRaw && typeof pRaw === 'object' ? Object.values(pRaw) : [])
                    const hasActive = pArr.some((period: any) => {
                        const slots = Array.isArray(period) ? period : (period && typeof period === 'object' ? [period] : [])
                        return slots.some((s: any) => s && !s.IsCanceled)
                    })
                    if (hasActive) {
                        futureCandidateRaw = {
                            dayName: dName,
                            dateStr: slotInfo.dateStr,
                            isoStr: slotInfo.isoStr,
                            periodsRaw: pRaw
                        }
                        break
                    }
                }
                if (futureCandidateRaw) break
            }
        }

        const classroomMap = new Map<number, string>()
        if (classroomIds.size > 0) {
            const idsList = Array.from(classroomIds).join(',')
            const classroomsRes = await fetchGatewayEndpoint(username, pass, 'gateway/api/2.0/Classrooms/' + idsList).catch(() => null)
            const rawClassrooms = Array.isArray(classroomsRes?.Classrooms)
                ? classroomsRes.Classrooms
                : (classroomsRes?.Classroom ? [classroomsRes.Classroom] : [])
            for (const c of rawClassrooms) {
                const id = Number(c.Id)
                const name = String(c.Symbol || c.Name || '').trim()
                if (!isNaN(id) && name) {
                    classroomMap.set(id, name)
                }
            }
        }

        const rawClassId = meRes?.Me?.Class?.Id ?? meRes?.data?.Me?.Class?.Id
        const classId = Number(rawClassId)
        const futureWindowDate = new Date(monday)
        futureWindowDate.setDate(monday.getDate() + 21)

        const calendarMonths: Array<{ month: number; year: number }> = [
            { month: monday.getMonth() + 1, year: monday.getFullYear() }
        ]
        const endMonth = futureWindowDate.getMonth() + 1
        const endYear = futureWindowDate.getFullYear()
        if (endMonth !== calendarMonths[0].month || endYear !== calendarMonths[0].year) {
            calendarMonths.push({ month: endMonth, year: endYear })
        }

        const calendarResponses = !isNaN(classId) && classId > 0
            ? await Promise.all(
                calendarMonths.map((cm) =>
                    fetchGatewayEndpoint(
                        username,
                        pass,
                        'gateway/api/2.0/Calendars/' + classId + '?month=' + cm.month + '&year=' + cm.year
                    ).catch(() => null)
                )
            )
            : []

        const homeworkIdSet = new Set<number>()
        const teacherFreeDayIdSet = new Set<number>()
        for (const calendarRes of calendarResponses) {
            const rawHomeWorks = Array.isArray(calendarRes?.Calendar?.HomeWorks) ? calendarRes.Calendar.HomeWorks : []
            for (const hw of rawHomeWorks) {
                const id = Number(hw?.Id)
                if (!isNaN(id) && id > 0) homeworkIdSet.add(id)
            }
            const rawTeacherFreeDays = Array.isArray(calendarRes?.Calendar?.TeacherFreeDays) ? calendarRes.Calendar.TeacherFreeDays : []
            for (const tfd of rawTeacherFreeDays) {
                const id = Number(tfd?.Id)
                if (!isNaN(id) && id > 0) teacherFreeDayIdSet.add(id)
            }
        }
        const homeworkIds = Array.from(homeworkIdSet)
        const teacherFreeDayIds = Array.from(teacherFreeDayIdSet)

        const teacherAbsences: TeacherAbsenceItem[] = []
        if (teacherFreeDayIds.length > 0) {
            const tfdChunks: number[][] = []
            for (let i = 0; i < teacherFreeDayIds.length; i += 25) {
                tfdChunks.push(teacherFreeDayIds.slice(i, i + 25))
            }
            const tfdResponses = await Promise.all(
                tfdChunks.map((chunk) =>
                    fetchGatewayEndpoint(username, pass, 'gateway/api/2.0/Calendars/TeacherFreeDays/' + chunk.join(',')).catch(() => null)
                )
            )
            const rawTfdItems = tfdResponses.flatMap((res) =>
                Array.isArray(res?.TeacherFreeDays) ? res.TeacherFreeDays : (res?.TeacherFreeDay ? [res.TeacherFreeDay] : [])
            )

            const missingTfdTeacherIds = new Set<number>()
            for (const tfd of rawTfdItems) {
                const tId = Number(tfd?.Teacher?.Id)
                if (tId && !userNames.has(tId)) missingTfdTeacherIds.add(tId)
            }
            if (missingTfdTeacherIds.size > 0) {
                const missingTfdUsersRes = await fetchGatewayEndpoint(
                    username,
                    pass,
                    'gateway/api/2.0/Users/' + Array.from(missingTfdTeacherIds).join(',')
                ).catch(() => null)
                const extraUsers = Array.isArray(missingTfdUsersRes?.Users)
                    ? missingTfdUsersRes.Users
                    : (missingTfdUsersRes?.User ? [missingTfdUsersRes.User] : [])
                for (const u of extraUsers) {
                    const uId = Number(u.Id)
                    const first = String(u.FirstName || '').trim()
                    const last = String(u.LastName || '').trim()
                    const full = [first, last].filter(Boolean).join(' ')
                    if (uId && full) userNames.set(uId, full)
                }
            }

            const seenTfd = new Set<string>()
            for (const tfd of rawTfdItems) {
                const dateFrom = String(tfd?.DateFrom || '').slice(0, 10)
                const dateTo = String(tfd?.DateTo || dateFrom).slice(0, 10)
                if (!dateFrom) continue
                const tId = tfd?.Teacher?.Id ? Number(tfd.Teacher.Id) : undefined
                const teacherName = (tId && userNames.get(tId)) || ''
                if (!teacherName) continue
                const timeFrom = tfd?.TimeFrom ? String(tfd.TimeFrom).slice(0, 5) : undefined
                const timeTo = tfd?.TimeTo ? String(tfd.TimeTo).slice(0, 5) : undefined
                const reason = String(tfd?.Name || '').trim() || undefined
                const dedupeKey = `${tId || teacherName}_${dateFrom}_${dateTo}_${timeFrom || ''}_${timeTo || ''}`
                if (seenTfd.has(dedupeKey)) continue
                seenTfd.add(dedupeKey)
                teacherAbsences.push({
                    id: tfd?.Id ?? dedupeKey,
                    teacherId: tId,
                    teacherName,
                    dateFrom,
                    dateTo,
                    timeFrom,
                    timeTo,
                    reason
                })
            }
            teacherAbsences.sort((a, b) => a.dateFrom.localeCompare(b.dateFrom) || a.teacherName.localeCompare(b.teacherName))
        }

        const eventsByDate: Record<string, TimetableEvent[]> = {}

        if (homeworkIds.length > 0) {
            const chunks: number[][] = []
            for (let i = 0; i < homeworkIds.length; i += 25) {
                chunks.push(homeworkIds.slice(i, i + 25))
            }
            const hwResponses = await Promise.all(
                chunks.map((chunk) =>
                    fetchGatewayEndpoint(username, pass, 'gateway/api/2.0/HomeWorks/' + chunk.join(',')).catch(() => null)
                )
            )
            const items = hwResponses.flatMap((res) => Array.isArray(res?.HomeWorks) ? res.HomeWorks : (res?.HomeWork ? [res.HomeWork] : []))

            const missingSubjectIds = new Set<number>()
            const missingUserIds = new Set<number>()
            const missingCategoryIds = new Set<number>()
            const categoryNames = new Map<number, string>()

            for (const hw of items) {
                const sId = Number(hw.Subject?.Id)
                if (sId && !subjectNames.has(sId)) missingSubjectIds.add(sId)
                const uId = Number(hw.CreatedBy?.Id)
                if (uId && !userNames.has(uId)) missingUserIds.add(uId)
                const cId = Number(hw.Category?.Id)
                if (cId) missingCategoryIds.add(cId)
            }

            if (missingCategoryIds.size > 0) {
                const catRes = await fetchGatewayEndpoint(
                    username,
                    pass,
                    'gateway/api/2.0/HomeWorks/Categories/' + Array.from(missingCategoryIds).join(',')
                ).catch(() => null)
                const extraCats = Array.isArray(catRes?.Categories) ? catRes.Categories : (catRes?.Category ? [catRes.Category] : [])
                for (const c of extraCats) {
                    const cId = Number(c.Id)
                    const name = String(c.Name || '').trim()
                    if (cId && name) categoryNames.set(cId, name)
                }
            }

            if (missingSubjectIds.size > 0) {
                const missingSubjRes = await fetchGatewayEndpoint(
                    username,
                    pass,
                    'gateway/api/2.0/Subjects/' + Array.from(missingSubjectIds).join(',')
                ).catch(() => null)
                const extraSubjs = Array.isArray(missingSubjRes?.Subjects) ? missingSubjRes.Subjects : (missingSubjRes?.Subject ? [missingSubjRes.Subject] : [])
                for (const s of extraSubjs) {
                    const sId = Number(s.Id)
                    const name = String(s.Name || s.Short || '').trim()
                    if (sId && name) subjectNames.set(sId, name)
                }
            }

            if (missingUserIds.size > 0) {
                const missingUserRes = await fetchGatewayEndpoint(
                    username,
                    pass,
                    'gateway/api/2.0/Users/' + Array.from(missingUserIds).join(',')
                ).catch(() => null)
                const extraUsers = Array.isArray(missingUserRes?.Users) ? missingUserRes.Users : (missingUserRes?.User ? [missingUserRes.User] : [])
                for (const u of extraUsers) {
                    const uId = Number(u.Id)
                    const first = String(u.FirstName || '').trim()
                    const last = String(u.LastName || '').trim()
                    const full = [first, last].filter(Boolean).join(' ')
                    if (uId && full) userNames.set(uId, full)
                }
            }

            for (const hw of items) {
                const hwDate = String(hw.Date || '').trim()
                if (!hwDate) continue
                if (!eventsByDate[hwDate]) {
                    eventsByDate[hwDate] = []
                }
                const catId = Number(hw.Category?.Id)
                let rawCategoryName = (catId && categoryNames.get(catId)) || (hw.Category?.Name ? String(hw.Category.Name).trim() : '')
                if (rawCategoryName.includes('/')) {
                    rawCategoryName = rawCategoryName.split('/')[0].trim()
                }

                const content = String(hw.Content || '').trim()
                const lowerContent = content.toLowerCase()
                const lowerCat = rawCategoryName.toLowerCase()

                let category: 'holiday' | 'exam' | 'quiz' | 'homework' | 'info' = 'info'
                let eventType = rawCategoryName || 'Wydarzenie'

                if (/sprawdzian|praca klasowa|test|diagnoz|egzamin/i.test(lowerCat) || /sprawdzian|praca klasowa|test|diagnoz|egzamin/i.test(lowerContent)) {
                    category = 'exam'
                    eventType = rawCategoryName || 'Sprawdzian'
                } else if (/kartkówk/i.test(lowerCat) || /kartkówk/i.test(lowerContent)) {
                    category = 'quiz'
                    eventType = rawCategoryName || 'Kartkówka'
                } else if (/wolny|święto|ferie|przerwa/i.test(lowerCat) || /wolny|święto|ferie|przerwa/i.test(lowerContent)) {
                    category = 'holiday'
                    eventType = rawCategoryName || 'Dzień wolny'
                } else if (/zadanie|praca domowa|projekt/i.test(lowerCat) || /zadanie|praca domowa|projekt/i.test(lowerContent)) {
                    category = 'homework'
                    eventType = rawCategoryName || 'Zadanie domowe'
                } else if (/konsultacj/i.test(lowerCat) || /konsultacj/i.test(lowerContent)) {
                    category = 'info'
                    eventType = rawCategoryName || 'Konsultacje'
                } else if (/zebrani|wywiadówk|spotkanie z rodzic/i.test(lowerCat) || /zebrani|wywiadówk|spotkanie z rodzic/i.test(lowerContent)) {
                    category = 'info'
                    eventType = rawCategoryName || 'Zebranie'
                }

                const sId = Number(hw.Subject?.Id)
                const resolvedSubject = (sId && subjectNames.get(sId)) || (hw.Subject?.Name ? String(hw.Subject.Name).trim() : '')

                const uId = Number(hw.CreatedBy?.Id)
                const resolvedTeacher = (uId && userNames.get(uId)) || (hw.CreatedBy ? ((hw.CreatedBy.FirstName || '') + ' ' + (hw.CreatedBy.LastName || '')).trim() : undefined)

                let timeStr: string | undefined = undefined
                if (hw.TimeFrom && hw.TimeTo) {
                    const from = String(hw.TimeFrom).slice(0, 5)
                    const to = String(hw.TimeTo).slice(0, 5)
                    if (from && to) {
                        timeStr = from + ' - ' + to
                    }
                }

                const lessonNum = hw.LessonNo != null && hw.LessonNo !== '' ? Number(hw.LessonNo) : undefined

                eventsByDate[hwDate].push({
                    id: hw.Id,
                    title: content,
                    date: hwDate.split('-').reverse().join('.'),
                    isoDate: hwDate,
                    isAbsence: false,
                    category,
                    eventType,
                    lessonNumber: lessonNum != null && !isNaN(lessonNum) ? lessonNum : undefined,
                    subjectName: resolvedSubject,
                    teacher: resolvedTeacher || undefined,
                    time: timeStr,
                    description: content
                })
            }
        }

        const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
        const schedule: DaySchedule[] = []

        dayNames.forEach((dName) => {
            const { dateStr, isoStr } = weekDates[dName]
            const dayRealized = topicsMap[isoStr] || {}
            const periodsRaw = rawWeekTimetable[isoStr]
            const dayLessons = parseRawDayLessons(periodsRaw, userNames, classroomMap, dayRealized, isoStr, teacherAbsences)

            const dayEvents = (eventsByDate[isoStr] || []).map((ev) => {
                if (ev.lessonNumber !== undefined && ev.lessonNumber !== null) {
                    const matched = dayLessons.find((l) => l.number === ev.lessonNumber)
                    if (matched) {
                        return {
                            ...ev,
                            subjectName: matched.subject || ev.subjectName,
                            teacher: ev.teacher || matched.teacher,
                            time: ev.time || matched.time
                        }
                    }
                }
                const firstLine = (ev.title || '').split('\n')[0].split(' - ')[0].trim()
                return {
                    ...ev,
                    subjectName: ev.subjectName || (firstLine.length > 0 && firstLine.length < 40 ? firstLine : ev.eventType)
                }
            })

            schedule.push({
                dayName: dName,
                date: dateStr,
                isoDate: isoStr,
                isToday: isoStr === todayIso,
                events: dayEvents,
                lessons: dayLessons
            })
        })

        let nextUpcomingDay: DaySchedule | undefined = undefined
        if (futureCandidateRaw) {
            const nextLessons = parseRawDayLessons(
                futureCandidateRaw.periodsRaw,
                userNames,
                classroomMap,
                {},
                futureCandidateRaw.isoStr,
                teacherAbsences
            )
            nextUpcomingDay = {
                dayName: futureCandidateRaw.dayName,
                date: futureCandidateRaw.dateStr,
                isoDate: futureCandidateRaw.isoStr,
                isToday: false,
                events: eventsByDate[futureCandidateRaw.isoStr] || [],
                lessons: nextLessons
            }
        }

        const allCalendarEvents = Object.values(eventsByDate)
            .flat()
            .sort((a, b) => a.isoDate.localeCompare(b.isoDate))

        if (targetCode) {
            const textsToTranslate = new Set<string>()
            const collectEvents = (events: typeof allCalendarEvents) => {
                events.forEach((e) => {
                    if (e.title) textsToTranslate.add(e.title)
                    if (e.subjectName) textsToTranslate.add(e.subjectName)
                    if (e.description) textsToTranslate.add(e.description)
                    if (e.eventType) textsToTranslate.add(e.eventType)
                })
            }
            const collectDay = (day: typeof schedule[number]) => {
                day.lessons.forEach((l) => {
                    if (l.subject) textsToTranslate.add(l.subject)
                    if (l.topic) textsToTranslate.add(l.topic)
                })
                collectEvents(day.events)
            }

            schedule.forEach(collectDay)
            if (nextUpcomingDay) collectDay(nextUpcomingDay)
            collectEvents(allCalendarEvents)
            teacherAbsences.forEach((a) => {
                if (a.reason) textsToTranslate.add(a.reason)
            })

            if (targetCode !== 'en') {
                textsToTranslate.add('Odwołane')
                textsToTranslate.add('Zastępstwo')
                textsToTranslate.add('Zastępstwo za:')
                textsToTranslate.add('Nieobecność nauczyciela')
            }

            const translatedMap = await translateBatch(Array.from(textsToTranslate), targetCode)
            const visitedEvents = new Set<typeof allCalendarEvents[number]>()

            const applyEvents = (events: typeof allCalendarEvents) => {
                events.forEach((e) => {
                    if (visitedEvents.has(e)) return
                    visitedEvents.add(e)
                    if (translatedMap[e.title]) e.title = translatedMap[e.title]
                    if (e.subjectName && translatedMap[e.subjectName]) e.subjectName = translatedMap[e.subjectName]
                    if (e.description && translatedMap[e.description]) e.description = translatedMap[e.description]
                    if (e.eventType && translatedMap[e.eventType]) e.eventType = translatedMap[e.eventType]
                })
            }

            const cancelledWord = targetCode === 'en' ? 'Cancelled' : (translatedMap['Odwołane'] || 'Cancelled')
            const substitutionWord = targetCode === 'en' ? 'Substitution' : (translatedMap['Zastępstwo'] || 'Substitution')
            const subForPrefix = targetCode === 'en' ? 'Substitution for:' : (translatedMap['Zastępstwo za:'] || 'Substitution for:')
            const teacherAbsentWord = targetCode === 'en' ? 'Teacher absent' : (translatedMap['Nieobecność nauczyciela'] || 'Teacher absent')

            teacherAbsences.forEach((a) => {
                if (a.reason && translatedMap[a.reason]) {
                    a.reason = translatedMap[a.reason]
                }
            })

            const applyDay = (day: typeof schedule[number]) => {
                day.lessons.forEach((l) => {
                    if (translatedMap[l.subject]) l.subject = translatedMap[l.subject]
                    if (l.topic && translatedMap[l.topic]) l.topic = translatedMap[l.topic]
                    if (l.flag === 'Odwołane') l.flag = cancelledWord
                    else if (l.flag === 'Zastępstwo') l.flag = substitutionWord
                    if (l.teacherAbsenceReason) {
                        if (l.teacherAbsenceReason.startsWith('Zastępstwo za: ')) {
                            l.teacherAbsenceReason = `${subForPrefix} ` + l.teacherAbsenceReason.slice('Zastępstwo za: '.length)
                        } else if (l.teacherAbsenceReason === 'Zastępstwo') {
                            l.teacherAbsenceReason = substitutionWord
                        } else if (l.teacherAbsenceReason === 'Nieobecność nauczyciela') {
                            l.teacherAbsenceReason = teacherAbsentWord
                        } else if (translatedMap[l.teacherAbsenceReason]) {
                            l.teacherAbsenceReason = translatedMap[l.teacherAbsenceReason]
                        }
                    }
                })
                applyEvents(day.events)
            }

            schedule.forEach(applyDay)
            if (nextUpcomingDay) applyDay(nextUpcomingDay)
            applyEvents(allCalendarEvents)
        }

        return {
            success: true,
            data: {
                weekStart: mondayIso,
                weekEnd: fridayIso,
                schedule,
                nextUpcomingDay,
                calendarEvents: allCalendarEvents.length > 0 ? allCalendarEvents : schedule.flatMap((d) => d.events),
                teacherAbsences
            }
        }
    } catch (error: any) {
        return {
            success: false,
            error: String(error?.message || error)
        }
    }
}
