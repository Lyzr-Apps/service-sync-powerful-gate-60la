'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  RiChat3Line,
  RiMailLine,
  RiWhatsappLine,
  RiSendPlaneFill,
  RiCustomerService2Line,
  RiTimeLine,
  RiCheckDoubleLine,
  RiBarChartLine,
  RiUserLine,
  RiArrowDownSLine,
  RiArrowUpSLine,
  RiEditLine,
  RiCheckLine,
  RiCloseLine,
  RiInformationLine,
  RiRefreshLine,
  RiSearchLine,
  RiMore2Fill,
  RiFileTextLine,
  RiStarLine,
  RiLoader4Line,
} from 'react-icons/ri'

// ─── Agent IDs ───────────────────────────────────────────────────────────────

const AGENT_IDS = {
  MANAGER: '699318fdb3c66312fa478bf9',
  ORDER_TRACKING: '699318df1642f60bc6632831',
  RETURNS_REFUNDS: '699318df2d8606437b77b60f',
  EMAIL_COMPOSER: '699318fd25f124ed75877452',
} as const

// ─── Types ───────────────────────────────────────────────────────────────────

interface ManagerResponse {
  routed_to?: string
  channel?: string
  customer_query_summary?: string
  response_message?: string
  internal_notes?: string
  suggested_followup?: string
}

interface EmailResponse {
  subject_line?: string
  greeting?: string
  email_body?: string
  closing?: string
  full_email?: string
  reference_numbers?: string
  tone?: string
}

interface ChatMessage {
  role: 'user' | 'agent'
  content: string
  metadata?: ManagerResponse
  timestamp: string
}

interface ConversationEntry {
  id: number
  channel: 'chat' | 'email' | 'whatsapp'
  customerName: string
  preview: string
  timestamp: string
  unread: boolean
}

interface MetricsData {
  totalConversations: number
  avgResponseTime: string
  resolutionRate: number
  activeChannels: number
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function parseAgentResponse(result: any) {
  let parsed = result?.response?.result
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed)
    } catch {
      return { response_message: parsed }
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    const rawText = result?.response?.message || result?.raw_response || ''
    if (typeof rawText === 'string') {
      try {
        parsed = JSON.parse(rawText)
      } catch {
        return { response_message: rawText }
      }
    }
  }
  return parsed || {}
}

