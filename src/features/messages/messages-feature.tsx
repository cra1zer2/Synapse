/**
 * Feature Controller & View Host: Messages & Notices Module
 * Coordinates inbox/sent/announcements sub-tabs, message composition state, and reader overlays.
 * Supports both bottom-tab mode and standalone widget-driven subviews.
 */

'use client'

import { useState, useCallback, useEffect } from 'react'
import { SquarePen } from 'lucide-react'
import { MessageItem, MessageAttachment, AnnouncementItem, ReceiverItem } from '@/models/message.model'
import { SavedAccount } from '@/models/account.model'
import { isStudentUsername } from '@/utils/account.util'
import { cn } from '@/utils/cn.util'
import { AppDictionary, AppLanguage, pickText } from '@/config/dictionary.config'
import { useSubTabMotion } from '@/hooks/subtab-motion.hook'
import { UiScreen } from '@/components/ui/ui-screen'
import { UiIconButton } from '@/components/ui/ui-button'
import { UiSegmentedControl } from '@/components/ui/ui-controls'
import { useSubtabTransition } from '@/hooks/subtab-transition.hook'
import { MessagesView } from './messages-view'

interface UseMessagesFeatureOptions {
  currentFolder: 'inbox' | 'sent'
  setCurrentFolder: (folder: 'inbox' | 'sent') => void
  onOpenMessagesScreen: () => void
  onOpenAnnouncementsScreen: () => void
}

export function useMessagesFeature({
  currentFolder,
  setCurrentFolder,
  onOpenMessagesScreen,
  onOpenAnnouncementsScreen
}: UseMessagesFeatureOptions) {
  const [isComposeOpen, setIsComposeOpen] = useState(false)
  const [messagesSubTab, setMessagesSubTab] = useState<'inbox' | 'sent' | 'notices'>('inbox')
  const { animClass: subTabAnimClass, trigger: triggerSubTabMotion } = useSubTabMotion(230)
  const [isReaderOverlayOpen, setIsReaderOverlayOpen] = useState(false)

  const openMessages = useCallback(() => {
    setMessagesSubTab(currentFolder === 'sent' ? 'sent' : 'inbox')
    onOpenMessagesScreen()
  }, [currentFolder, onOpenMessagesScreen])

  const openAnnouncements = useCallback(() => {
    setMessagesSubTab('notices')
    onOpenAnnouncementsScreen()
  }, [onOpenAnnouncementsScreen])

  const handleSelectMessagesSubTab = useCallback(
    (tab: 'inbox' | 'sent' | 'notices') => {
      if (tab === messagesSubTab) return
      const order = { inbox: 0, sent: 1, notices: 2 } as const
      triggerSubTabMotion(order[tab] >= order[messagesSubTab] ? 1 : -1)
      setMessagesSubTab(tab)
      if (tab === 'inbox' || tab === 'sent') {
        setCurrentFolder(tab)
      }
    },
    [setCurrentFolder, messagesSubTab, triggerSubTabMotion]
  )

  return {
    isComposeOpen,
    setIsComposeOpen,
    messagesSubTab,
    subTabAnimClass,
    isReaderOverlayOpen,
    setIsReaderOverlayOpen,
    openMessages,
    openAnnouncements,
    handleSelectMessagesSubTab
  }
}

export type MessagesFeatureController = ReturnType<typeof useMessagesFeature>

interface MessagesFeatureProps {
  controller: MessagesFeatureController
  mode: 'tab' | 'subview-messages' | 'subview-announcements' | 'hidden'
  onCloseSubview: () => void
  onNestedOverlayChange?: (isOpen: boolean) => void
  currentFolder: 'inbox' | 'sent'
  setCurrentFolder: (folder: 'inbox' | 'sent') => void
  messages: MessageItem[]
  sentMessages: MessageItem[]
  announcements: AnnouncementItem[]
  receivers: ReceiverItem[]
  isLoadingMessages: boolean
  ensureReceivers: () => Promise<ReceiverItem[]>
  onOpenMessage: (id: number | string, folder?: 'inbox' | 'sent') => Promise<{ content: string; attachments: MessageAttachment[] }>
  onMarkMessageRead: (
    msgId: number | string,
    folder: 'inbox' | 'sent',
    content?: string,
    attachments?: MessageAttachment[]
  ) => void
  onDownloadAttachment: (att: MessageAttachment) => Promise<boolean>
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
  lang: AppLanguage
  t: AppDictionary
}

