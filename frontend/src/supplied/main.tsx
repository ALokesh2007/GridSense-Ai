import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <div className="mx-auto mt-3 flex max-w-[1600px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-white bg-[#27313b] px-4 py-2.5 text-white shadow-sm">
      <a className="text-sm font-extrabold" href="/">Kinetiq · GridSense AI</a>
      <nav aria-label="GridSense workspace" className="flex flex-wrap gap-2">
        <a className="inline-flex min-h-10 items-center rounded-full border border-white/60 px-4 text-sm font-extrabold text-white hover:bg-white/10" href="#login">Sign in / Register</a>
        <a className="inline-flex min-h-10 items-center rounded-full border border-white/60 px-4 text-sm font-extrabold text-white hover:bg-white/10" href="/#live-case">F-12 evidence desk</a>
        <a className="inline-flex min-h-10 items-center rounded-full bg-[#b9dceb] px-4 text-sm font-extrabold text-[#27313b] hover:bg-white" href="#service-desk">Service desk</a>
      </nav>
    </div>
    <App />
  </React.StrictMode>,
)
