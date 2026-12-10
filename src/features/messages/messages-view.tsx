/**
 * Feature View: Messages & Announcements List
 * Searchable, unread-filterable inbox/sent message feed and notices directory with inline reader sheets.
 * Launches `MessageReaderScreen`, `AnnouncementReaderScreen`, and `ComposeMessageScreen` on demand.
 */

'use client'

import { useState, useMemo, useEffect, useRef, ReactNode } from 'react'
import { ChevronRight, Eye, EyeOff, Inbox, Megaphone, Paperclip } from 'lucide-react'
import { MessageItem, MessageAttachment, AnnouncementItem, ReceiverItem } from '@/models/message.model'
import { SavedAccount } from '@/models/account.model'
import { AppDictionary, AppLanguage, getLanguageMeta, pickText } from '@/config/dictionary.config'
import { cleanSenderName } from '@/utils/text.util'
import { formatHumanDate } from '@/utils/date.util'
import { UiCard, UiSearchBar } from '@/components/ui/ui-controls'
import { UiEmptyState } from '@/components/ui/ui-empty-state'
import { useSubtabTransition } from '@/hooks/subtab-transition.hook'
import { MessageReplyContext } from '@/utils/message-thread.util'
import { MessageReaderScreen } from './message-reader-screen'
import { AnnouncementReaderScreen } from './announcement-reader-screen'
import { ComposeMessageScreen } from './compose-message-screen'
import { cn } from '@/utils/cn.util'

interface MessagesViewProps {
  mode: 'messages' | 'announcements'
  folder?: 'inbox' | 'sent'
  messages: MessageItem[]
  announcements: AnnouncementItem[]
  receivers: ReceiverItem[]
  isComposeOpen?: boolean
  onCloseCompose?: () => void
  onLoadReceivers?: () => void
  onOpenMessage: (id: number | string, folder?: 'inbox' | 'sent') => Promise<{ content: string; attachments: MessageAttachment[] }>
  onMarkMessageRead?: (
    msgId: number | string,
    folder: 'inbox' | 'sent',
    content?: string,
    attachments?: MessageAttachment[]
  ) => void
  onDownloadAttachment?: (att: MessageAttachment) => Promise<boolean>
  onSendMessage: (
    receiverId: number | number[],
    title: string,
    body: string,
    replyContext?: { messageId: number | string; folder: 'inbox' | 'sent'; quotedText?: string }
  ) => Promise<boolean>
  onDeleteMessage?: (msgId: number | string, folder: 'inbox' | 'sent') => Promise<boolean>
  activeUsername?: string
  activeProfileName?: string
  savedAccounts?: SavedAccount[]
  onSwitchAccount?: (account: SavedAccount) => void
  isLoading?: boolean
  lang?: AppLanguage
  t: AppDictionary
  onSubViewChange?: (isOpen: boolean) => void
}

function openExternalSafe(url: string, e: React.MouseEvent) {
  e.preventDefault()
  e.stopPropagation()
  if (typeof window !== 'undefined') {
    const win = window.open(url, '_blank', 'noopener,noreferrer')
    if (win) win.opener = null
  }
}

function renderClickableText(text: string): ReactNode {
  if (!text) return null
  const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi
  const parts = text.split(urlRegex)

  return parts.map((part, i) => {
    if (!part) return null
    if (/^https?:\/\//i.test(part)) {
      return (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--ios-blue)] underline break-all active:opacity-60 inline-flex items-center gap-0.5"
          onClick={(e) => openExternalSafe(part, e)}
        >
          <span>{part}</span>
        </a>
      )
    }
    if (/^www\./i.test(part)) {
      const targetUrl = 'https://' + part
      return (
        <a
          key={i}
          href={targetUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--ios-blue)] underline break-all active:opacity-60 inline-flex items-center gap-0.5"
          onClick={(e) => openExternalSafe(targetUrl, e)}
        >
          <span>{part}</span>
        </a>
      )
    }
    if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(part)) {
      return (
        <a
          key={i}
          href={'mailto:' + part}
          className="text-[var(--ios-blue)] underline break-all active:opacity-60"
          onClick={(e) => e.stopPropagation()}
        >
          {part}
        </a>
      )
    }
    return part
  })
}

function deduplicateReceivers(list: ReceiverItem[], lang: AppLanguage): ReceiverItem[] {
  const map = new Map<number, ReceiverItem>()
  for (const item of list) {
    if (!item || !item.id) continue
    if (!map.has(item.id)) {
      map.set(item.id, item)
    }
  }
  const locale = getLanguageMeta(lang).intlLocale
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, locale))
}

function hasExplicitTime(dateStr: string): boolean {
  return /\d{1,2}:\d{2}/.test(dateStr || '')
}

/* === Main Messages View === */