export function MessagesFeature({
  controller,
  mode,
  onCloseSubview,
  onNestedOverlayChange,
  currentFolder,
  setCurrentFolder,
  messages,
  sentMessages,
  announcements,
  receivers,
  isLoadingMessages,
  ensureReceivers,
  onOpenMessage,
  onMarkMessageRead,
  onDownloadAttachment,
  onSendMessage,
  onDeleteMessage,
  activeUsername,
  activeProfileName,
  savedAccounts,
  onSwitchAccount,
  lang,
  t
}: MessagesFeatureProps) {
  const hasOverlay = controller.isReaderOverlayOpen || controller.isComposeOpen

  useEffect(() => {
    onNestedOverlayChange?.(hasOverlay)
  }, [hasOverlay, onNestedOverlayChange])

  const activeIsStudent = isStudentUsername(activeUsername || '')
  const canQuickSwap = Boolean(onSwitchAccount && savedAccounts && savedAccounts.length > 1)

  const handleQuickSwap = () => {
    if (!onSwitchAccount || !savedAccounts || savedAccounts.length < 2) return
    const key = (activeUsername || '').trim().toLowerCase()
    const idx = savedAccounts.findIndex((a) => a.username.trim().toLowerCase() === key)
    const nextAcc = idx >= 0 ? savedAccounts[(idx + 1) % savedAccounts.length] : savedAccounts[0]
    if (nextAcc) onSwitchAccount(nextAcc)
  }

  const renderComposeButton = () => (
    <div className="flex items-center gap-2">
      {activeUsername && (
        <button
          type="button"
          onClick={canQuickSwap ? handleQuickSwap : undefined}
          title={
            activeIsStudent
              ? canQuickSwap
                ? 'Uczeń (kliknij, aby przełączyć)'
                : 'Konto ucznia'
              : canQuickSwap
                ? 'Rodzic (kliknij, aby przełączyć)'
                : 'Konto rodzica'
          }
          aria-label={activeIsStudent ? 'Uczeń' : 'Rodzic'}
          className={cn(
            'w-[34px] h-[34px] rounded-full text-[13px] font-bold flex items-center justify-center shrink-0 transition-transform duration-150 select-none',
            activeIsStudent
              ? 'bg-[var(--ios-blue-subtle)] text-[var(--ios-blue)] ring-1 ring-[var(--ios-blue)]/30'
              : 'bg-[var(--ios-orange-subtle)] text-[var(--ios-orange)] ring-1 ring-[var(--ios-orange)]/45',
            canQuickSwap ? 'cursor-pointer active:scale-90' : 'cursor-default'
          )}
        >
          {activeIsStudent ? 'U' : 'R'}
        </button>
      )}
      <UiIconButton
        size="sm"
        variant="subtle"
        onClick={() => controller.setIsComposeOpen(true)}
        aria-label={t.newMessageTitle}
        icon={<SquarePen className="w-[16px] h-[16px] text-[var(--ios-blue)]" strokeWidth={2.2} />}
      />
    </div>
  )

  const { displayed: displayedMessagesSubTab, transitionClass: messagesSubTabTransition } =
    useSubtabTransition(controller.messagesSubTab)
  const { displayed: displayedFolder, transitionClass: folderTransition } =
    useSubtabTransition(currentFolder)

  const composePropForView = (activeContext: boolean) => (activeContext ? controller.isComposeOpen : false)

  return (
    <>
      {mode === 'tab' && (
        <div className="flex flex-col gap-3">
          <UiSegmentedControl<'inbox' | 'sent' | 'notices'>
            value={controller.messagesSubTab}
            onChange={controller.handleSelectMessagesSubTab}
            options={[
              { id: 'inbox', label: t.messagesInbox },
              { id: 'sent', label: pickText(lang, { pl: 'Wysłane', en: 'Sent' }) },
              { id: 'notices', label: t.messagesAnnouncements }
            ]}
          />
          <div className={messagesSubTabTransition}>
            <MessagesView
              mode={displayedMessagesSubTab === 'notices' ? 'announcements' : 'messages'}
              folder={displayedMessagesSubTab === 'sent' ? 'sent' : 'inbox'}
              messages={displayedMessagesSubTab === 'sent' ? sentMessages : messages}
              announcements={announcements}
              receivers={receivers}
              isComposeOpen={composePropForView(true)}
              onCloseCompose={() => controller.setIsComposeOpen(false)}
              onLoadReceivers={ensureReceivers}
              onOpenMessage={onOpenMessage}
              onMarkMessageRead={onMarkMessageRead}
              onDownloadAttachment={onDownloadAttachment}
              onSendMessage={onSendMessage}
              onDeleteMessage={onDeleteMessage}
              activeUsername={activeUsername}
              activeProfileName={activeProfileName}
              savedAccounts={savedAccounts}
              onSwitchAccount={onSwitchAccount}
              isLoading={isLoadingMessages}
              lang={lang}
              t={t}
              onSubViewChange={controller.setIsReaderOverlayOpen}
            />
          </div>
        </div>
      )}

      <UiScreen
        isSubView
        isOpen={mode === 'subview-messages'}
        onClose={onCloseSubview}
        title={t.messagesInbox}
        backLabel={t.backAction}
        isReceded={hasOverlay}
        trailing={renderComposeButton()}
      >
        <div className="flex flex-col gap-3">
          <UiSegmentedControl<'inbox' | 'sent'>
            value={currentFolder}
            onChange={setCurrentFolder}
            options={[
              { id: 'inbox', label: t.messagesInbox },
              { id: 'sent', label: pickText(lang, { pl: 'Wysłane', en: 'Sent' }) }
            ]}
          />
          <div className={folderTransition}>
            <MessagesView
              mode="messages"
              folder={displayedFolder}
              messages={displayedFolder === 'sent' ? sentMessages : messages}
              announcements={announcements}
              receivers={receivers}
              isComposeOpen={composePropForView(mode === 'subview-messages')}
              onCloseCompose={() => controller.setIsComposeOpen(false)}
              onLoadReceivers={ensureReceivers}
              onOpenMessage={onOpenMessage}
              onMarkMessageRead={onMarkMessageRead}
              onDownloadAttachment={onDownloadAttachment}
            onSendMessage={onSendMessage}
            onDeleteMessage={onDeleteMessage}
            activeUsername={activeUsername}
            activeProfileName={activeProfileName}
            savedAccounts={savedAccounts}
            onSwitchAccount={onSwitchAccount}
            isLoading={isLoadingMessages}
            lang={lang}
            t={t}
              onSubViewChange={controller.setIsReaderOverlayOpen}
            />
          </div>
        </div>
      </UiScreen>

      <UiScreen
        isSubView
        isOpen={mode === 'subview-announcements'}
        onClose={onCloseSubview}
        title={t.messagesAnnouncements}
        backLabel={t.backAction}
        isReceded={hasOverlay}
      >
        <MessagesView
          mode="announcements"
          messages={messages}
          announcements={announcements}
          receivers={receivers}
          isComposeOpen={false}
          onOpenMessage={onOpenMessage}
          onMarkMessageRead={onMarkMessageRead}
          onDownloadAttachment={onDownloadAttachment}
          onSendMessage={onSendMessage}
          isLoading={isLoadingMessages}
          lang={lang}
          t={t}
          onSubViewChange={controller.setIsReaderOverlayOpen}
        />
      </UiScreen>
    </>
  )
}
