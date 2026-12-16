'use client'

import React, { useEffect, useState } from 'react'

import {
  getAnalyticsChoice,
  setAnalyticsOptOut,
  subscribeAnalyticsChoice,
  type AnalyticsChoice as Choice,
} from '@/analytics/googleAnalytics'
import { GA4_MODE_OVERRIDE } from '@/components/GoogleAnalytics'

const STATUS: Record<Choice, string> = {
  on: 'Analytics is on in this browser.',
  off: 'Analytics is off in this browser.',
  off_by_browser:
    'Analytics is off because your browser sends a Global Privacy Control or Do Not Track signal.',
  not_used: 'Analytics is not used on this version of the website.',
}

/** The visitor's analytics choice for this website, on /privacy. */
export function AnalyticsChoice() {
  const [choice, setChoice] = useState<Choice | null>(null)

  useEffect(() => {
    const update = () => setChoice(getAnalyticsChoice(GA4_MODE_OVERRIDE))
    update()
    // Follows a change made in another tab or on app.cloudrent.me.
    return subscribeAnalyticsChoice(update)
  }, [])

  return (
    <div data-testid="analytics-choice">
      <p>
        We use Google Analytics to count visits to the public pages of this website. It records the
        page, the address of the website you came from (not the page) and approved campaign tags.
        Like any website request, it also receives standard browser and device information, such as
        browser type, operating system, language and IP address. Google uses the IP address to
        estimate your approximate location and states that Google Analytics does not log or store IP
        addresses. Google may process this information outside Australia.
      </p>
      <p>
        Google Analytics sets two cookies on cloudrent.me, _ga and _ga_YRDCN8VZB6. They are shared by
        this website (www.cloudrent.me) and selected public marketing pages on app.cloudrent.me, such
        as our Switch offer page, so we can see when a visitor to this website goes on to one of those
        pages. On those app pages it also counts when an enquiry is sent, with the campaign and the
        number of users you selected, but not what you wrote. The cookies hold a random identifier that tells
        repeat visits apart and last up to two years.
        Analytics does not collect names, email addresses or anything you type, and Google advertising
        features are off.
      </p>
      <p>
        Analytics is off when your browser sends a Global Privacy Control or Do Not Track signal. If
        you turn analytics off below, it stops in this browser on this website and on those app pages,
        and its cookies are removed. We remember your choice with a cookie named cr_analytics_optout,
        which holds no identifier.
      </p>
      {choice && <p aria-live="polite">{STATUS[choice]}</p>}
      {(choice === 'on' || choice === 'off') && (
        <button
          type="button"
          className="rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
          onClick={() => setAnalyticsOptOut(choice === 'on')}
        >
          {choice === 'on' ? 'Turn off analytics' : 'Turn on analytics'}
        </button>
      )}
    </div>
  )
}
