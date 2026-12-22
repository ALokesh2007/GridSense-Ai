import { useEffect, useState } from 'react'
import {
  Activity,
  Users,
  CalendarClock,
  ChartNoAxesCombined,
  ListChecks,
  House,
  AlertCircle,
  Bot,
  ChevronDown,
  ClipboardList,
  Command,
  FileCheck,
  Headphones,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  ShieldCheck,
  Wrench,
  X,
  Zap,
} from 'lucide-react'
import { api } from './api.js'
import { canAccess, PAGE_NAMES, PAGES, ROLES } from './model.js'
import { Badge, ErrorText, Notice } from './ui.jsx'
import Overview from './Overview.jsx'
import Network from './Network.jsx'
import Complaints from './Complaints.jsx'
import { Approvals, Audit, Field } from './Operations.jsx'
import Assistant from './Assistant.jsx'
import {
  Directory,
  Maintenance,
  Workplan,
  Service,
  Reports,
} from './Management.jsx'
const icons = {
  overview: LayoutDashboard,
  network: Activity,
  complaints: Headphones,
  field: Wrench,
  approvals: FileCheck,
  assistant: Bot,
  audit: ShieldCheck,
  directory: Users,
  maintenance: CalendarClock,
  reports: ChartNoAxesCombined,
  workplan: ListChecks,
  service: House,
}
function Login({ onSession, onBack }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [register, setRegister] = useState(false)
  const [serviceNumber, setServiceNumber] = useState('')
  const [registrationNotice, setRegistrationNotice] = useState('')
  async function login(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      onSession(await api.login({ username, password }))
    } catch (err) {
      setError(err.message)
    } finally {
      setPassword('')
      setBusy(false)
    }
  }
  async function resume() {
    setBusy(true)
    setError('')
    try {
      onSession(await api.session())
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="brand dark">
          <div className="brand-icon">
            <Zap size={25} fill="currentColor" />
          </div>
          <div>
            GridSense<span> AI</span>
            <small>Electricity operations</small>
          </div>
        </div>
        <h1>Sign in to your utility</h1>
        <p>
          Use an existing authorised account. Role access comes from the server,
          not the selected demo role.
        </p>
        <Notice tone="info">
          Use only synthetic demo credentials with the local operations service.
          Never enter real utility credentials here.
        </Notice>
        <form className="form" onSubmit={login}>
          <label>
            Username
            <input
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label>
            Password
            <input
              autoComplete="current-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button className="btn primary" disabled={busy}>
            <LogIn size={18} />
            {busy ? 'Connecting…' : 'Sign in'}
          </button>
        </form>
        <ErrorText error={error} />
        <button
          className="btn secondary block"
          onClick={resume}
          disabled={busy}
        >
          Use existing server session
        </button>
        <button
          className="text-button"
          onClick={() => {
            setRegister((v) => !v)
            setRegistrationNotice('')
          }}
        >
          {register
            ? 'Hide registration request'
            : 'New consumer? Request registration'}
        </button>
        {register && (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              setRegistrationNotice(
                'Registration request prepared locally. An administrator must verify this existing synthetic service number and provision an account; no account has been created.',
              )
            }}
          >
            <label>
              Existing synthetic service number
              <input
                required
                maxLength={80}
                value={serviceNumber}
                onChange={(e) => {
                  setServiceNumber(e.target.value)
                  setRegistrationNotice('')
                }}
              />
            </label>
            <button className="btn secondary" type="submit">
              Prepare registration request
            </button>
            {registrationNotice && (
              <Notice tone="info">{registrationNotice}</Notice>
            )}
          </form>
        )}
        <button className="text-button" onClick={onBack}>
          Return to synthetic demo
        </button>
      </div>
    </div>
  )
}
export default function App() {
  const [mode, setMode] = useState('demo')
  const [demoRole, setDemoRole] = useState('manager')
  const [profile, setProfile] = useState(null)
  const [page, setPage] = useState(() => location.hash.slice(2) || 'overview')
  const [menu, setMenu] = useState(false)
  const [sessionError, setSessionError] = useState('')
  useEffect(() => {
    if (!menu) return
    const close = (e) => {
      if (e.key === 'Escape') setMenu(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [menu])
  const demo = mode === 'demo'
  const role = demo ? demoRole : profile?.role
  useEffect(() => {
    const change = () => setPage(location.hash.slice(2) || 'overview')
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  function go(next) {
    if (canAccess(role, next)) {
      location.hash = '/' + next
      setPage(next)
      setMenu(false)
    }
  }
  function changeRole(next) {
    setDemoRole(next)
    location.hash = '/overview'
    setPage('overview')
    setMenu(false)
  }
  function session(user) {
    setProfile(user)
    setMode('connected')
    location.hash = '/overview'
    setPage('overview')
    setSessionError('')
  }
  async function signOut() {
    setSessionError('')
    try {
      await api.logout()
      setProfile(null)
      setMode('login')
      setPage('overview')
    } catch (err) {
      setSessionError('Could not verify server sign-out: ' + err.message)
    }
  }
  if (mode === 'login' || !role)
    return (
      <Login
        onSession={session}
        onBack={() => {
          setProfile(null)
          setMode('demo')
          setPage('overview')
        }}
      />
    )
  const common = { demo, role, profile: demo ? null : profile }
  const route = canAccess(role, page) ? page : 'overview'
  const routes = {
    overview: <Overview {...common} onNavigate={go} />,
    network: <Network {...common} />,
    complaints: <Complaints {...common} />,
    field: <Field {...common} />,
    approvals: <Approvals {...common} />,
    assistant: <Assistant {...common} />,
    audit: <Audit {...common} />,
    directory: <Directory {...common} />,
    maintenance: <Maintenance {...common} />,
    workplan: <Workplan {...common} />,
    service: <Service {...common} />,
    reports: <Reports {...common} />,
  }
  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {menu && (
        <button
          className="mobile-overlay"
          onClick={() => setMenu(false)}
          aria-label="Close navigation"
        />
      )}
      <aside className={'sidebar ' + (menu ? 'open' : '')}>
        <div className="brand">
          <div className="brand-icon">
            <Zap size={24} fill="currentColor" />
          </div>
          <div>
            GridSense<span> AI</span>
            <small>Electricity operations</small>
          </div>
          <button
            className="sidebar-close icon-btn"
            aria-label="Close menu"
            onClick={() => setMenu(false)}
          >
            <X />
          </button>
        </div>
        <div className="workspace">
          <div className="workspace-icon">
            <Command size={19} />
          </div>
          <div>
            <strong>Control workspace</strong>
            <small>{demo ? 'Demonstration' : 'Authorised session'}</small>
          </div>
        </div>
        <nav aria-label="Main navigation">
          <p className="nav-heading">WORKSPACE</p>
          {PAGES[role].map((p) => {
            const Icon = icons[p]
            return (
              <button
                key={p}
                className={'nav-btn ' + (route === p ? 'current' : '')}
                aria-current={route === p ? 'page' : undefined}
                onClick={() => go(p)}
              >
                <Icon size={19} />
                <span>{PAGE_NAMES[p]}</span>
                {route === p && <span className="nav-indicator" />}
              </button>
            )
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <span className="status-dot" />
            <div>
              <strong>{demo ? 'Demo mode' : 'Session mode'}</strong>
              <small>
                {demo ? 'No live grid connection' : 'Server permissions apply'}
              </small>
            </div>
          </div>
          <div className="role-footer">
            <div className="avatar">
              {ROLES[role]
                .split(' ')
                .map((s) => s[0])
                .slice(0, 2)
                .join('')}
            </div>
            <div>
              <strong>{ROLES[role]}</strong>
              <small>{demo ? 'Demo role' : 'Server-authorised role'}</small>
            </div>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-toggle icon-btn"
              aria-label="Open navigation"
              aria-expanded={menu}
              onClick={() => setMenu(true)}
            >
              <Menu />
            </button>
            <span>Workspace</span>
            <span className="breadcrumb-slash">/</span>
            <strong>{PAGE_NAMES[route]}</strong>
          </div>
          <div className="topbar-controls">
            {demo ? (
              <>
                <label className="role-select">
                  <span>Demo role</span>
                  <select
                    aria-label="Demo role"
                    value={demoRole}
                    onChange={(e) => changeRole(e.target.value)}
                  >
                    {Object.entries(ROLES).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={15} />
                </label>
                <button
                  className="btn secondary sign-btn"
                  onClick={() => {
                    setMode('login')
                    setPage('overview')
                  }}
                >
                  <LogIn size={16} /> Sign in
                </button>
              </>
            ) : (
              <>
                <Badge tone="success">Authorised session</Badge>
                <button className="btn secondary sign-btn" onClick={signOut}>
                  <LogOut size={16} /> Sign out
                </button>
              </>
            )}
          </div>
        </header>
        <main className="content" id="main-content" key={mode + role + route}>
          {demo && (
            <div className="demo-banner">
              <AlertCircle size={17} />
              <span>
                <strong>Synthetic demonstration</strong> · Data is illustrative,
                not live telemetry. Operational actions remain drafts.
              </span>
            </div>
          )}
          {sessionError && <ErrorText error={sessionError} />}
          <div className="stack">{routes[route]}</div>
        </main>
        <footer className="footer">
          <span>GridSense AI · Decision support</span>
          <span>
            <ClipboardList size={15} /> Human review required
          </span>
        </footer>
      </div>
    </div>
  )
}
