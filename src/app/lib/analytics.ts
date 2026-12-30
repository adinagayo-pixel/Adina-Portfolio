import type { PostHog } from "posthog-js"

// PostHog runs only when a project key is set (VITE_POSTHOG_KEY) and never on localhost.
const KEY = import.meta.env.VITE_POSTHOG_KEY as string | undefined
const HOST = (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || "https://us.i.posthog.com"

const enabled =
  import.meta.env.PROD && !!KEY && !["localhost", "127.0.0.1"].includes(window.location.hostname)

let client: PostHog | null = null
let queue: ((ph: PostHog) => void)[] = []

function send(fn: (ph: PostHog) => void) {
  if (!enabled) return
  if (client) fn(client)
  else queue.push(fn)
}

export function trackEvent(name: string, props: Record<string, string> = {}) {
  send((ph) => ph.capture(name, props))
}

// The site switches views with the URL hash, so pageviews are sent by hand. The short wait drops
// the "home" render that comes just before a direct link such as #tng-case opens its case.
let pageviewTimer: ReturnType<typeof setTimeout> | undefined
export function trackPageview(view: string) {
  clearTimeout(pageviewTimer)
  pageviewTimer = setTimeout(() => {
    const pathname = view === "home" ? "/" : `/${view}`
    const url = window.location.href
    send((ph) => ph.capture("$pageview", { $current_url: url, $pathname: pathname, view }))
  }, 100)
}

// Contact links appear in many places, so one listener recognises them by their address.
function trackContactClick(e: MouseEvent) {
  const link = (e.target as Element | null)?.closest?.("a")
  if (!link) return
  const props = { view: window.location.hash.slice(1) || "home" }
  if (link.href.startsWith("mailto:")) trackEvent("email_clicked", props)
  else if (link.hostname === "wa.me") trackEvent("whatsapp_clicked", props)
  else if (link.hostname.endsWith("linkedin.com")) trackEvent("linkedin_clicked", props)
  else if (link.hasAttribute("download") && link.pathname.endsWith(".pdf")) trackEvent("resume_downloaded", props)
}

async function load() {
  try {
    const { default: posthog } = await import("posthog-js")
    posthog.init(KEY!, {
      api_host: HOST,
      defaults: "2026-01-30",
      persistence: "memory", // no cookies or local storage; cookieless_mode would switch replay off
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: true,
      session_recording: { maskAllInputs: true },
    })
    client = posthog
    queue.forEach((fn) => fn(posthog))
    queue = []
  } catch {
    // Blocked or offline: the site works the same without analytics.
  }
}

export function initAnalytics() {
  if (!enabled) return
  document.addEventListener("click", trackContactClick, { capture: true })
  // Load after the page has finished, so analytics never slows the first view.
  if (document.readyState === "complete") load()
  else window.addEventListener("load", () => load(), { once: true })
}
