import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { BookOpen, CheckCircle2, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { DEMO_ACCOUNTS } from '../../data/seed'
import {
  completePasswordReset,
  requestPasswordReset,
  signInUser,
  signUpStudent,
  verifyEmailToken,
} from '../../services/authService'
import { Button, buttonVariants, FieldError, FieldLabel, Input } from '../../components/ui/primitives'
import { getSafeReturnPath } from '../../lib/utils'
import { useToast } from '../../components/ui/ToastProvider'

function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle: string
  children: React.ReactNode
}) {
  const { db } = useApp()
  const platformName = db?.settings.platformName ?? 'Clearpath Tuition'
  const shortBrand = platformName.split(' ')[0] || 'Tuition'

  useEffect(() => {
    document.title = `${title} · ${platformName}`
  }, [title, platformName])

  return (
    <div className="min-h-dvh bg-[var(--background)] flex flex-col lg:grid lg:grid-cols-[1.05fr_1fr]">
      <div className="hidden lg:flex flex-col justify-between border-r border-[var(--border)] bg-white p-10 xl:p-14">
        <div className="learning-wordmark px-0" translate="no">
          <span className="learning-wordmark-title">{shortBrand}</span>
          <span className="learning-wordmark-caption">LEARNING PLATFORM</span>
        </div>

        <div className="max-w-md space-y-6">
          <p className="text-3xl font-semibold leading-tight tracking-[-0.02em] text-[#0f172a] text-balance">
            Focused video lessons for board and foundation classes
          </p>
          <p className="text-base text-[#475569] leading-relaxed text-pretty">
            Browse lectures organized by subject and chapter, preview any class before purchasing, and resume right where you left off.
          </p>
          <ul className="space-y-3.5 text-sm text-[#334155]">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-[#eff6ff] text-[#1d4ed8]">
                <BookOpen className="size-4" aria-hidden="true" />
              </span>
              <span>Organized library spanning Mathematics, Physics, Chemistry, Biology, and Computer Science.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-[#eff6ff] text-[#1d4ed8]">
                <Lock className="size-4" aria-hidden="true" />
              </span>
              <span>{db?.settings.previewDurationSeconds ?? 5}-second preview lock verified before unlocking full lectures.</span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-[#eff6ff] text-[#1d4ed8]">
                <ShieldCheck className="size-4" aria-hidden="true" />
              </span>
              <span>Runs entirely in local browser storage with simulated payment verification and lesson sync.</span>
            </li>
          </ul>
        </div>

        <p className="text-xs text-[#64748b]">
          Local demo environment · No external backend connection required
        </p>
      </div>

      {/* Right form column */}
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="mb-6 learning-wordmark items-center text-center lg:hidden" translate="no">
          <span className="learning-wordmark-title">{shortBrand}</span>
          <span className="learning-wordmark-caption">LEARNING PLATFORM</span>
        </div>

        <div className="surface-card w-full max-w-md p-6 sm:p-8">
          <h1 className="text-2xl font-semibold tracking-[-0.015em] text-[#0f172a] text-balance">
            {title}
          </h1>
          <p className="mt-1.5 text-sm text-[#475569] text-pretty">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  )
}

export function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { pushToast } = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({})

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitted(true)
    setShowPassword(false)
    const nextErrors: typeof errors = {}
    if (!email.trim()) nextErrors.email = 'Enter your email address.'
    if (!password) nextErrors.password = 'Enter your password.'
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }
    setErrors({})
    setBusy(true)
    const res = await signInUser({ email, password })
    setBusy(false)
    if (!res.ok || !res.data) {
      setErrors({ form: res.error ?? 'Could not sign in.' })
      return
    }

    const safeReturnTo = getSafeReturnPath(searchParams.get('returnTo'), {
      disallowPaths: ['/login', '/signup', '/forgot-password', '/verify-email'],
    })
    pushToast({ title: `Signed in as ${res.data.user.fullName}`, tone: 'success' })
    if (res.data.user.role === 'admin' && !safeReturnTo) {
      navigate('/admin', { replace: true })
    } else if (safeReturnTo) {
      navigate(safeReturnTo, { replace: true })
    } else {
      navigate('/dashboard', { replace: true })
    }
  }

  const fillDemo = (account: { email: string; password: string }) => {
    setEmail(account.email)
    setPassword(account.password)
    setErrors({})
  }

  return (
    <AuthLayout
      title="Log In to Your Account"
      subtitle="Enter your email and password to access the tuition library."
    >
      <form
        noValidate
        data-submitted={submitted ? 'true' : undefined}
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        {errors.form && (
          <div role="alert" className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3 py-2.5 text-sm text-[#991b1b]">
            {errors.form}
          </div>
        )}

        <div>
          <FieldLabel htmlFor="login-email">Email</FieldLabel>
          <Input
            id="login-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            placeholder="name@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }))
            }}
            aria-invalid={errors.email ? 'true' : undefined}
            aria-describedby="login-email-error"
            className="mt-1.5"
          />
          <FieldError id="login-email-error" message={errors.email} />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <FieldLabel htmlFor="login-password">Password</FieldLabel>
            <Link to="/forgot-password" className="text-xs font-medium text-[#1d4ed8] hover:underline">
              Forgot Password?
            </Link>
          </div>
          <div className="relative mt-1.5">
            <Input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }))
              }}
              aria-invalid={errors.password ? 'true' : undefined}
              aria-describedby="login-password-error"
              className="pr-11"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-controls="login-password"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex size-8 items-center justify-center rounded-md text-[#475569] hover:bg-[#f1f5f9] cursor-pointer"
            >
              {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
            </button>
          </div>
          <FieldError id="login-password-error" message={errors.password} />
        </div>

        <Button type="submit" variant="primary" size="lg" isLoading={busy} className="w-full">
          Log In
        </Button>
      </form>

      <div className="mt-6 border-t border-[#e2e8f0] pt-5">
        <p className="text-xs font-medium text-[#475569] mb-2.5">Quick-fill local demo accounts</p>
        <div className="grid grid-cols-3 gap-2">
          <Button variant="secondary" size="sm" onClick={() => fillDemo(DEMO_ACCOUNTS.freeStudent)} className="px-2 text-xs">
            Free Student
          </Button>
          <Button variant="secondary" size="sm" onClick={() => fillDemo(DEMO_ACCOUNTS.paidStudent)} className="px-2 text-xs">
            Paid Student
          </Button>
          <Button variant="secondary" size="sm" onClick={() => fillDemo(DEMO_ACCOUNTS.admin)} className="px-2 text-xs">
            Admin
          </Button>
        </div>
      </div>

      <p className="mt-5 text-center text-sm text-[#475569]">
        New student?{' '}
        <Link to="/signup" className="font-medium text-[#1d4ed8] hover:underline">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  )
}

