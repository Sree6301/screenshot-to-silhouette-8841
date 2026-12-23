import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CheckCircle2, LogOut, MailCheck, Shield } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { Badge, Button, Card, FieldError, FieldLabel, Input } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/ToastProvider'
import { useApp } from '../../context/AppContext'
import { formatDateTime } from '../../lib/utils'
import {
  changePassword,
  listMySessions,
  requestVerificationTokenForCurrentUser,
  revokeSessionById,
  signOutCurrentUser,
  updateProfile,
} from '../../services/authService'
import type { SessionRecord } from '../../types/models'

export function ProfilePage() {
  const { currentUser, db } = useApp()
  const { pushToast } = useToast()
  const navigate = useNavigate()

  const [fullName, setFullName] = useState(currentUser?.fullName ?? '')
  const [phone, setPhone] = useState(currentUser?.phone ?? '')
  const [grade, setGrade] = useState(currentUser?.grade ?? 'Class 12')
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileError, setProfileError] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordError, setPasswordError] = useState('')

  const [sessions, setSessions] = useState<Array<Omit<SessionRecord, 'token'> & { isCurrent: boolean }>>([])
  const [verificationLink, setVerificationLink] = useState<string | null>(null)

  useEffect(() => {
    if (!currentUser) return
    setFullName(currentUser.fullName)
    setPhone(currentUser.phone)
    setGrade(currentUser.grade)
    listMySessions().then((res) => {
      if (res.ok && res.data) setSessions(res.data)
    })
  }, [currentUser?.id, currentUser?.fullName, currentUser?.phone, currentUser?.grade, db?.sessions.length])

  if (!currentUser) return null

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault()
    setProfileError('')
    setProfileSaving(true)
    const res = await updateProfile({ fullName, phone, grade })
    setProfileSaving(false)
    if (!res.ok) {
      setProfileError(res.error ?? 'Could not save profile.')
      return
    }
    pushToast({ title: 'Profile updated', tone: 'success' })
  }

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault()
    setPasswordError('')
    setPasswordSaving(true)
    const res = await changePassword({ currentPassword, newPassword })
    setPasswordSaving(false)
    if (!res.ok) {
      setPasswordError(res.error ?? 'Could not update password.')
      return
    }
    setCurrentPassword('')
    setNewPassword('')
    pushToast({ title: 'Password updated', tone: 'success' })
  }

  const handleRequestVerify = async () => {
    const res = await requestVerificationTokenForCurrentUser()
    if (res.ok && res.data) {
      setVerificationLink(`/verify-email?token=${encodeURIComponent(res.data.verificationToken)}`)
    }
  }

  const handleRevokeSession = async (sessionId: string, isCurrent: boolean) => {
    await revokeSessionById(sessionId)
    if (isCurrent) {
      navigate('/login')
    } else {
      setSessions((prev) => prev.filter((s) => s.id !== sessionId))
      pushToast({ title: 'Session signed out', tone: 'info' })
    }
  }

  return (
    <AppShell mode={currentUser.role === 'admin' ? 'admin' : 'student'} title="Profile">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.015em] text-[#0f172a]">Profile & Security</h1>
          <p className="mt-1 text-sm text-[#475569]">Manage your account details, password, and active browser sessions.</p>
        </div>

        {/* Account details */}
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#e2e8f0]">
            <h2 className="text-base font-semibold text-[#0f172a]">Account Details</h2>
            {currentUser.emailVerified ? (
              <Badge tone="green">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Email Verified
              </Badge>
            ) : (
              <Badge tone="amber">Verification Pending</Badge>
            )}
          </div>

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="profile-name" required>
                  Full Name
                </FieldLabel>
                <Input
                  id="profile-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1.5"
                />
              </div>
              <div>
                <FieldLabel htmlFor="profile-email">Email</FieldLabel>
                <Input id="profile-email" value={currentUser.email} readOnly className="mt-1.5" />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="profile-phone">Phone</FieldLabel>
                <Input
                  id="profile-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98450 00000"
                  className="mt-1.5"
                />
              </div>
              <div>
                <FieldLabel htmlFor="profile-grade">Class</FieldLabel>
                <Input
                  id="profile-grade"
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                  className="mt-1.5"
                />
              </div>
            </div>

            <FieldError id="profile-error" message={profileError} />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {!currentUser.emailVerified ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={handleRequestVerify}>
                    <MailCheck className="size-4" aria-hidden="true" />
                    Generate Verification Link
                  </Button>
                  {verificationLink && (
                    <Link to={verificationLink} className="text-xs font-medium text-[#1d4ed8] hover:underline">
                      Confirm Email Now
                    </Link>
                  )}
                </div>
              ) : (
                <span />
              )}
              <Button type="submit" variant="primary" isLoading={profileSaving}>
                Save Changes
              </Button>
            </div>
          </form>
        </Card>

        {/* Password update */}
        <Card className="p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[#0f172a] pb-4 border-b border-[#e2e8f0]">
            Change Password
          </h2>
          <form onSubmit={handleChangePassword} className="mt-5 space-y-4 max-w-md">
            <div>
              <FieldLabel htmlFor="curr-pw" required>
                Current Password
              </FieldLabel>
              <Input
                id="curr-pw"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1.5"
              />
            </div>
            <div>
              <FieldLabel
                htmlFor="new-pw"
                required
                hint="Use at least 8 characters including one number."
                hintId="new-pw-hint"
              >
                New Password
              </FieldLabel>
              <Input
                id="new-pw"
                type="password"
                autoComplete="new-password"
                aria-describedby="new-pw-hint"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5"
              />
            </div>
            <FieldError id="pw-error" message={passwordError} />
            <Button type="submit" variant="secondary" isLoading={passwordSaving}>
              Update Password
            </Button>
          </form>
        </Card>

        {/* Active sessions */}
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#e2e8f0]">
            <div className="flex items-center gap-2">
              <Shield className="size-4 text-[#475569]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#0f172a]">Active Sessions</h2>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await signOutCurrentUser()
                navigate('/login')
              }}
            >
              <LogOut className="size-4" aria-hidden="true" />
              Log Out
            </Button>
          </div>
          <ul className="mt-4 divide-y divide-[#e2e8f0]">
            {sessions.map((session) => (
              <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium text-[#0f172a]">
                    {session.deviceLabel}{' '}
                    {session.isCurrent && <Badge tone="blue" className="ml-2">Current</Badge>}
                  </p>
                  <p className="text-xs text-[#64748b] tabular-nums">
                    Signed in {formatDateTime(session.createdAt)} · Expires {formatDateTime(session.expiresAt)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRevokeSession(session.id, session.isCurrent)}
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </AppShell>
  )
}