export function MessagesView({
  mode,
  folder = 'inbox',
  messages,
  announcements,
  receivers,
  isComposeOpen = false,
  onCloseCompose,
  onLoadReceivers,
  onOpenMessage,
  onMarkMessageRead,
  onDownloadAttachment,
  onSendMessage,
  onDeleteMessage,
  activeUsername = '',
  activeProfileName,
  savedAccounts = [],
  onSwitchAccount,
  isLoading = false,
  lang = 'pl',
  t,
  onSubViewChange
}: MessagesViewProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [onlyUnread, setOnlyUnread] = useState(false)
  const [localReadIds, setLocalReadIds] = useState<Record<string, boolean>>({})
  const [activeMessage, setActiveMessage] = useState<MessageItem | null>(null)
  const [cachedMessage, setCachedMessage] = useState<MessageItem | null>(null)
  const [readerContent, setReaderContent] = useState('')
  const [readerAttachments, setReaderAttachments] = useState<MessageAttachment[]>([])
  const [isLoadingContent, setIsLoadingContent] = useState(false)

  const [activeAnnouncement, setActiveAnnouncement] = useState<AnnouncementItem | null>(null)
  const [cachedAnnouncement, setCachedAnnouncement] = useState<AnnouncementItem | null>(null)

  const [localCompose, setLocalCompose] = useState(false)
  const [composeInitialRecipients, setComposeInitialRecipients] = useState<ReceiverItem[]>([])
  const [composeInitialTitle, setComposeInitialTitle] = useState('')
  const [composeReplyContext, setComposeReplyContext] = useState<MessageReplyContext | null>(null)

  const msgCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const annCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isComposeActive = isComposeOpen || localCompose

  useEffect(() => {
    if (!isComposeActive) {
      setComposeReplyContext(null)
    }
  }, [isComposeActive])

  useEffect(() => {
    return () => {
      if (msgCloseTimerRef.current) clearTimeout(msgCloseTimerRef.current)
      if (annCloseTimerRef.current) clearTimeout(annCloseTimerRef.current)
    }
  }, [])

  const { displayed: displayedOnlyUnread, transitionClass: unreadTransitionClass } =
    useSubtabTransition(onlyUnread)

  const uniqueReceivers = useMemo(() => deduplicateReceivers(receivers, lang), [receivers, lang])

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return messages.filter((m) => {
      const readState = m.isRead || (folder !== 'sent' && Boolean(localReadIds[String(m.id)]))
      if (folder !== 'sent' && displayedOnlyUnread && readState) return false
      if (!q) return true
      return (
        m.subject.toLowerCase().includes(q) ||
        m.sender.toLowerCase().includes(q) ||
        (m.content && m.content.toLowerCase().includes(q)) ||
        m.date.toLowerCase().includes(q)
      )
    })
  }, [messages, searchQuery, displayedOnlyUnread, folder, localReadIds])

  const filteredAnnouncements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return announcements.filter(
      (a) =>
        !q ||
        a.title.toLowerCase().includes(q) ||
        a.author.toLowerCase().includes(q) ||
        (a.content && a.content.toLowerCase().includes(q))
    )
  }, [announcements, searchQuery])

  const notifySubView = (isOpen: boolean) => {
    onSubViewChange?.(isOpen)
  }

  const handleReadMessage = async (msg: MessageItem) => {
    if (folder !== 'sent') {
      setLocalReadIds((prev) => ({ ...prev, [String(msg.id)]: true }))
      onMarkMessageRead?.(msg.id, folder)
    }

    setActiveMessage(msg)
    setCachedMessage(msg)

    if (msg.content) {
      setReaderContent(msg.content)
      setReaderAttachments(msg.attachments || [])
      setIsLoadingContent(false)
      notifySubView(true)
      const res = await onOpenMessage(msg.id, folder)
      if (res.content) {
        setReaderContent(res.content)
      }
      if (res.attachments && res.attachments.length > 0) {
        setReaderAttachments(res.attachments)
      }
      if (onMarkMessageRead && (res.content || (res.attachments && res.attachments.length > 0))) {
        onMarkMessageRead(msg.id, folder, res.content || undefined, res.attachments || undefined)
      }
      return
    }

    setReaderContent('')
    setReaderAttachments([])
    setIsLoadingContent(true)
    notifySubView(true)

    const res = await onOpenMessage(msg.id, folder)
    onMarkMessageRead?.(msg.id, folder, res.content || undefined, res.attachments || undefined)
    setReaderContent(res.content)
    setReaderAttachments(res.attachments || [])
    setIsLoadingContent(false)
  }

  const handleCloseMessage = () => {
    setActiveMessage(null)
    notifySubView(false)
    if (msgCloseTimerRef.current) clearTimeout(msgCloseTimerRef.current)
    msgCloseTimerRef.current = setTimeout(() => {
      setCachedMessage(null)
      setReaderContent('')
      setReaderAttachments([])
    }, 350)
  }

  const handleReadAnnouncement = (item: AnnouncementItem) => {
    setActiveAnnouncement(item)
    setCachedAnnouncement(item)
    notifySubView(true)
  }

  const handleCloseAnnouncement = () => {
    setActiveAnnouncement(null)
    notifySubView(false)
    if (annCloseTimerRef.current) clearTimeout(annCloseTimerRef.current)
    annCloseTimerRef.current = setTimeout(() => {
      setCachedAnnouncement(null)
    }, 350)
  }

  const handleDeleteMessage = async (msg: MessageItem) => {
    if (!onDeleteMessage) return
    const ok = await onDeleteMessage(msg.id, folder)
    if (ok && activeMessage?.id === msg.id) {
      handleCloseMessage()
    }
  }

  const handleInitiateReply = (msg: MessageItem) => {
    const rawSender = cleanSenderName(msg.sender).toLowerCase()
    const found = uniqueReceivers.find((r) => {
      const name = r.name.toLowerCase()
      return name.includes(rawSender) || rawSender.includes(name)
    })

    setComposeInitialRecipients(found ? [found] : [])
    setComposeInitialTitle(msg.subject.toLowerCase().startsWith('re:') ? msg.subject : 'Re: ' + msg.subject)
    setComposeReplyContext({
      messageId: msg.id,
      folder,
      sender: cleanSenderName(msg.sender) || msg.sender,
      date: msg.date,
      quotedBody: readerContent || msg.content || ''
    })
    setLocalCompose(true)
    notifySubView(true)
  }

  const handleCloseComposeModal = () => {
    setLocalCompose(false)
    setComposeReplyContext(null)
    onCloseCompose?.()
    notifySubView(Boolean(activeMessage || activeAnnouncement))
  }

  return (
    <div className="w-full flex flex-col gap-3.5 pb-16 select-none">
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <UiSearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={
              mode === 'messages'
                ? folder === 'sent'
                  ? pickText(lang, { pl: 'Szukaj w wysłanych...', en: 'Search sent messages...' })
                  : t.searchMessagesPlaceholder
                : pickText(lang, { pl: 'Szukaj w ogłoszeniach...', en: 'Search notices...' })
            }
          />
        </div>
        {mode === 'messages' && folder !== 'sent' && (
          <button
            type="button"
            onClick={() => setOnlyUnread((prev) => !prev)}
            title={pickText(lang, { pl: 'Tylko nieprzeczytane', en: 'Unread only' })}
            aria-label={pickText(lang, { pl: 'Tylko nieprzeczytane', en: 'Unread only' })}
            aria-pressed={onlyUnread}
            className={cn(
              'w-[38px] h-[38px] rounded-full flex items-center justify-center shrink-0 transition-all duration-150 active:scale-95 cursor-pointer select-none',
              onlyUnread
                ? 'bg-[var(--ios-blue)] text-white shadow-[var(--ios-primary-pill-shadow)]'
                : 'bg-[var(--ios-element)] shadow-[var(--ios-well-shadow)] text-[var(--ios-secondary)] hover:text-[var(--ios-label)]'
            )}
          >
            <EyeOff className="w-[18px] h-[18px]" strokeWidth={2.1} />
          </button>
        )}
      </div>

      {mode === 'messages' ? (
        <UiCard className="overflow-hidden">
          <div className={cn('divide-y divide-[var(--ios-separator)]', unreadTransitionClass)}>
            {isLoading && messages.length === 0 ? (
              Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="w-full p-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <div className="w-24 h-[11px] rounded-full ios-skeleton" />
                    <div className="w-16 h-[11px] rounded-full ios-skeleton" />
                  </div>
                  <div className="w-48 h-[15px] rounded-full ios-skeleton" />
                  <div className="w-full h-[12px] rounded-full ios-skeleton" />
                </div>
              ))
            ) : filteredMessages.length > 0 ? (
              filteredMessages.map((msg, idx) => {
                const isReadState = msg.isRead || (folder !== 'sent' && Boolean(localReadIds[String(msg.id)]))
                return (
                  <div
                    key={msg.id + '-' + idx}
                    onClick={() => handleReadMessage(msg)}
                    className="w-full p-4 flex flex-col gap-1 transition-colors duration-150 cursor-pointer hover:bg-[var(--ios-row-hover)] active:bg-[var(--ios-row-active)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {folder !== 'sent' && !isReadState && (
                          <span className="w-2 h-2 rounded-full bg-[var(--ios-blue)] shrink-0" />
                        )}
                        {folder === 'sent' && isReadState && (
                          <Eye className="w-3.5 h-3.5 text-[var(--ios-blue)] shrink-0" strokeWidth={2.2} />
                        )}
                        <span className="text-[12px] font-semibold text-[var(--ios-blue)] tracking-tight truncate">
                          {cleanSenderName(msg.sender)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {msg.hasAttachments && (
                          <Paperclip className="w-[13px] h-[13px] text-[var(--ios-secondary)] shrink-0" strokeWidth={2.2} />
                        )}
                        <span className="text-[12px] font-normal text-[var(--ios-secondary)] tabular-nums">
                          {formatHumanDate(msg.date, hasExplicitTime(msg.date), lang)}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--ios-tertiary)] shrink-0" strokeWidth={2.5} />
                      </div>
                    </div>

                    <h3
                      className={cn(
                        'text-[15px] text-[var(--ios-label)] tracking-[-0.2px] leading-snug',
                        !isReadState && folder !== 'sent' ? 'font-semibold' : 'font-medium'
                      )}
                    >
                      {msg.subject}
                    </h3>

                    {msg.content && (
                      <p className="text-[13px] font-normal text-[var(--ios-secondary)] tracking-[-0.1px] line-clamp-2 leading-relaxed">
                        {msg.content}
                      </p>
                    )}
                  </div>
                )
              })
            ) : (
              <UiEmptyState
                compact
                iconTone="blue"
                icon={<Inbox className="w-[20px] h-[20px]" strokeWidth={1.9} />}
                title={
                  folder === 'sent'
                    ? pickText(lang, { pl: 'Brak wysłanych wiadomości', en: 'No sent messages' })
                    : t.noMessages
                }
              />
            )}
          </div>
        </UiCard>
      ) : (
        <UiCard className="overflow-hidden divide-y divide-[var(--ios-separator)]">
          {isLoading && announcements.length === 0 ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="w-full p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="w-24 h-[11px] rounded-full ios-skeleton" />
                  <div className="w-16 h-[11px] rounded-full ios-skeleton" />
                </div>
                <div className="w-48 h-[15px] rounded-full ios-skeleton" />
                <div className="w-full h-[12px] rounded-full ios-skeleton" />
              </div>
            ))
          ) : filteredAnnouncements.length > 0 ? (
            filteredAnnouncements.map((item, idx) => (
              <div
                key={item.id + '-' + idx}
                onClick={() => handleReadAnnouncement(item)}
                className="w-full p-4 flex flex-col gap-1 transition-colors duration-150 cursor-pointer hover:bg-[var(--ios-row-hover)] active:bg-[var(--ios-row-active)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[var(--ios-purple)] tracking-tight truncate">
                    {cleanSenderName(item.author)}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[12px] font-normal text-[var(--ios-secondary)] tabular-nums">
                      {formatHumanDate(item.date, hasExplicitTime(item.date), lang)}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--ios-tertiary)] shrink-0" strokeWidth={2.5} />
                  </div>
                </div>

                <h3 className="text-[16px] font-semibold text-[var(--ios-label)] tracking-[-0.25px] leading-snug">
                  {item.title}
                </h3>

                <p className="text-[13px] font-normal text-[var(--ios-secondary)] tracking-[-0.1px] line-clamp-2 leading-relaxed mt-0.5">
                  {item.content}
                </p>
              </div>
            ))
          ) : (
            <UiEmptyState
              compact
              iconTone="neutral"
              icon={<Megaphone className="w-[20px] h-[20px]" strokeWidth={1.9} />}
              title={pickText(lang, { pl: 'Brak ogłoszeń', en: 'No announcements' })}
            />
          )}
        </UiCard>
      )}

      <MessageReaderScreen
        message={activeMessage || cachedMessage}
        isOpen={Boolean(activeMessage)}
        isReceded={isComposeActive}
        isLoadingContent={isLoadingContent}
        content={readerContent}
        attachments={readerAttachments}
        onDownloadAttachment={onDownloadAttachment}
        onClose={handleCloseMessage}
        onReply={handleInitiateReply}
        onDelete={onDeleteMessage ? handleDeleteMessage : undefined}
        renderContent={renderClickableText}
        lang={lang}
        t={t}
      />

      <AnnouncementReaderScreen
        announcement={activeAnnouncement || cachedAnnouncement}
        isOpen={Boolean(activeAnnouncement)}
        onClose={handleCloseAnnouncement}
        renderContent={renderClickableText}
        lang={lang}
        t={t}
      />

      <ComposeMessageScreen
        isOpen={isComposeActive}
        receivers={uniqueReceivers}
        initialRecipients={composeInitialRecipients}
        initialTitle={composeInitialTitle}
        replyContext={composeReplyContext}
        onClose={handleCloseComposeModal}
        onLoadReceivers={onLoadReceivers}
        onSend={onSendMessage}
        activeUsername={activeUsername}
        activeProfileName={activeProfileName}
        savedAccounts={savedAccounts}
        onSwitchAccount={onSwitchAccount}
        lang={lang}
        t={t}
      />
    </div>
  )
}
