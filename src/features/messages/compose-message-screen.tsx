/**
 * Feature Screen: Compose & Reply Message Composer
 * Modal subview allowing multi-recipient selection via `RecipientPickerScreen`, subject editing, and sending.
 * Automatically pre-fills recipients and Re: prefix when replying to a received message.
 */

'use client'

import { useState, useEffect, useRef, FormEvent } from 'react'
import { ArrowLeftRight, Check, ChevronDown, ChevronUp, ShieldAlert, User, X } from 'lucide-react'
import { ReceiverItem } from '@/models/message.model'
import { MessageReplyContext, formatLibrusReplyQuote } from '@/utils/message-thread.util'
import { SavedAccount } from '@/models/account.model'
import { isStudentUsername } from '@/utils/account.util'
import { cn } from '@/utils/cn.util'
import { AppDictionary, AppLanguage, pickText } from '@/config/dictionary.config'
import { UiCard } from '@/components/ui/ui-controls'
import { UiScreen } from '@/components/ui/ui-screen'
import { UiSpinner } from '@/components/ui/ui-spinner'
import { RecipientPickerScreen } from './recipient-picker-screen'

interface ComposeMessageScreenProps {
  isOpen: boolean
  receivers: ReceiverItem[]
  initialRecipients?: ReceiverItem[]
  initialTitle?: string
  replyContext?: MessageReplyContext | null
  onClose: () => void
  onSend: (
    receiverIds: number[],
    title: string,
    body: string,
    replyContext?: { messageId: number | string; folder: 'inbox' | 'sent'; quotedText?: string }
  ) => Promise<boolean>
  onLoadReceivers?: () => void
  activeUsername?: string
  activeProfileName?: string
  savedAccounts?: SavedAccount[]
  onSwitchAccount?: (account: SavedAccount) => void
  lang?: AppLanguage
  t: AppDictionary
}

