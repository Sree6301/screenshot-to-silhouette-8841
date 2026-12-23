import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { RotateCcw } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { AlertDialog, AlertDialogContent, AlertDialogTrigger, Switch } from '../../components/ui/overlays'
import { Button, Card, FieldLabel, Input } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/ToastProvider'
import { useApp } from '../../context/AppContext'
import { updatePlatformSettings } from '../../services/adminService'
import { resetLocalDatabase } from '../../services/dbStore'

export function AdminSettingsPage() {
  const { db } = useApp()
  const { pushToast } = useToast()
  const navigate = useNavigate()

  const [platformName, setPlatformName] = useState('')
  const [platformTagline, setPlatformTagline] = useState('')
  const [logoMonogram, setLogoMonogram] = useState('CT')
  const [supportEmail, setSupportEmail] = useState('')
  const [previewDurationSeconds, setPreviewDurationSeconds] = useState('5')
  const [monthlyPriceInr, setMonthlyPriceInr] = useState('599')
  const [annualPriceInr, setAnnualPriceInr] = useState('4999')
  const [razorpayKeyId, setRazorpayKeyId] = useState('')
  const [webhookEnabled, setWebhookEnabled] = useState(true)
  const [autoSyncDefault, setAutoSyncDefault] = useState(true)
  const [emailPrefs, setEmailPrefs] = useState({
    registrationConfirmation: true,
    paymentReceipts: true,
    expiryReminders: true,
    newVideoAlerts: true,
    adminSyncFailureAlerts: true,
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!db) return
    const s = db.settings
    setPlatformName(s.platformName)
    setPlatformTagline(s.platformTagline)
    setLogoMonogram(s.logoMonogram)
    setSupportEmail(s.supportEmail)
    setPreviewDurationSeconds(String(s.previewDurationSeconds))
    setMonthlyPriceInr(String(s.monthlyPriceInr))
    setAnnualPriceInr(String(s.annualPriceInr))
    setRazorpayKeyId(s.razorpayKeyId)
    setWebhookEnabled(s.webhookVerificationEnabled)
    setAutoSyncDefault(s.autoSyncDefaultEnabled)
    setEmailPrefs(s.emailNotifications)
  }, [db?.settings.updatedAt])

  if (!db) return null

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    const res = await updatePlatformSettings({
      platformName,
      platformTagline,
      logoMonogram,
      supportEmail,
      previewDurationSeconds: Number(previewDurationSeconds),
      monthlyPriceInr: Number(monthlyPriceInr),
      annualPriceInr: Number(annualPriceInr),
      razorpayKeyId,
      webhookVerificationEnabled: webhookEnabled,
      autoSyncDefaultEnabled: autoSyncDefault,
      emailNotifications: emailPrefs,
    })
    setSaving(false)
    if (!res.ok) {
      pushToast({ title: 'Could not save settings', description: res.error ?? undefined, tone: 'error' })
      return
    }
    pushToast({ title: 'Platform settings saved', tone: 'success' })
  }

  const handleResetDemo = async () => {
    const res = await resetLocalDatabase()
    if (res.ok) {
      pushToast({ title: 'Local demo data restored', tone: 'info' })
      navigate('/login')
    }
  }

  return (
    <AppShell mode="admin" title="Settings">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="learning-page-heading" style={{ marginBottom: 0 }}>
          <div>
            <span className="learning-eyebrow">CONFIGURATION</span>
            <h1>Platform Settings</h1>
            <p>
              Configure branding, pricing, preview duration, payment verification, and notifications.
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-6">
          <Card className="p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#0f172a] border-b border-[#e2e8f0] pb-3">
              Branding
            </h2>
            <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
              <div>
                <FieldLabel htmlFor="set-name" required>
                  Platform Name
                </FieldLabel>
                <Input id="set-name" value={platformName} onChange={(e) => setPlatformName(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <FieldLabel htmlFor="set-mono">Monogram</FieldLabel>
                <Input
                  id="set-mono"
                  value={logoMonogram}
                  onChange={(e) => setLogoMonogram(e.target.value.slice(0, 3).toUpperCase())}
                  className="mt-1.5"
                />
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="set-tagline">Tagline</FieldLabel>
              <Input id="set-tagline" value={platformTagline} onChange={(e) => setPlatformTagline(e.target.value)} className="mt-1.5" />
            </div>
            <div>
              <FieldLabel htmlFor="set-email">Support Email</FieldLabel>
              <Input id="set-email" type="email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} className="mt-1.5" />
            </div>
          </Card>

          <Card className="p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#0f172a] border-b border-[#e2e8f0] pb-3">
              Access Pricing & Preview Lock
            </h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <FieldLabel htmlFor="set-preview" required hint="Default is 5 seconds.">
                  Preview Duration (sec)
                </FieldLabel>
                <Input
                  id="set-preview"
                  inputMode="numeric"
                  value={previewDurationSeconds}
                  onChange={(e) => setPreviewDurationSeconds(e.target.value.replace(/\D/g, ''))}
                  className="mt-1.5 tabular-nums"
                />
              </div>
              <div>
                <FieldLabel htmlFor="set-monthly" required>
                  Monthly Price (INR)
                </FieldLabel>
                <Input
                  id="set-monthly"
                  inputMode="numeric"
                  value={monthlyPriceInr}
                  onChange={(e) => setMonthlyPriceInr(e.target.value.replace(/\D/g, ''))}
                  className="mt-1.5 tabular-nums"
                />
              </div>
              <div>
                <FieldLabel htmlFor="set-annual" required>
                  Annual Pass (INR)
                </FieldLabel>
                <Input
                  id="set-annual"
                  inputMode="numeric"
                  value={annualPriceInr}
                  onChange={(e) => setAnnualPriceInr(e.target.value.replace(/\D/g, ''))}
                  className="mt-1.5 tabular-nums"
                />
              </div>
            </div>
          </Card>

          <Card className="p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#0f172a] border-b border-[#e2e8f0] pb-3">
              Payment & Sync Configuration
            </h2>
            <div>
              <FieldLabel htmlFor="set-rzp" hint="Local sandbox identifier only. Never paste live Razorpay secret keys into client-side apps.">
                Razorpay Key ID (Sandbox)
              </FieldLabel>
              <Input id="set-rzp" value={razorpayKeyId} onChange={(e) => setRazorpayKeyId(e.target.value)} className="mt-1.5" />
            </div>
            <div className="flex items-center justify-between gap-4 pt-1">
              <div>
                <p className="text-sm font-medium text-[#0f172a]">Require Webhook Verification</p>
                <p className="text-xs text-[#64748b]">Block entitlement activation when webhook event validation is missing.</p>
              </div>
              <Switch checked={webhookEnabled} onCheckedChange={setWebhookEnabled} aria-label="Require webhook verification" />
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#0f172a]">Auto-Sync Enabled by Default</p>
                <p className="text-xs text-[#64748b]">Automatically poll uploads playlist when a channel is linked.</p>
              </div>
              <Switch checked={autoSyncDefault} onCheckedChange={setAutoSyncDefault} aria-label="Enable auto sync by default" />
            </div>
          </Card>

          <Card className="p-5 sm:p-6 space-y-3.5">
            <h2 className="text-base font-semibold text-[#0f172a] border-b border-[#e2e8f0] pb-3">
              Email Notification Preferences
            </h2>
            {[
              { key: 'registrationConfirmation' as const, label: 'Registration confirmations' },
              { key: 'paymentReceipts' as const, label: 'Payment receipts and failures' },
              { key: 'expiryReminders' as const, label: 'Subscription expiry reminders' },
              { key: 'newVideoAlerts' as const, label: 'New video availability alerts' },
              { key: 'adminSyncFailureAlerts' as const, label: 'Admin YouTube sync failure alerts' },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-4">
                <span className="text-sm text-[#334155]">{item.label}</span>
                <Switch
                  checked={emailPrefs[item.key]}
                  aria-label={item.label}
                  onCheckedChange={(checked) => setEmailPrefs((prev) => ({ ...prev, [item.key]: checked }))}
                />
              </div>
            ))}
          </Card>

          <div className="flex items-center justify-end">
            <Button type="submit" variant="primary" size="lg" isLoading={saving}>
              Save Settings
            </Button>
          </div>
        </form>

        <Card className="p-5 sm:p-6 border-[#fecaca] bg-[#fef2f2]/40 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0f172a]">Reset Local Demo Data</h2>
            <p className="mt-1 text-xs text-[#475569]">
              Clears browser local storage changes and restores the original seeded students, videos, and transactions.
            </p>
          </div>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="danger" size="sm">
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset Demo Data
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent
              title="Reset all local platform data?"
              description="Every change made in this browser (new accounts, payments, synced videos, and audit logs) will be replaced with the default seeded demo records."
              confirmLabel="Reset Data"
              onConfirm={() => void handleResetDemo()}
            />
          </AlertDialog>
        </Card>
      </div>
    </AppShell>
  )
}
