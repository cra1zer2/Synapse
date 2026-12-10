/**
 * Models: Timetable & Events
 * Defines daily lessons, school calendar events, and weekly timetable sync payloads.
 * Used by timetable services, sync hooks, .ics calendar export, and the schedule feature module.
 */

export interface LessonItem {
  number: number
  subject: string
  teacher: string
  room: string
  time: string
  durationMinutes: number
  isShortened: boolean
  isCancelled: boolean
  isSubstitution: boolean
  originalSubject?: string
  originalTeacher?: string
  originalRoom?: string
  flag: string | null
  teacherAbsent: boolean
  teacherAbsenceReason?: string
  lessonCount?: number
  topic?: string
}

export interface TimetableEvent {
  id?: string | number
  title: string
  date: string
  isoDate: string
  isAbsence: boolean
  category: 'holiday' | 'exam' | 'quiz' | 'homework' | 'info'
  eventType?: string
  lessonNumber?: number
  subjectName?: string
  description?: string
  time?: string
  teacher?: string
}

export interface DaySchedule {
  dayName: string
  date: string
  isoDate: string
  isToday: boolean
  events: TimetableEvent[]
  lessons: LessonItem[]
}

export interface TeacherAbsenceItem {
  id: string | number
  teacherId?: number
  teacherName: string
  dateFrom: string
  dateTo: string
  timeFrom?: string
  timeTo?: string
  reason?: string
}

export interface SmartTimetableResult {
  weekStart: string
  weekEnd: string
  schedule: DaySchedule[]
  nextUpcomingDay?: DaySchedule
  calendarEvents: TimetableEvent[]
  teacherAbsences?: TeacherAbsenceItem[]
}