function formatTimestamp(d: string) {
  try {
    const date = new Date(d)
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

// ─── Mock Data ───────────────────────────────────────────────────────────────

const MOCK_CONVERSATIONS: ConversationEntry[] = [
  { id: 1, channel: 'chat', customerName: 'Eleanor Whitfield', preview: 'Where is my order #4821?', timestamp: '10:24 AM', unread: true },
  { id: 2, channel: 'email', customerName: 'Marcus Harrington', preview: 'Request for refund on damaged item', timestamp: '9:47 AM', unread: true },
  { id: 3, channel: 'whatsapp', customerName: 'Sofia Castellano', preview: 'Need tracking update for shipment', timestamp: '9:12 AM', unread: false },
  { id: 4, channel: 'chat', customerName: 'James Pemberton', preview: 'How do I return a gift item?', timestamp: 'Yesterday', unread: false },
  { id: 5, channel: 'email', customerName: 'Arabella Thornton', preview: 'Billing discrepancy inquiry', timestamp: 'Yesterday', unread: false },
  { id: 6, channel: 'whatsapp', customerName: 'Oliver Kensington', preview: 'Product availability question', timestamp: '2 days ago', unread: false },
]

const MOCK_METRICS: MetricsData = {
  totalConversations: 147,
  avgResponseTime: '1.4 min',
  resolutionRate: 94,
  activeChannels: 3,
}

const SAMPLE_CHAT_MESSAGES: ChatMessage[] = [
  {
    role: 'user',
    content: 'Hello, I need to check the status of my order #ORD-7829. It was supposed to arrive last week.',
    timestamp: new Date(Date.now() - 300000).toISOString(),
  },
  {
    role: 'agent',
    content: 'I understand your concern about order #ORD-7829. I have routed your inquiry to our Order & Tracking Specialist. Your order is currently in transit via FedEx (tracking: FX928374651). The estimated delivery is within the next 2 business days. We apologize for the delay, which was caused by a weather-related hold at the regional distribution center.',
    metadata: {
      routed_to: 'Order & Tracking Specialist',
      channel: 'Chat',
      customer_query_summary: 'Customer inquiring about delayed order #ORD-7829',
      response_message: 'Your order #ORD-7829 is in transit via FedEx. Estimated delivery within 2 business days.',
      internal_notes: 'Order delayed due to weather at regional hub. Customer may be eligible for shipping credit if not delivered by Friday.',
      suggested_followup: 'Offer shipping credit if delivery exceeds 2 more business days. Follow up with carrier for priority handling.',
    },
    timestamp: new Date(Date.now() - 240000).toISOString(),
  },
  {
    role: 'user',
    content: 'Can I get a refund if it does not arrive by Friday?',
    timestamp: new Date(Date.now() - 180000).toISOString(),
  },
  {
    role: 'agent',
    content: 'Absolutely. If your order does not arrive by Friday, you are eligible for a full shipping refund or a 15% store credit as compensation. I have flagged your order for priority monitoring. Our Returns & Refunds team will automatically process the shipping refund if the delivery deadline is missed. You will receive an email confirmation either way.',
    metadata: {
      routed_to: 'Returns & Refunds Specialist',
      channel: 'Chat',
      customer_query_summary: 'Customer requesting refund if order #ORD-7829 not delivered by Friday',
      response_message: 'You are eligible for a full shipping refund or 15% store credit if delivery is missed.',
      internal_notes: 'Customer escalation risk - moderate. Preemptively offer shipping credit. Flag for Friday follow-up.',
      suggested_followup: 'Monitor delivery status Friday. Auto-process shipping refund if undelivered.',
    },
    timestamp: new Date(Date.now() - 120000).toISOString(),
  },
]

const SAMPLE_WHATSAPP_MESSAGES: ChatMessage[] = [
  {
    role: 'user',
    content: 'Hi, I want to return item from order #ORD-5516',
    timestamp: new Date(Date.now() - 200000).toISOString(),
  },
  {
    role: 'agent',
    content: 'Hi there! I can help with your return for order #ORD-5516. Your item is within the 30-day return window and is eligible for a full refund. Here is what to do:\n\n1. Pack the item in its original packaging\n2. Print the prepaid return label (sent to your email)\n3. Drop it off at any FedEx location\n\nRefund processes within 5-7 business days after we receive it.',
    metadata: {
      routed_to: 'Returns & Refunds Specialist',
      channel: 'WhatsApp',
      customer_query_summary: 'Customer wants to return item from order #ORD-5516',
      response_message: 'Your item is eligible for return. Pack it up and use the prepaid label sent to your email.',
      internal_notes: 'Standard return. Item within return window. Prepaid label generated.',
      suggested_followup: 'Send return label via email. Check back in 7 days for return receipt.',
    },
    timestamp: new Date(Date.now() - 160000).toISOString(),
  },
]

const SAMPLE_EMAIL_DRAFT: EmailResponse = {
  subject_line: 'Re: Return Request for Order #ORD-5516 - Confirmation & Instructions',
  greeting: 'Dear Mr. Harrington,',
  email_body: 'Thank you for reaching out regarding your return request for Order #ORD-5516.\n\nWe have reviewed your request and are pleased to confirm that your item is eligible for a full refund under our 30-day return policy.\n\nPlease follow these steps to complete your return:\n\n1. Carefully repackage the item in its original packaging\n2. Attach the prepaid return shipping label (included as an attachment)\n3. Drop the package at your nearest FedEx location\n\nOnce we receive and inspect the returned item, your refund of $149.99 will be processed within 5-7 business days to your original payment method.\n\nIf you have any questions during this process, please do not hesitate to reach out.',
  closing: 'Warm regards,\nCustomer Service Team\nHeritage Premium Support',
  full_email: 'Subject: Re: Return Request for Order #ORD-5516 - Confirmation & Instructions\n\nDear Mr. Harrington,\n\nThank you for reaching out regarding your return request for Order #ORD-5516.\n\nWe have reviewed your request and are pleased to confirm that your item is eligible for a full refund under our 30-day return policy.\n\nPlease follow these steps to complete your return:\n\n1. Carefully repackage the item in its original packaging\n2. Attach the prepaid return shipping label (included as an attachment)\n3. Drop the package at your nearest FedEx location\n\nOnce we receive and inspect the returned item, your refund of $149.99 will be processed within 5-7 business days to your original payment method.\n\nIf you have any questions during this process, please do not hesitate to reach out.\n\nWarm regards,\nCustomer Service Team\nHeritage Premium Support',
  reference_numbers: 'ORD-5516, RET-2847',
  tone: 'Professional',
}

// ─── Sub-Components ──────────────────────────────────────────────────────────

function ChannelIcon({ channel, className }: { channel: string; className?: string }) {
  const cls = className || 'w-4 h-4'
  if (channel === 'chat') return <RiChat3Line className={cls} />
  if (channel === 'email') return <RiMailLine className={cls} />
  if (channel === 'whatsapp') return <RiWhatsappLine className={cls} />
  return <RiChat3Line className={cls} />
}

function MetricCard({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string | number; sub?: string }) {
  return (
    <Card className="bg-card shadow-md hover:shadow-lg transition-shadow duration-300">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-sans text-muted-foreground uppercase tracking-wider mb-1">{label}</p>
            <p className="text-2xl font-serif font-bold text-foreground">{value}</p>
            {sub && <p className="text-xs font-sans text-muted-foreground mt-1">{sub}</p>}
          </div>
          <div className="p-2.5 rounded-lg bg-primary/10 text-primary">{icon}</div>
        </div>
      </CardContent>
    </Card>
  )
}

function InternalNotesPanel({
  metadata,
  isOpen,
  onToggle,
}: {
  metadata?: ManagerResponse
  isOpen: boolean
  onToggle: () => void
}) {
  if (!metadata) return null
  return (
    <Collapsible open={isOpen} onOpenChange={onToggle}>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="sm" className="w-full flex items-center justify-between px-4 py-2 text-xs font-sans uppercase tracking-wider text-muted-foreground hover:text-foreground">
          <span className="flex items-center gap-2">
            <RiInformationLine className="w-3.5 h-3.5" />
            Internal Notes & Routing
          </span>
          {isOpen ? <RiArrowUpSLine className="w-4 h-4" /> : <RiArrowDownSLine className="w-4 h-4" />}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="px-4 pb-4 space-y-3">
          {metadata.routed_to && (
            <div>
              <p className="text-xs font-sans font-medium text-muted-foreground mb-1">Routed To</p>
              <Badge variant="outline" className="text-xs font-sans">{metadata.routed_to}</Badge>
            </div>
          )}
          {metadata.customer_query_summary && (
            <div>
              <p className="text-xs font-sans font-medium text-muted-foreground mb-1">Query Summary</p>
              <p className="text-sm font-sans text-foreground">{metadata.customer_query_summary}</p>
            </div>
          )}
          {metadata.internal_notes && (
            <div>
              <p className="text-xs font-sans font-medium text-muted-foreground mb-1">Internal Notes</p>
              <div className="text-sm font-sans text-foreground bg-muted/50 rounded-md p-3">{renderMarkdown(metadata.internal_notes)}</div>
            </div>
          )}
          {metadata.suggested_followup && (
            <div>
              <p className="text-xs font-sans font-medium text-muted-foreground mb-1">Suggested Follow-up</p>
              <div className="text-sm font-sans text-foreground bg-muted/50 rounded-md p-3">{renderMarkdown(metadata.suggested_followup)}</div>
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

function ChatBubble({ msg, isWhatsApp }: { msg: ChatMessage; isWhatsApp?: boolean }) {
  const isUser = msg.role === 'user'
  const [showNotes, setShowNotes] = useState(false)

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-4`}>
      <div className={`max-w-[80%] ${isUser ? 'order-2' : 'order-1'}`}>
        <div
          className={`rounded-2xl px-4 py-3 text-sm font-sans shadow-sm ${
            isUser
              ? 'bg-primary text-primary-foreground rounded-br-md'
              : isWhatsApp
                ? 'bg-emerald-50 text-foreground border border-emerald-200 rounded-bl-md'
                : 'bg-card text-card-foreground border border-border/40 rounded-bl-md'
          }`}
        >
          {renderMarkdown(msg.content ?? '')}
        </div>
        <div className={`flex items-center gap-2 mt-1 ${isUser ? 'justify-end' : 'justify-start'}`}>
          <span className="text-[10px] font-sans text-muted-foreground">{formatTimestamp(msg.timestamp)}</span>
          {isUser && <RiCheckDoubleLine className="w-3 h-3 text-primary/60" />}
          {!isUser && msg.metadata?.routed_to && (
            <Badge variant="secondary" className="text-[10px] font-sans px-1.5 py-0">
              {msg.metadata.routed_to}
            </Badge>
          )}
        </div>
        {!isUser && msg.metadata && (
          <div className="mt-2">
            <InternalNotesPanel metadata={msg.metadata} isOpen={showNotes} onToggle={() => setShowNotes(!showNotes)} />
            {msg.metadata.suggested_followup && !showNotes && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {msg.metadata.suggested_followup.split(/[.;]/).filter(s => s.trim().length > 5).slice(0, 3).map((s, i) => (
                  <Badge key={i} variant="outline" className="text-[10px] font-sans cursor-pointer hover:bg-primary/10 transition-colors">
                    {s.trim().length > 50 ? s.trim().slice(0, 47) + '...' : s.trim()}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function ConversationSidebar({
  conversations,
  selected,
  onSelect,
  searchQuery,
  onSearchChange,
}: {
  conversations: ConversationEntry[]
  selected: number | null
  onSelect: (id: number) => void
  searchQuery: string
  onSearchChange: (v: string) => void
}) {
  const filtered = conversations.filter(
    (c) =>
      c.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.preview.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div className="flex flex-col h-full">
      <div className="p-3">
        <div className="relative">
          <RiSearchLine className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search conversations..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-9 text-sm font-sans h-9 bg-background"
          />
        </div>
      </div>
      <Separator />
      <ScrollArea className="flex-1">
        <div className="p-2 space-y-1">
          {filtered.map((conv) => (
            <button
              key={conv.id}
              onClick={() => onSelect(conv.id)}
              className={`w-full text-left p-3 rounded-lg transition-all duration-200 ${
                selected === conv.id ? 'bg-primary/10 border border-primary/20' : 'hover:bg-muted/60'
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                <ChannelIcon channel={conv.channel} className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="font-serif font-semibold text-sm text-foreground truncate flex-1">{conv.customerName}</span>
                {conv.unread && <div className="w-2 h-2 rounded-full bg-primary" />}
              </div>
              <p className="text-xs font-sans text-muted-foreground truncate">{conv.preview}</p>
              <p className="text-[10px] font-sans text-muted-foreground/70 mt-1">{conv.timestamp}</p>
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="text-center text-xs font-sans text-muted-foreground py-8">No conversations found</p>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}

function EmailPanel({
  emailDraft,
  emailForm,
  setEmailForm,
  onGenerate,
  isLoading,
  errorMsg,
  isEditing,
  setIsEditing,
  showApproved,
  setShowApproved,
  sampleDataOn,
}: {
  emailDraft: EmailResponse | null
  emailForm: { customerName: string; customerEmail: string; subject: string; body: string }
  setEmailForm: React.Dispatch<React.SetStateAction<{ customerName: string; customerEmail: string; subject: string; body: string }>>
  onGenerate: () => void
  isLoading: boolean
  errorMsg: string
  isEditing: boolean
  setIsEditing: (v: boolean) => void
  showApproved: boolean
  setShowApproved: (v: boolean) => void
  sampleDataOn: boolean
}) {
  const [editedEmail, setEditedEmail] = useState('')

  useEffect(() => {
    if (emailDraft?.full_email) {
      setEditedEmail(emailDraft.full_email)
    }
  }, [emailDraft?.full_email])

  const displayEmail = isEditing ? editedEmail : (emailDraft?.full_email ?? '')

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-full">
      {/* Left: Compose */}
      <div className="flex flex-col gap-4">
        <h3 className="font-serif font-semibold text-lg text-foreground">Compose Email</h3>
        <div className="space-y-3">
          <div>
            <Label className="text-xs font-sans text-muted-foreground mb-1">Customer Name</Label>
            <Input
              placeholder="e.g. Marcus Harrington"
              value={emailForm.customerName}
              onChange={(e) => setEmailForm((prev) => ({ ...prev, customerName: e.target.value }))}
              className="font-sans text-sm"
            />
          </div>
          <div>
            <Label className="text-xs font-sans text-muted-foreground mb-1">Customer Email</Label>
            <Input
              placeholder="e.g. marcus@example.com"
              value={emailForm.customerEmail}
              onChange={(e) => setEmailForm((prev) => ({ ...prev, customerEmail: e.target.value }))}
              className="font-sans text-sm"
            />
          </div>
          <div>
            <Label className="text-xs font-sans text-muted-foreground mb-1">Subject / Topic</Label>
            <Input
              placeholder="e.g. Return request for Order #ORD-5516"
              value={emailForm.subject}
              onChange={(e) => setEmailForm((prev) => ({ ...prev, subject: e.target.value }))}
              className="font-sans text-sm"
            />
          </div>
          <div>
            <Label className="text-xs font-sans text-muted-foreground mb-1">Message Body / Issue</Label>
            <Textarea
              placeholder="Describe the customer's issue and what the email should address..."
              value={emailForm.body}
              onChange={(e) => setEmailForm((prev) => ({ ...prev, body: e.target.value }))}
              rows={6}
              className="font-sans text-sm resize-none"
            />
          </div>
          <Button
            onClick={onGenerate}
            disabled={isLoading || (!emailForm.subject.trim() && !emailForm.body.trim())}
            className="w-full font-sans"
          >
            {isLoading ? (
              <span className="flex items-center gap-2">
                <RiLoader4Line className="w-4 h-4 animate-spin" />
                Generating Draft...
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <RiFileTextLine className="w-4 h-4" />
                Generate Email Draft
              </span>
            )}
          </Button>
          {errorMsg && (
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm font-sans">
              {errorMsg}
            </div>
          )}
        </div>
      </div>

      {/* Right: Preview */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="font-serif font-semibold text-lg text-foreground">Email Preview</h3>
          {emailDraft && (
            <div className="flex items-center gap-2">
              {emailDraft.tone && <Badge variant="secondary" className="text-xs font-sans">{emailDraft.tone}</Badge>}
              {emailDraft.reference_numbers && (
                <Badge variant="outline" className="text-xs font-sans">Ref: {emailDraft.reference_numbers}</Badge>
              )}
            </div>
          )}
        </div>

        {emailDraft || sampleDataOn ? (
          <Card className="flex-1 shadow-md">
            <CardContent className="p-5 space-y-4">
              {/* Subject line */}
              <div className="border-b border-border/40 pb-3">
                <p className="text-xs font-sans text-muted-foreground">Subject</p>
                <p className="font-serif font-semibold text-foreground">{emailDraft?.subject_line ?? 'No subject'}</p>
              </div>

              {/* Email body */}
              <ScrollArea className="max-h-[340px]">
                {isEditing ? (
                  <Textarea
                    value={editedEmail}
                    onChange={(e) => setEditedEmail(e.target.value)}
                    rows={14}
                    className="font-sans text-sm resize-none"
                  />
                ) : (
                  <div className="font-sans text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                    {displayEmail || 'No email content generated yet.'}
                  </div>
                )}
              </ScrollArea>

              {/* Actions */}
              <div className="flex items-center gap-2 pt-2 border-t border-border/40">
                {isEditing ? (
                  <>
                    <Button
                      size="sm"
                      onClick={() => setIsEditing(false)}
                      className="font-sans text-xs"
                    >
                      <RiCheckLine className="w-3.5 h-3.5 mr-1" /> Save
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditedEmail(emailDraft?.full_email ?? '')
                        setIsEditing(false)
                      }}
                      className="font-sans text-xs"
                    >
                      <RiCloseLine className="w-3.5 h-3.5 mr-1" /> Discard
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setIsEditing(true)}
                      className="font-sans text-xs"
                    >
                      <RiEditLine className="w-3.5 h-3.5 mr-1" /> Edit Draft
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => setShowApproved(true)}
                      className="font-sans text-xs"
                    >
                      <RiCheckDoubleLine className="w-3.5 h-3.5 mr-1" /> Approve & Send
                    </Button>
                  </>
                )}
              </div>

              {showApproved && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-sans flex items-center gap-2">
                  <RiCheckDoubleLine className="w-4 h-4" />
                  Email approved and queued for delivery.
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card className="flex-1 shadow-md flex items-center justify-center">
            <CardContent className="text-center py-16">
              <RiMailLine className="w-12 h-12 mx-auto text-muted-foreground/40 mb-3" />
              <p className="font-serif text-lg text-muted-foreground">No draft generated yet</p>
              <p className="text-sm font-sans text-muted-foreground/70 mt-1">Fill in the form and click Generate to create an email draft</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

function AgentStatusPanel({ activeAgentId }: { activeAgentId: string | null }) {
  const agents = [
    { id: AGENT_IDS.MANAGER, name: 'Customer Service Manager', purpose: 'Routes queries to specialists, aggregates responses' },
    { id: AGENT_IDS.ORDER_TRACKING, name: 'Order & Tracking Specialist', purpose: 'Order status, tracking, delivery estimates' },
    { id: AGENT_IDS.RETURNS_REFUNDS, name: 'Returns & Refunds Specialist', purpose: 'Returns, refunds, policy info' },
    { id: AGENT_IDS.EMAIL_COMPOSER, name: 'Email Composer', purpose: 'Professional email draft generation' },
  ]

  return (
    <Card className="bg-card shadow-md">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-serif flex items-center gap-2">
          <RiCustomerService2Line className="w-4 h-4 text-primary" />
          Agent Network
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {agents.map((agent) => {
            const isActive = activeAgentId === agent.id
            return (
              <div
                key={agent.id}
                className={`flex items-start gap-2.5 p-3 rounded-lg border transition-all duration-200 ${
                  isActive ? 'border-primary/40 bg-primary/5' : 'border-border/30 bg-background/50'
                }`}
              >
                <div className={`mt-0.5 w-2 h-2 rounded-full flex-shrink-0 ${isActive ? 'bg-primary animate-pulse' : 'bg-muted-foreground/30'}`} />
                <div className="min-w-0">
                  <p className="text-xs font-sans font-medium text-foreground truncate">{agent.name}</p>
                  <p className="text-[10px] font-sans text-muted-foreground leading-snug mt-0.5">{agent.purpose}</p>
                </div>
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function Page() {
  // State
  const [activeChannel, setActiveChannel] = useState<'chat' | 'email' | 'whatsapp'>('chat')
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [whatsappMessages, setWhatsappMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [whatsappInput, setWhatsappInput] = useState('')
  const [emailDraft, setEmailDraft] = useState<EmailResponse | null>(null)
  const [emailForm, setEmailForm] = useState({ customerName: '', customerEmail: '', subject: '', body: '' })
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [selectedConversation, setSelectedConversation] = useState<number | null>(null)
  const [showInternalNotes, setShowInternalNotes] = useState(false)
  const [sampleDataOn, setSampleDataOn] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [showApproved, setShowApproved] = useState(false)
  const [sidebarSearch, setSidebarSearch] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(true)

  const chatEndRef = useRef<HTMLDivElement>(null)
  const whatsappEndRef = useRef<HTMLDivElement>(null)

  // Sample data toggle
  useEffect(() => {
    if (sampleDataOn) {
      setChatMessages(SAMPLE_CHAT_MESSAGES)
      setWhatsappMessages(SAMPLE_WHATSAPP_MESSAGES)
      setEmailDraft(SAMPLE_EMAIL_DRAFT)
      setEmailForm({
        customerName: 'Marcus Harrington',
        customerEmail: 'marcus@example.com',
        subject: 'Return request for Order #ORD-5516',
        body: 'Customer reports receiving a damaged item and requests a full refund. Item was a leather briefcase, order placed 2 weeks ago.',
      })
    } else {
      setChatMessages([])
      setWhatsappMessages([])
      setEmailDraft(null)
      setEmailForm({ customerName: '', customerEmail: '', subject: '', body: '' })
      setShowApproved(false)
      setIsEditing(false)
    }
  }, [sampleDataOn])

  // Auto-scroll
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages])

  useEffect(() => {
    whatsappEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [whatsappMessages])

  // Chat send handler
  const handleChatSend = useCallback(async () => {
    const msg = chatInput.trim()
    if (!msg || isLoading) return
    setChatInput('')
    setErrorMsg('')
    setShowApproved(false)

    const userMsg: ChatMessage = {
      role: 'user',
      content: msg,
      timestamp: new Date().toISOString(),
    }
    setChatMessages((prev) => [...prev, userMsg])
    setIsLoading(true)
    setActiveAgentId(AGENT_IDS.MANAGER)

    try {
      const result = await callAIAgent(`[Channel: Chat] Customer says: ${msg}`, AGENT_IDS.MANAGER)
      const parsed: ManagerResponse = parseAgentResponse(result)
      const agentMsg: ChatMessage = {
        role: 'agent',
        content: parsed?.response_message ?? 'I received your message. Let me look into this for you.',
        metadata: parsed,
        timestamp: new Date().toISOString(),
      }
      setChatMessages((prev) => [...prev, agentMsg])
    } catch {
      setErrorMsg('Failed to get a response. Please try again.')
    } finally {
      setIsLoading(false)
      setActiveAgentId(null)
    }
  }, [chatInput, isLoading])

  // WhatsApp send handler
  const handleWhatsappSend = useCallback(async () => {
    const msg = whatsappInput.trim()
    if (!msg || isLoading) return
    setWhatsappInput('')
    setErrorMsg('')

    const userMsg: ChatMessage = {
      role: 'user',
      content: msg,
      timestamp: new Date().toISOString(),
    }
    setWhatsappMessages((prev) => [...prev, userMsg])
    setIsLoading(true)
    setActiveAgentId(AGENT_IDS.MANAGER)

    try {
      const result = await callAIAgent(`[Channel: WhatsApp] Customer says: ${msg}`, AGENT_IDS.MANAGER)
      const parsed: ManagerResponse = parseAgentResponse(result)
      const agentMsg: ChatMessage = {
        role: 'agent',
        content: parsed?.response_message ?? 'Thanks for messaging! Let me check on that for you.',
        metadata: parsed,
        timestamp: new Date().toISOString(),
      }
      setWhatsappMessages((prev) => [...prev, agentMsg])
    } catch {
      setErrorMsg('Failed to get a response. Please try again.')
    } finally {
      setIsLoading(false)
      setActiveAgentId(null)
    }
  }, [whatsappInput, isLoading])

  // Email generate handler
  const handleEmailGenerate = useCallback(async () => {
    if (isLoading) return
    setErrorMsg('')
    setShowApproved(false)
    setIsEditing(false)
    setIsLoading(true)
    setActiveAgentId(AGENT_IDS.EMAIL_COMPOSER)

    try {
      const prompt = `Compose a professional customer service email reply. Customer: ${emailForm.customerName || 'Valued Customer'}, Subject: ${emailForm.subject || 'Customer Inquiry'}, Issue: ${emailForm.body || 'General inquiry'}`
      const result = await callAIAgent(prompt, AGENT_IDS.EMAIL_COMPOSER)
      const parsed: EmailResponse = parseAgentResponse(result)
      setEmailDraft(parsed)
    } catch {
      setErrorMsg('Failed to generate email draft. Please try again.')
    } finally {
      setIsLoading(false)
      setActiveAgentId(null)
    }
  }, [isLoading, emailForm])

  // Metrics display
  const metrics = MOCK_METRICS

  // Displayed conversations
  const displayedConversations = MOCK_CONVERSATIONS

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <header className="bg-card border-b border-border/40 shadow-sm">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary text-primary-foreground shadow-md">
              <RiCustomerService2Line className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-serif text-xl sm:text-2xl font-bold text-foreground tracking-tight">Omni-Channel Customer Service Hub</h1>
              <p className="text-xs font-sans text-muted-foreground">Unified support across Chat, Email & WhatsApp</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Label htmlFor="sample-toggle" className="text-xs font-sans text-muted-foreground hidden sm:inline">Sample Data</Label>
            <Switch id="sample-toggle" checked={sampleDataOn} onCheckedChange={setSampleDataOn} />
          </div>
        </div>
      </header>

      {/* ── Main Layout ────────────────────────────────────────────────── */}
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6">
        <div className="flex gap-6">
          {/* ── Sidebar ──────────────────────────────────────────────── */}
          <aside className={`${sidebarOpen ? 'w-72 min-w-[288px]' : 'w-0 min-w-0 overflow-hidden'} hidden lg:block transition-all duration-300`}>
            <Card className="h-[600px] shadow-md">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-serif flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <RiTimeLine className="w-4 h-4 text-primary" />
                    Recent Conversations
                  </span>
                  <Badge variant="secondary" className="text-[10px] font-sans">{displayedConversations.length}</Badge>
                </CardTitle>
              </CardHeader>
              <ConversationSidebar
                conversations={displayedConversations}
                selected={selectedConversation}
                onSelect={setSelectedConversation}
                searchQuery={sidebarSearch}
                onSearchChange={setSidebarSearch}
              />
            </Card>
          </aside>

          {/* ── Main Content ─────────────────────────────────────────── */}
          <main className="flex-1 min-w-0">
            <Tabs value={activeChannel} onValueChange={(v) => setActiveChannel(v as 'chat' | 'email' | 'whatsapp')}>
              <TabsList className="w-full grid grid-cols-3 mb-4 bg-card shadow-sm">
                <TabsTrigger value="chat" className="font-sans text-sm gap-2">
                  <RiChat3Line className="w-4 h-4" />
                  <span className="hidden sm:inline">Website Chat</span>
                  <span className="sm:hidden">Chat</span>
                </TabsTrigger>
                <TabsTrigger value="email" className="font-sans text-sm gap-2">
                  <RiMailLine className="w-4 h-4" />
                  <span className="hidden sm:inline">Email</span>
                  <span className="sm:hidden">Email</span>
                </TabsTrigger>
                <TabsTrigger value="whatsapp" className="font-sans text-sm gap-2">
                  <RiWhatsappLine className="w-4 h-4" />
                  <span className="hidden sm:inline">WhatsApp</span>
                  <span className="sm:hidden">WA</span>
                </TabsTrigger>
              </TabsList>

              {/* ── Chat Tab ─────────────────────────────────────────── */}
              <TabsContent value="chat">
                <Card className="shadow-md">
                  <CardHeader className="pb-2 border-b border-border/30">
                    <div className="flex items-center justify-between">
                      <CardTitle className="font-serif text-base flex items-center gap-2">
                        <RiChat3Line className="w-4 h-4 text-primary" />
                        Live Chat
                      </CardTitle>
                      {isLoading && activeChannel === 'chat' && (
                        <Badge variant="secondary" className="text-[10px] font-sans animate-pulse">
                          <RiLoader4Line className="w-3 h-3 mr-1 animate-spin" /> Agent typing...
                        </Badge>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    {/* Messages */}
                    <ScrollArea className="h-[420px] px-4 pt-4">
                      {chatMessages.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-full text-center py-20">
                          <RiChat3Line className="w-12 h-12 text-muted-foreground/30 mb-3" />
                          <p className="font-serif text-lg text-muted-foreground">Start a conversation</p>
                          <p className="text-sm font-sans text-muted-foreground/70 mt-1 max-w-xs">Type a customer inquiry below. The Manager Agent will route it to the right specialist.</p>
                        </div>
                      ) : (
                        chatMessages.map((msg, i) => <ChatBubble key={i} msg={msg} />)
                      )}
                      <div ref={chatEndRef} />
                    </ScrollArea>

                    {/* Input */}
                    <div className="border-t border-border/30 p-4">
                      {errorMsg && activeChannel === 'chat' && (
                        <div className="mb-3 p-2.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs font-sans">{errorMsg}</div>
                      )}
                      <div className="flex items-center gap-2">
                        <Input
                          placeholder="Type a customer message..."
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleChatSend() } }}
                          disabled={isLoading}
                          className="font-sans text-sm flex-1"
                        />
                        <Button onClick={handleChatSend} disabled={isLoading || !chatInput.trim()} size="icon" className="shrink-0">
                          {isLoading && activeChannel === 'chat' ? <RiLoader4Line className="w-4 h-4 animate-spin" /> : <RiSendPlaneFill className="w-4 h-4" />}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* ── Email Tab ────────────────────────────────────────── */}
              <TabsContent value="email">
                <Card className="shadow-md">
                  <CardHeader className="pb-2 border-b border-border/30">
                    <CardTitle className="font-serif text-base flex items-center gap-2">
                      <RiMailLine className="w-4 h-4 text-primary" />
                      Email Composer
                    </CardTitle>
                    <CardDescription className="text-xs font-sans">Generate professional email drafts with AI assistance</CardDescription>
                  </CardHeader>
                  <CardContent className="p-6">
                    <EmailPanel
                      emailDraft={emailDraft}
                      emailForm={emailForm}
                      setEmailForm={setEmailForm}
                      onGenerate={handleEmailGenerate}
                      isLoading={isLoading && activeChannel === 'email'}
                      errorMsg={activeChannel === 'email' ? errorMsg : ''}
                      isEditing={isEditing}
                      setIsEditing={setIsEditing}
                      showApproved={showApproved}
                      setShowApproved={setShowApproved}
                      sampleDataOn={sampleDataOn}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              {/* ── WhatsApp Tab ──────────────────────────────────────── */}
              <TabsContent value="whatsapp">
                <Card className="shadow-md">
                  <CardHeader className="pb-2 border-b border-border/30">
                    <div className="flex items-center justify-between">
                      <CardTitle className="font-serif text-base flex items-center gap-2">
                        <RiWhatsappLine className="w-4 h-4 text-emerald-600" />
                        WhatsApp Support
                      </CardTitle>
                      {isLoading && activeChannel === 'whatsapp' && (
                        <Badge className="text-[10px] font-sans bg-emerald-100 text-emerald-700 border-emerald-200 animate-pulse">
                          <RiLoader4Line className="w-3 h-3 mr-1 animate-spin" /> Agent typing...
                        </Badge>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    {/* WhatsApp styled background */}
                    <div className="bg-[#f0ebe3]">
                      <ScrollArea className="h-[420px] px-4 pt-4">
                        {whatsappMessages.length === 0 ? (
                          <div className="flex flex-col items-center justify-center h-full text-center py-20">
                            <RiWhatsappLine className="w-12 h-12 text-emerald-300 mb-3" />
                            <p className="font-serif text-lg text-emerald-800/70">WhatsApp Support</p>
                            <p className="text-sm font-sans text-emerald-800/50 mt-1 max-w-xs">Send a message to start a WhatsApp-style support conversation.</p>
                          </div>
                        ) : (
                          whatsappMessages.map((msg, i) => <ChatBubble key={i} msg={msg} isWhatsApp />)
                        )}
                        <div ref={whatsappEndRef} />
                      </ScrollArea>
                    </div>

                    {/* WhatsApp Input */}
                    <div className="border-t border-border/30 p-4 bg-card">
                      {errorMsg && activeChannel === 'whatsapp' && (
                        <div className="mb-3 p-2.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs font-sans">{errorMsg}</div>
                      )}
                      <div className="flex items-center gap-2">
                        <Input
                          placeholder="Type a WhatsApp message..."
                          value={whatsappInput}
                          onChange={(e) => setWhatsappInput(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleWhatsappSend() } }}
                          disabled={isLoading}
                          className="font-sans text-sm flex-1"
                        />
                        <Button onClick={handleWhatsappSend} disabled={isLoading || !whatsappInput.trim()} size="icon" className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white">
                          {isLoading && activeChannel === 'whatsapp' ? <RiLoader4Line className="w-4 h-4 animate-spin" /> : <RiSendPlaneFill className="w-4 h-4" />}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </main>
        </div>

        {/* ── Metrics Row ──────────────────────────────────────────────── */}
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            icon={<RiChat3Line className="w-5 h-5" />}
            label="Conversations Today"
            value={metrics.totalConversations}
            sub="+12% from yesterday"
          />
          <MetricCard
            icon={<RiTimeLine className="w-5 h-5" />}
            label="Avg Response Time"
            value={metrics.avgResponseTime}
            sub="Across all channels"
          />
          <MetricCard
            icon={<RiStarLine className="w-5 h-5" />}
            label="Resolution Rate"
            value={`${metrics.resolutionRate}%`}
            sub="30-day rolling average"
          />
          <MetricCard
            icon={<RiBarChartLine className="w-5 h-5" />}
            label="Active Channels"
            value={metrics.activeChannels}
            sub="Chat, Email, WhatsApp"
          />
        </div>

        {/* ── Agent Status ─────────────────────────────────────────────── */}
        <div className="mt-6">
          <AgentStatusPanel activeAgentId={activeAgentId} />
        </div>
      </div>
    </div>
  )
}