export function SignUpPage() {
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [grade, setGrade] = useState('Class 12')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [verificationToken, setVerificationToken] = useState<string | null>(null)
  const [errors, setErrors] = useState<{ fullName?: string; email?: string; password?: string; form?: string }>({})

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setShowPassword(false)
    const nextErrors: typeof errors = {}
    if (fullName.trim().length < 2) nextErrors.fullName = 'Enter your full name.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) nextErrors.email = 'Enter an email like student@example.com.'
    if (password.length < 8 || !/\d/.test(password)) nextErrors.password = 'Use at least 8 characters including one number.'
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }
    setErrors({})
    setBusy(true)
    const res = await signUpStudent({ fullName, email, password, grade })
    setBusy(false)
    if (!res.ok || !res.data) {
      setErrors({ form: res.error ?? 'Could not create account.' })
      return
    }
    setVerificationToken(res.data.verificationToken)
  }

  if (verificationToken) {
    return (
      <AuthLayout
        title="Verify Your Email"
        subtitle="Your student account has been created in local storage."
      >
        <div className="rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] p-4 text-sm text-[#166534]">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="size-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-medium">Confirmation link generated</p>
              <p className="mt-1 text-xs leading-relaxed">
                Since no email backend is connected, use the verification link below to confirm your email right now.
              </p>
            </div>
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-2.5">
          <Link
            to={`/verify-email?token=${encodeURIComponent(verificationToken)}`}
            className={buttonVariants({ variant: 'primary', size: 'lg', className: 'w-full' })}
          >
            Verify Email Address
          </Link>
          <Button variant="secondary" size="md" onClick={() => navigate('/dashboard')} className="w-full">
            Continue to Dashboard
          </Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Create a Student Account"
      subtitle="Sign up to preview lessons and track your learning progress."
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-3.5">
        {errors.form && (
          <div role="alert" className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3 py-2.5 text-sm text-[#991b1b]">
            {errors.form}
          </div>
        )}

        <div>
          <FieldLabel htmlFor="signup-name" required>
            Full Name
          </FieldLabel>
          <Input
            id="signup-name"
            name="fullName"
            type="text"
            autoComplete="name"
            spellCheck={false}
            required
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value)
              if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }))
            }}
            aria-invalid={errors.fullName ? 'true' : undefined}
            aria-describedby="signup-name-error"
            className="mt-1.5"
          />
          <FieldError id="signup-name-error" message={errors.fullName} />
        </div>

        <div>
          <FieldLabel htmlFor="signup-email" required>
            Email
          </FieldLabel>
          <Input
            id="signup-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            placeholder="name@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }))
            }}
            aria-invalid={errors.email ? 'true' : undefined}
            aria-describedby="signup-email-error"
            className="mt-1.5"
          />
          <FieldError id="signup-email-error" message={errors.email} />
        </div>

        <div>
          <FieldLabel htmlFor="signup-grade">Class</FieldLabel>
          <select
            id="signup-grade"
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            className="mt-1.5 w-full min-h-10 rounded-lg border border-[#94a3b8] bg-white px-3 py-2 text-base sm:text-sm text-[#0f172a]"
          >
            <option value="Class 10">Class 10</option>
            <option value="Class 11">Class 11</option>
            <option value="Class 12">Class 12</option>
          </select>
        </div>

        <div>
          <FieldLabel
            htmlFor="signup-password"
            required
            hint="Use at least 8 characters including one number."
            hintId="signup-password-hint"
          >
            Password
          </FieldLabel>
          <div className="relative mt-1.5">
            <Input
              id="signup-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }))
              }}
              aria-invalid={errors.password ? 'true' : undefined}
              aria-describedby="signup-password-hint signup-password-error"
              className="pr-11"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-controls="signup-password"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex size-8 items-center justify-center rounded-md text-[#475569] hover:bg-[#f1f5f9] cursor-pointer"
            >
              {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
            </button>
          </div>
          <FieldError id="signup-password-error" message={errors.password} />
        </div>

        <Button type="submit" variant="primary" size="lg" isLoading={busy} className="w-full">
          Sign Up
        </Button>
      </form>

      <p className="mt-5 text-center text-sm text-[#475569]">
        Already registered?{' '}
        <Link to="/login" className="font-medium text-[#1d4ed8] hover:underline">
          Log in
        </Link>
      </p>
    </AuthLayout>
  )
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [resetToken, setResetToken] = useState<string | null>(null)
  const [requested, setRequested] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const handleRequest = async (event: React.FormEvent) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    const res = await requestPasswordReset(email)
    setBusy(false)
    if (!res.ok) {
      setError(res.error ?? 'Enter a valid email address.')
      return
    }
    setRequested(true)
    setResetToken(res.data?.resetToken ?? null)
  }

  const handleReset = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!resetToken) return
    setError('')
    setBusy(true)
    const res = await completePasswordReset({ resetToken, newPassword })
    setBusy(false)
    if (!res.ok) {
      setError(res.error ?? 'Could not reset password.')
      return
    }
    setDone(true)
  }

  if (done) {
    return (
      <AuthLayout title="Password Updated" subtitle="Your account password has been reset locally.">
        <p className="text-sm text-[#475569]">Previous active sessions were signed out. Log in with your new password.</p>
        <Link to="/login" className={buttonVariants({ variant: 'primary', size: 'lg', className: 'mt-5 w-full' })}>
          Go to Log In
        </Link>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Reset Your Password"
      subtitle="Enter the email registered with your student or admin account."
    >
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3 py-2.5 text-sm text-[#991b1b]">
          {error}
        </div>
      )}

      {!requested ? (
        <form noValidate onSubmit={handleRequest} className="space-y-4">
          <div>
            <FieldLabel htmlFor="forgot-email" required>
              Email
            </FieldLabel>
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5"
            />
          </div>
          <Button type="submit" variant="primary" size="lg" isLoading={busy} className="w-full">
            Send Reset Link
          </Button>
        </form>
      ) : resetToken ? (
        <form noValidate onSubmit={handleReset} className="space-y-4">
          <p className="rounded-lg border border-[#bfdbfe] bg-[#eff6ff] p-3 text-xs text-[#1e40af]">
            Local mode simulated email link. Set a new password below to finish resetting.
          </p>
          <div>
            <FieldLabel
              htmlFor="reset-password"
              required
              hint="Use at least 8 characters including one number."
              hintId="reset-password-hint"
            >
              New Password
            </FieldLabel>
            <Input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              aria-describedby="reset-password-hint"
              className="mt-1.5"
            />
          </div>
          <Button type="submit" variant="primary" size="lg" isLoading={busy} className="w-full">
            Update Password
          </Button>
        </form>
      ) : (
        <p className="text-sm text-[#475569]">
          If an account matches that email, a password reset link was prepared.
        </p>
      )}

      <p className="mt-5 text-center text-sm text-[#475569]">
        <Link to="/login" className="font-medium text-[#1d4ed8] hover:underline">
          Back to Log In
        </Link>
      </p>
    </AuthLayout>
  )
}

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams()
  const [status, setStatus] = useState<'verifying' | 'verified' | 'failed'>('verifying')
  const [message, setMessage] = useState('')
  const consumedTokenRef = useRef<string | null>(null)

  useEffect(() => {
    const token = searchParams.get('token') ?? ''
    if (consumedTokenRef.current === token) return
    consumedTokenRef.current = token
    let active = true
    verifyEmailToken(token)
      .then((res) => {
        if (!active) return
        if (res.ok) {
          setStatus('verified')
          setMessage(`Email verified for ${res.data?.email}.`)
        } else {
          setStatus('failed')
          setMessage(res.error ?? 'Verification link is no longer valid.')
        }
      })
      .catch(() => {
        if (!active) return
        setStatus('failed')
        setMessage('Could not verify email token right now.')
      })
    return () => {
      active = false
    }
  }, [searchParams])

  return (
    <AuthLayout
      title={status === 'verified' ? 'Email Verified' : status === 'failed' ? 'Verification Failed' : 'Verifying Email'}
      subtitle="Checking your confirmation token locally."
    >
      <p className="text-sm text-[#475569]">{status === 'verifying' ? 'Checking token' : message}</p>
      <div className="mt-5">
        <Link to="/dashboard" className={buttonVariants({ variant: 'primary', size: 'lg', className: 'w-full' })}>
          Open Dashboard
        </Link>
      </div>
    </AuthLayout>
  )
}
