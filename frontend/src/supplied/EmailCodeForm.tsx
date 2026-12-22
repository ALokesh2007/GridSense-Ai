import { useState, type FormEvent } from 'react'

export type EmailChallenge = {
  verification_required: true
  challenge_id: string
  masked_email: string
  expires_in: number
}

export default function EmailCodeForm({ challenge, verify, restart, className, buttonClass }: {
  challenge: EmailChallenge
  verify: (challengeId: string, code: string) => Promise<void>
  restart: () => void
  className?: string
  buttonClass?: string
}) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await verify(challenge.challenge_id, code)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Email verification failed.')
    } finally {
      setBusy(false)
    }
  }

  return <form className={className} onSubmit={submit} aria-label="Verify your email">
    <p role="status">Enter the six-digit code sent to <strong>{challenge.masked_email}</strong>. It expires in {challenge.expires_in / 60} minutes.</p>
    <label className="grid gap-1 text-sm font-bold">
      Verification code
      <input className="rounded-lg border p-2" type="text" inputMode="numeric" autoComplete="one-time-code"
        value={code} onChange={event => setCode(event.target.value)} pattern="[0-9]{6}" maxLength={6} required />
    </label>
    {error && <p role="alert" className="text-sm font-bold text-[#833722]">{error}</p>}
    <button className={buttonClass} type="submit" disabled={busy || code.length !== 6}>
      {busy ? 'Verifying…' : 'Verify email and sign in'}
    </button>
    <button className="text-button text-sm font-bold underline" type="button" disabled={busy} onClick={restart}>Back to password</button>
  </form>
}