export function ComposeMessageScreen({
  isOpen,
  receivers,
  initialRecipients = [],
  initialTitle = '',
  replyContext = null,
  onClose,
  onSend,
  onLoadReceivers,
  activeUsername = '',
  activeProfileName,
  savedAccounts = [],
  onSwitchAccount,
  lang = 'pl',
  t
}: ComposeMessageScreenProps) {
  const [recipients, setRecipients] = useState<ReceiverItem[]>(initialRecipients)
  const [title, setTitle] = useState(initialTitle)
  const [body, setBody] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [isSent, setIsSent] = useState(false)
  const [showPicker, setShowPicker] = useState(false)
  const [showQuotedHistory, setShowQuotedHistory] = useState(false)
  const sentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const activeAccount =
    savedAccounts.find((a) => a.username.trim().toLowerCase() === activeUsername.trim().toLowerCase()) ||
    savedAccounts.find((a) => a.isActive) ||
    savedAccounts[0]
  const senderUsername = activeUsername || activeAccount?.username || ''
  const senderIsStudent = isStudentUsername(senderUsername)
  const senderDisplayName =
    (activeProfileName && activeProfileName !== 'Konto Librus' ? activeProfileName : '') ||
    (activeAccount?.profile?.fullName && activeAccount.profile.fullName !== 'Konto Librus'
      ? activeAccount.profile.fullName
      : '') ||
    senderUsername
  const otherAccounts = savedAccounts.filter(
    (a) => a.username.trim().toLowerCase() !== senderUsername.trim().toLowerCase()
  )

  useEffect(() => {
    if (isOpen) {
      setRecipients(initialRecipients)
      setTitle(initialTitle)
      setShowQuotedHistory(false)
    }
  }, [isOpen, initialRecipients, initialTitle])

  useEffect(() => {
    if (isOpen && receivers.length === 0 && onLoadReceivers) {
      onLoadReceivers()
    }
  }, [isOpen, receivers.length, onLoadReceivers])

  useEffect(() => {
    return () => {
      if (sentTimerRef.current) clearTimeout(sentTimerRef.current)
    }
  }, [])

  const handleToggleRecipient = (r: ReceiverItem) => {
    setRecipients((prev) => {
      const exists = prev.some((x) => x.id === r.id)
      return exists ? prev.filter((x) => x.id !== r.id) : [...prev, r]
    })
  }

  const handleRemove = (id: number) => {
    setRecipients((prev) => prev.filter((r) => r.id !== id))
  }

  const handleSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault()
    if (recipients.length === 0 || !title.trim() || !body.trim() || isSending) return

    setIsSending(true)
    const ids = recipients.map((r) => r.id)
    const success = await onSend(
      ids,
      title,
      body,
      replyContext
        ? {
            messageId: replyContext.messageId,
            folder: replyContext.folder,
            quotedText: formatLibrusReplyQuote(replyContext.sender, replyContext.date, replyContext.quotedBody)
          }
        : undefined
    )
    setIsSending(false)

    if (success) {
      setIsSent(true)
      setBody('')
      if (sentTimerRef.current) clearTimeout(sentTimerRef.current)
      sentTimerRef.current = setTimeout(() => {
        setIsSent(false)
        onClose()
      }, 650)
    }
  }

  return (
    <>
      <UiScreen
        isOpen={isOpen}
        onClose={onClose}
        title={t.newMessageTitle}
        backLabel={t.cancel}
        isSubView={true}
        isReceded={showPicker}
        className="z-[70]"
        trailing={
          <button
            type="button"
            disabled={isSending || recipients.length === 0 || !title.trim() || !body.trim()}
            onClick={() => handleSubmit()}
            className="text-[17px] font-semibold text-[var(--ios-blue)] leading-none disabled:opacity-40 active:opacity-60 transition-all flex items-center gap-1.5 h-full cursor-pointer"
          >
            {isSending && <UiSpinner size="small" className="text-[var(--ios-blue)]" />}
            <span>{isSending ? t.sending : t.send}</span>
          </button>
        }
      >
        <div className="flex flex-col gap-3.5 pb-16 select-none max-w-2xl mx-auto w-full">
          {isSent ? (
            <UiCard className="p-8 flex flex-col items-center justify-center gap-3 text-center">
              <div className="w-12 h-12 rounded-full bg-[var(--ios-green-subtle)] ios-tile text-[var(--ios-green)] flex items-center justify-center">
                <Check className="w-6 h-6" strokeWidth={2.5} />
              </div>
              <h3 className="text-[17px] font-bold text-[var(--ios-label)]">{t.messageSent}</h3>
            </UiCard>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
              {senderUsername && (
                <div
                  className={cn(
                    'rounded-[18px] px-3.5 py-2.5 flex items-center justify-between gap-2.5',
                    senderIsStudent
                      ? 'ios-well'
                      : 'bg-[var(--ios-orange-subtle)] ring-1 ring-[var(--ios-orange)]/35 ios-tile'
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={cn(
                        'w-8 h-8 rounded-full flex items-center justify-center shrink-0',
                        senderIsStudent
                          ? 'bg-[var(--ios-element)] text-[var(--ios-secondary)]'
                          : 'bg-[var(--ios-orange)] text-white'
                      )}
                    >
                      {senderIsStudent ? <User className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                    </span>
                    <div className="min-w-0 flex flex-col">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ios-secondary)] shrink-0">
                          {pickText(lang, { pl: 'Wysyłasz jako:', en: 'Sending as:' })}
                        </span>
                        <span
                          className={cn(
                            'text-[10.5px] font-bold uppercase tracking-wide px-1.5 py-0.2 rounded-full shrink-0',
                            senderIsStudent
                              ? 'bg-[var(--ios-element)] text-[var(--ios-secondary)]'
                              : 'bg-[var(--ios-orange)]/20 text-[var(--ios-orange)]'
                          )}
                        >
                          {senderIsStudent
                            ? pickText(lang, { pl: 'Uczeń', en: 'Student' })
                            : pickText(lang, { pl: 'Rodzic', en: 'Parent' })}
                        </span>
                      </div>
                      <span className="text-[14px] font-semibold text-[var(--ios-label)] truncate">
                        {senderDisplayName}
                      </span>
                    </div>
                  </div>

                  {onSwitchAccount && otherAccounts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const curIdx = savedAccounts.findIndex(
                          (a) => a.username.trim().toLowerCase() === senderUsername.trim().toLowerCase()
                        )
                        const nextAcc =
                          curIdx >= 0
                            ? savedAccounts[(curIdx + 1) % savedAccounts.length]
                            : otherAccounts[0]
                        if (nextAcc) onSwitchAccount(nextAcc)
                      }}
                      className="px-3 py-1.5 rounded-full ios-element-pill text-[12px] font-semibold text-[var(--ios-label)] inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--ios-blue)]" />
                      <span>
                        {otherAccounts.length === 1
                          ? isStudentUsername(otherAccounts[0].username)
                            ? pickText(lang, { pl: 'Uczeń', en: 'Student' })
                            : pickText(lang, { pl: 'Rodzic', en: 'Parent' })
                          : pickText(lang, { pl: 'Zmień', en: 'Swap' })}
                      </span>
                    </button>
                  )}
                </div>
              )}

              <UiCard className="overflow-hidden divide-y divide-[var(--ios-separator)]">
                <div className="p-3 px-4 flex items-center gap-3 min-h-[50px]">
                  <span className="w-14 text-[15px] font-normal text-[var(--ios-secondary)] shrink-0">
                    {pickText(lang, { pl: 'Do:', en: 'To:' })}
                  </span>
                  <div className="flex-1 flex flex-wrap items-center gap-1.5">
                    {recipients.map((r) => (
                      <span
                        key={r.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ios-blue-subtle)] ios-tile text-[var(--ios-blue)] text-[13px] font-medium"
                      >
                        <span>{r.name}</span>
                        <button
                          type="button"
                          onClick={() => handleRemove(r.id)}
                          aria-label={pickText(lang, { pl: 'Usuń odbiorcę', en: 'Remove recipient' })}
                          className="w-4 h-4 rounded-full flex items-center justify-center active:opacity-60 cursor-pointer"
                        >
                          <X className="w-3 h-3" strokeWidth={2.5} />
                        </button>
                      </span>
                    ))}

                    <button
                      type="button"
                      onClick={() => setShowPicker(true)}
                      className="text-[15px] text-[var(--ios-blue)] font-normal px-1 py-1 active:opacity-60 cursor-pointer"
                    >
                      {recipients.length === 0
                        ? pickText(lang, { pl: '+ Wybierz odbiorców...', en: '+ Select recipients...' })
                        : pickText(lang, { pl: '+ Dodaj', en: '+ Add' })}
                    </button>
                  </div>
                </div>

                <div className="p-3 px-4 flex items-center gap-3 min-h-[50px]">
                  <span className="w-14 text-[15px] font-normal text-[var(--ios-secondary)] shrink-0">
                    {pickText(lang, { pl: 'Temat:', en: 'Subject:' })}
                  </span>
                  <input
                    type="text"
                    placeholder={t.subjectPlaceholder}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full bg-transparent text-[15px] text-[var(--ios-label)] placeholder-[var(--ios-secondary)] font-normal outline-none"
                    required
                  />
                </div>
              </UiCard>

              <UiCard className="p-4 flex flex-col gap-3">
                <textarea
                  placeholder={t.messagePlaceholder}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className={cn(
                    'w-full bg-transparent text-[15px] text-[var(--ios-label)] placeholder-[var(--ios-secondary)] font-normal outline-none resize-none leading-relaxed',
                    replyContext ? 'min-h-[190px]' : 'min-h-[260px]'
                  )}
                  required
                />
                {replyContext && replyContext.quotedBody && (
                  <div className="pt-2 border-t border-[var(--ios-separator)] flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => setShowQuotedHistory((p) => !p)}
                      className="self-start inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ios-secondary)] active:opacity-60 cursor-pointer"
                    >
                      {showQuotedHistory ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                      <span>
                        {showQuotedHistory
                          ? pickText(lang, { pl: 'Ukryj poprzednie odpowiedzi', en: 'Hide previous replies' })
                          : pickText(lang, { pl: 'Pokaż poprzednie odpowiedzi', en: 'Show previous replies' })}
                      </span>
                    </button>
                    {showQuotedHistory && (
                      <div className="max-h-[180px] overflow-y-auto pl-3 border-l-2 border-[var(--ios-separator)] text-[13px] leading-relaxed text-[var(--ios-secondary)] whitespace-pre-wrap">
                        {replyContext.quotedBody}
                      </div>
                    )}
                  </div>
                )}
              </UiCard>
            </form>
          )}
        </div>
      </UiScreen>

      <RecipientPickerScreen
        isOpen={showPicker}
        receivers={receivers}
        selectedRecipients={recipients}
        onToggleRecipient={handleToggleRecipient}
        onClose={() => setShowPicker(false)}
        lang={lang}
        t={t}
      />
    </>
  )
}
