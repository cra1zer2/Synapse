/**
 * Feature Screen: Individual Message Reader
 * Displays sender header, subject, downloadable attachments, clickable links/emails, and reply button.
 * Suppresses reply action on system/no-reply messages.
 */

'use client'

import { ReactNode, useEffect, useState } from 'react'
import { ChevronDown, ChevronUp, Download, Paperclip, Reply, Trash2 } from 'lucide-react'
import { MessageItem, MessageAttachment } from '@/models/message.model'
import { AppDictionary, AppLanguage, pickText } from '@/config/dictionary.config'
import { cleanSenderName } from '@/utils/text.util'
import { formatHumanDate } from '@/utils/date.util'
import { splitLibrusMessageThread } from '@/utils/message-thread.util'
import { UiScreen } from '@/components/ui/ui-screen'
import { UiCard } from '@/components/ui/ui-controls'
import { UiAlert } from '@/components/ui/ui-alert'
import { UiSpinner } from '@/components/ui/ui-spinner'

interface MessageReaderScreenProps {
  message: MessageItem | null
  isOpen: boolean
  isReceded: boolean
  isLoadingContent: boolean
  content: string
  attachments?: MessageAttachment[]
  onDownloadAttachment?: (att: MessageAttachment) => Promise<boolean>
  onClose: () => void
  onReply: (message: MessageItem) => void
  onDelete?: (message: MessageItem) => Promise<void>
  renderContent: (text: string) => ReactNode
  lang?: AppLanguage
  t: AppDictionary
}

