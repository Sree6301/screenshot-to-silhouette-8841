import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from '../App'

describe('UI routing and reference UI flows', () => {
  it('redirects unauthenticated visitors to login and renders reference student home', async () => {
    const user = userEvent.setup()
    window.history.pushState({}, '', '/dashboard')
    render(<App />)

    expect(await screen.findByRole('heading', { name: /log in to your account/i })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /free student/i }))
    await user.click(screen.getByRole('button', { name: /^log in$/i }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /welcome back, aarav/i })).toBeInTheDocument()
    })
    expect(screen.getByRole('heading', { name: /make room for something new\./i })).toBeInTheDocument()
    expect(screen.getByText(/lessons completed/i)).toBeInTheDocument()
    expect(screen.getByText(/saved for later/i)).toBeInTheDocument()

    // Navigate to Saved lessons view ported from reference repo.
    await user.click(screen.getByRole('link', { name: /saved lessons/i }))
    expect(await screen.findByRole('heading', { name: /saved for another day/i })).toBeInTheDocument()
  })

  it('blocks student role from accessing admin dashboard with explicit 403 notice', async () => {
    const user = userEvent.setup()
    window.history.pushState({}, '', '/login')
    render(<App />)

    expect(await screen.findByRole('heading', { name: /log in to your account/i })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /free student/i }))
    await user.click(screen.getByRole('button', { name: /^log in$/i }))

    await screen.findByRole('heading', { name: /welcome back, aarav/i })
    await act(async () => {
      window.history.pushState({}, '', '/admin')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    expect(await screen.findByRole('heading', { name: /administrator access required/i })).toBeInTheDocument()
  })
})
