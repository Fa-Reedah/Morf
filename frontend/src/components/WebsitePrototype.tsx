import { useState } from 'react'
import type { ConnectedWebsite } from '../data/morfData'

type Props = {
  website: ConnectedWebsite
  viewport: 'desktop' | 'tablet' | 'mobile'
}

const FEATURES = [
  { number: '01', title: 'Made to feel clear', copy: 'A focused first impression that helps people find their next step.' },
  { number: '02', title: 'Room to explore', copy: 'Thoughtful sections give the important details space to breathe.' },
  { number: '03', title: 'Ready for real life', copy: 'A responsive layout that feels at home on every screen.' },
]

/** A generic Morf design prototype. It is intentionally separate from the connected live site. */
export function WebsitePrototype({ website, viewport }: Props) {
  const { overrides } = website
  const [notice, setNotice] = useState('')
  const isMobile = viewport === 'mobile'
  const isTablet = viewport === 'tablet'
  const accent = overrides.primaryBtnColor === 'violet' ? '#8b5cf6' : '#151515'
  const dark = overrides.heroBg !== 'light'
  const hero = overrides.heroBg === 'dark-blue' ? '#111827' : overrides.heroBg === 'charcoal' ? '#141414' : '#f3f1ec'
  const pagePad = isMobile ? '24px' : isTablet ? '32px' : 'clamp(32px, 6vw, 84px)'

  return (
    <div className="prototype-site">
      <header className="prototype-nav" style={{ position: overrides.stickyNav ? 'sticky' : 'relative' }}>
        <a className="prototype-brand" href="#top" aria-label={`${website.name} home`}>
          <span className="prototype-brand-mark">{website.name.slice(0, 1).toUpperCase()}</span>
          {website.name}
        </a>
        {!isMobile && <nav aria-label="Prototype navigation"><a href="#about">About</a><a href="#features">What we do</a><a href="#contact">Contact</a></nav>}
        <button className="prototype-nav-cta" type="button" onClick={() => setNotice('Nice. Your next step is ready when you are.')}>Let’s talk <span aria-hidden="true">↗</span></button>
      </header>

      <main id="top">
        <section className="prototype-hero" style={{ background: hero, color: dark ? '#f7f7f5' : '#181818', paddingInline: pagePad }}>
          <div className="prototype-kicker"><span /> Morf design sketch · not a built repository preview</div>
          <h1>{overrides.headline}</h1>
          <p id="about">A first look at how {website.name} could tell its story. Clear words, considered details, and a little room for the unexpected.</p>
          <div className="prototype-actions">
            <button type="button" style={{ background: accent }} onClick={() => setNotice('Good choice. We saved you a seat in this prototype.')}>Explore the idea <span aria-hidden="true">→</span></button>
            <span>Built for people, tuned for the details.</span>
          </div>
          <div className="prototype-orbit" aria-hidden="true"><div className="prototype-orbit-inner">M</div></div>
        </section>

        <section className="prototype-features" id="features" style={{ paddingInline: pagePad }}>
          <div className="prototype-section-heading"><div><span className="prototype-eyebrow">THE GOOD STUFF</span><h2>Simple on purpose.<br />Memorable by design.</h2></div><p>A flexible prototype for {website.name}. Swap in the real story and watch the whole thing click.</p></div>
          <div className="prototype-feature-grid" style={{ gridTemplateColumns: isMobile ? '1fr' : isTablet ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))', gap: overrides.cardGap === 'relaxed' ? 24 : 14 }}>
            {FEATURES.map((feature) => <article key={feature.number}><span>{feature.number}</span><h3>{feature.title}</h3><p>{feature.copy}</p><a href="#contact">Take a closer look <span aria-hidden="true">↗</span></a></article>)}
          </div>
        </section>

        {overrides.showTestimonials && <section className="prototype-quote" style={{ paddingInline: pagePad }}><span className="prototype-eyebrow">A NOTE FROM THE FUTURE</span><p>“It finally feels like us. The kind of site you want to click around in for a minute.”</p><span>Someone who gets it · early prototype visitor</span></section>}

        <footer className="prototype-footer" id="contact" style={{ paddingInline: pagePad }}><span>{website.name} <span aria-hidden="true">✳</span></span><span>Prototype for {website.framework} · Made with Morf</span></footer>
      </main>
      {notice && <div className="prototype-toast" role="status"><span aria-hidden="true">✓</span> {notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
    </div>
  )
}