export function MessageReaderScreen({
  message,
  isOpen,
  isReceded,
  isLoadingContent,
  content,
  attachments = [],
  onDownloadAttachment,
  onClose,
  onReply,
  onDelete,
  renderContent,
  lang = 'pl',
  t
}: MessageReaderScreenProps) {
  const [downloadingPath, setDownloadingPath] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [showQuoted, setShowQuoted] = useState(false)

  useEffect(() => {
    setShowQuoted(false)
    setConfirmDeleteOpen(false)
  }, [message?.id, isOpen])

  const isNoReply = Boolean(
    message &&
      (/e-usprawiedliwienia|system|powiadomienie|no-reply|noreply|librus/i.test(message.sender) ||
        /prosimy na nią nie odpowiadać|nie odpowiadaj|do not reply/i.test(content))
  )

  const handleDownload = async (att: MessageAttachment) => {
    if (!onDownloadAttachment || downloadingPath) return
    setDownloadingPath(att.path)
    try {
      await onDownloadAttachment(att)
    } finally {
      setDownloadingPath(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!message || !onDelete || isDeleting) return
    setIsDeleting(true)
    try {
      await onDelete(message)
      setConfirmDeleteOpen(false)
    } finally {
      setIsDeleting(false)
    }
  }

  const readerFooter =
    message && (onDelete || !isNoReply) ? (
      <div className="w-full bg-[color-mix(in_srgb,var(--ios-card)_92%,transparent)] backdrop-blur-xl border-t border-[var(--ios-separator)] pt-1.5 pb-[max(env(safe-area-inset-bottom,0px),16px)] select-none">
        <div className="w-full max-w-[480px] mx-auto px-4 h-[48px] flex items-center justify-between gap-3">
          {onDelete ? (
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setConfirmDeleteOpen(true)}
              aria-label={pickText(lang, { pl: 'Usuń wiadomość', en: 'Delete message' })}
              className="inline-flex items-center gap-1.5 text-[15px] font-medium text-[var(--ios-red)] active:opacity-60 transition-opacity cursor-pointer disabled:opacity-40 py-2"
            >
              {isDeleting ? (
                <UiSpinner size="small" className="text-[var(--ios-red)]" />
              ) : (
                <Trash2 className="w-[18px] h-[18px]" strokeWidth={2.1} />
              )}
              <span>{pickText(lang, { pl: 'Usuń', en: 'Delete' })}</span>
            </button>
          ) : (
            <div />
          )}

          {!isNoReply && (
            <button
              type="button"
              onClick={() => onReply(message)}
              className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[var(--ios-blue)] active:opacity-60 transition-opacity cursor-pointer py-2"
            >
              <Reply className="w-[18px] h-[18px]" strokeWidth={2.2} />
              <span>{t.replyAction}</span>
            </button>
          )}
        </div>
      </div>
    ) : undefined

  return (
    <>
      <UiScreen
        isOpen={isOpen}
        onClose={onClose}
        title={t.messages}
        backLabel={t.messagesInbox || t.backAction}
        isSubView={true}
        isReceded={isReceded}
        className="z-[60]"
        footer={readerFooter}
      >
        <div className="flex flex-col gap-3.5 pb-6 select-none max-w-3xl mx-auto w-full">
        {message ? (
          <>
            <UiCard className="p-4 sm:p-5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[var(--ios-blue)] uppercase tracking-wider truncate">
                  {cleanSenderName(message.sender)}
                </span>
                <span className="text-[11px] font-normal text-[var(--ios-secondary)] tabular-nums shrink-0">
                  {formatHumanDate(message.date, true, lang)}
                </span>
              </div>

              <h2 className="text-[18px] sm:text-[20px] font-bold text-[var(--ios-label)] tracking-tight leading-snug break-words mt-0.5">
                {message.subject}
              </h2>
            </UiCard>

            {isLoadingContent ? (
              <UiCard className="p-4 sm:p-5 flex flex-col gap-4 select-none" aria-busy="true">
                <div className="w-36 h-[13px] rounded-full ios-skeleton" />
                <div className="flex flex-col gap-2.5">
                  <div className="w-full h-[13px] rounded-full ios-skeleton" />
                  <div className="w-[94%] h-[13px] rounded-full ios-skeleton" />
                  <div className="w-[88%] h-[13px] rounded-full ios-skeleton" />
                  <div className="w-[62%] h-[13px] rounded-full ios-skeleton" />
                </div>
                <div className="flex flex-col gap-2.5">
                  <div className="w-[92%] h-[13px] rounded-full ios-skeleton" />
                  <div className="w-[78%] h-[13px] rounded-full ios-skeleton" />
                </div>
              </UiCard>
            ) : (
              <>
                {attachments.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-semibold uppercase text-[var(--ios-secondary)] tracking-[0.03em] px-4">
                      {pickText(lang, {
                        pl: `Załączniki (${attachments.length})`,
                        en: `Attachments (${attachments.length})`
                      })}
                    </span>
                    <UiCard className="overflow-hidden divide-y divide-[var(--ios-separator)]">
                      {attachments.map((att, idx) => {
                        const isBusy = downloadingPath === att.path
                        return (
                          <button
                            key={att.path + '-' + idx}
                            type="button"
                            onClick={() => handleDownload(att)}
                            disabled={Boolean(downloadingPath)}
                            className="w-full p-3 px-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--ios-row-hover)] active:bg-[var(--ios-row-active)] transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div className="w-8 h-8 rounded-[8px] bg-[var(--ios-blue-subtle)] ios-tile text-[var(--ios-blue)] flex items-center justify-center shrink-0">
                                <Paperclip className="w-4 h-4" strokeWidth={2.2} />
                              </div>
                              <span className="text-[14px] font-medium text-[var(--ios-label)] truncate">
                                {att.name}
                              </span>
                            </div>
                            <div className="shrink-0 flex items-center gap-1.5 text-[13px] font-medium text-[var(--ios-blue)]">
                              {isBusy ? (
                                <UiSpinner size="small" className="text-[var(--ios-blue)]" />
                              ) : (
                                <>
                                  <span>{pickText(lang, { pl: 'Pobierz', en: 'Download' })}</span>
                                  <Download className="w-[15px] h-[15px]" strokeWidth={2.2} />
                                </>
                              )}
                            </div>
                          </button>
                        )
                      })}
                    </UiCard>
                  </div>
                )}

                {(() => {
                  const { latest, quoted } = splitLibrusMessageThread(content || t.emptyMessageContent)
                  return (
                    <UiCard className="p-4 sm:p-5 flex flex-col gap-3.5">
                      <div className="text-[15px] font-normal text-[var(--ios-label)] leading-[1.65] whitespace-pre-wrap select-text">
                        {renderContent(latest)}
                      </div>
                      {quoted && (
                        <div className="flex flex-col gap-2.5">
                          <button
                            type="button"
                            onClick={() => setShowQuoted((p) => !p)}
                            className="self-start inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ios-secondary)] active:opacity-60 cursor-pointer"
                          >
                            {showQuoted ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                            <span>
                              {showQuoted
                                ? pickText(lang, { pl: 'Ukryj poprzednie odpowiedzi', en: 'Hide previous replies' })
                                : pickText(lang, { pl: 'Pokaż poprzednie odpowiedzi', en: 'Show previous replies' })}
                            </span>
                          </button>
                          {showQuoted && (
                            <div className="pl-3.5 border-l-2 border-[var(--ios-separator)] text-[13.5px] leading-[1.6] text-[var(--ios-secondary)] whitespace-pre-wrap select-text">
                              {renderContent(quoted)}
                            </div>
                          )}
                        </div>
                      )}
                    </UiCard>
                  )
                })()}
              </>
            )}
          </>
        ) : null}
      </div>
    </UiScreen>

      <UiAlert
        isOpen={Boolean(confirmDeleteOpen && message && onDelete)}
        disableBackdropClose={isDeleting}
        onClose={() => {
          if (!isDeleting) setConfirmDeleteOpen(false)
        }}
        title={pickText(lang, { pl: 'Usunąć wiadomość?', en: 'Delete message?' })}
        subtitle={message?.subject}
        message={pickText(lang, {
          pl: 'Wiadomość zostanie usunięta również w dzienniku Librus Synergia.',
          en: 'This message will also be deleted from Librus Synergia.'
        })}
        actions={[
          {
            label: t.cancel,
            variant: 'secondary',
            disabled: isDeleting,
            onClick: () => setConfirmDeleteOpen(false)
          },
          {
            label: pickText(lang, { pl: 'Usuń', en: 'Delete' }),
            variant: 'destructive-solid',
            loading: isDeleting,
            disabled: isDeleting,
            onClick: handleConfirmDelete
          }
        ]}
      />
    </>
  )
}
