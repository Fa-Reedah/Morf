import { useState } from 'react'
import {
  ArrowRight,
  Bath,
  BedDouble,
  Heart,
  Home,
  MapPin,
  Ruler,
  Search,
  Star,
} from 'lucide-react'
import type { ConnectedWebsite } from '../data/morfData'

type Props = {
  website: ConnectedWebsite
  viewport: 'desktop' | 'tablet' | 'mobile'
}

const LISTINGS = [
  {
    price: '$485,000',
    address: '214 Maple Grove Lane',
    city: 'Austin, TX',
    beds: 4,
    baths: 3,
    area: '2,350',
    status: 'For sale',
    bg: '#e9e4da',
  },
  {
    price: '$3,200/mo',
    address: '88 Harbor View Apt 12B',
    city: 'Seattle, WA',
    beds: 2,
    baths: 2,
    area: '1,100',
    status: 'For rent',
    bg: '#dfe6ec',
  },
  {
    price: '$1,150,000',
    address: '9 Willow Crest Drive',
    city: 'Denver, CO',
    beds: 5,
    baths: 4,
    area: '3,900',
    status: 'New',
    bg: '#e5ebe4',
  },
]

export function NestwellPreview({ website, viewport }: Props) {
  const { overrides } = website
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({})
  const [filter, setFilter] = useState<'All' | 'For sale' | 'For rent' | 'New'>('All')

  const isMobile = viewport === 'mobile'
  const isTablet = viewport === 'tablet'

  const primaryColor = overrides.primaryBtnColor === 'violet' ? '#8B5CF6' : '#1E3A5F'
  const heroIsDark = overrides.heroBg === 'dark-blue' || overrides.heroBg === 'charcoal'
  const heroBgColor =
    overrides.heroBg === 'dark-blue'
      ? '#14263f'
      : overrides.heroBg === 'charcoal'
        ? '#18181b'
        : '#ffffff'

  const visibleListings = LISTINGS.filter((item) => filter === 'All' || item.status === filter)

  return (
    <div
      style={{
        fontFamily: "'Geist', -apple-system, BlinkMacSystemFont, sans-serif",
        color: '#1b1f24',
        background: '#ffffff',
        minHeight: '100%',
      }}
    >
      {/* Site Header */}
      <header
        style={{
          height: 64,
          padding: isMobile ? '0 16px' : '0 28px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid #e5e1d8',
          background: '#ffffff',
          position: overrides.stickyNav ? 'sticky' : 'relative',
          top: 0,
          zIndex: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 16 }}>
          <span
            style={{
              width: 28,
              height: 28,
              borderRadius: 8,
              background: primaryColor,
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Home size={15} />
          </span>
          <span>{website.name}</span>
        </div>

        {!isMobile && (
          <nav
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 20,
              fontSize: 13,
              color: '#5b6470',
              fontWeight: 500,
            }}
          >
            <span>Buy</span>
            <span>Rent</span>
            <span>Neighborhoods</span>
            <span>Agents</span>
          </nav>
        )}

        <button
          type="button"
          style={{
            background: primaryColor,
            color: '#ffffff',
            border: 'none',
            borderRadius: 8,
            padding: '8px 14px',
            fontSize: 12,
            fontWeight: 600,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            cursor: 'pointer',
          }}
        >
          {website.id === 'nestwell' ? 'List your home' : 'Get started'}
          <ArrowRight size={13} />
        </button>
      </header>

      {/* Hero Section */}
      <section
        style={{
          padding: isMobile ? '28px 16px' : '42px 28px',
          background: heroBgColor,
          color: heroIsDark ? '#fafafa' : '#1b1f24',
          borderBottom: '1px solid #e5e1d8',
          transition: 'background-color 0.2s ease, color 0.2s ease',
        }}
      >
        <div style={{ maxWidth: 680 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              fontSize: 11,
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: heroIsDark ? '#a78bfa' : '#e8923a',
              marginBottom: 12,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: 999,
                background: heroIsDark ? '#a78bfa' : '#e8923a',
              }}
            />
            {website.id === 'nestwell' ? 'Over 2,400 homes listed' : `${website.framework} Production Site`}
          </div>

          <h1
            style={{
              fontSize: isMobile ? 28 : 38,
              lineHeight: 1.12,
              letterSpacing: '-0.03em',
              fontWeight: 700,
              margin: '0 0 12px',
            }}
          >
            {overrides.headline}
          </h1>

          <p
            style={{
              fontSize: 14,
              lineHeight: 1.55,
              color: heroIsDark ? '#cbd5e1' : '#5b6470',
              margin: '0 0 22px',
              maxWidth: 520,
            }}
          >
            {website.id === 'nestwell'
              ? "A good home changes everything. Let's find the one that feels right from the moment you walk in."
              : 'Crafted with clean architecture, responsive layouts, and fast production performance.'}
          </p>

          {/* Search bar from Nestwell */}
          <div
            style={{
              display: 'flex',
              flexDirection: isMobile ? 'column' : 'row',
              gap: 8,
              background: '#ffffff',
              border: '1px solid #e5e1d8',
              borderRadius: 12,
              padding: 8,
              color: '#1b1f24',
              boxShadow: '0 6px 20px rgba(0,0,0,0.06)',
            }}
          >
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 10px',
                fontSize: 13,
                color: '#5b6470',
              }}
            >
              <MapPin size={15} />
              <span>City, neighborhood, or ZIP</span>
            </div>
            <button
              type="button"
              style={{
                background: primaryColor,
                color: '#ffffff',
                border: 'none',
                borderRadius: 8,
                padding: '9px 16px',
                fontSize: 13,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Search size={14} />
              Search
            </button>
          </div>
        </div>
      </section>

      {/* Listings Section */}
      <section style={{ padding: isMobile ? '24px 16px' : '32px 28px', background: '#f6f4ef' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 18,
          }}
        >
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 2px' }}>Featured Homes</h2>
            <p style={{ fontSize: 12, color: '#5b6470', margin: 0 }}>
              Curated properties across top neighborhoods
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['All', 'For sale', 'For rent', 'New'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                style={{
                  padding: '5px 11px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 500,
                  border: '1px solid #e5e1d8',
                  background: filter === tab ? primaryColor : '#ffffff',
                  color: filter === tab ? '#ffffff' : '#5b6470',
                  cursor: 'pointer',
                }}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile
              ? '1fr'
              : isTablet
                ? 'repeat(2, minmax(0, 1fr))'
                : 'repeat(3, minmax(0, 1fr))',
            gap: overrides.cardGap === 'relaxed' ? 26 : 14,
            transition: 'gap 0.2s ease',
          }}
        >
          {visibleListings.map((item) => {
            const saved = !!savedIds[item.address]
            return (
              <article
                key={item.address}
                style={{
                  background: '#ffffff',
                  border: '1px solid #e5e1d8',
                  borderRadius: 12,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: 112,
                    background: item.bg,
                    position: 'relative',
                    padding: 10,
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                  }}
                >
                  <span
                    style={{
                      background: '#ffffff',
                      color: '#1b1f24',
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '3px 8px',
                      borderRadius: 999,
                    }}
                  >
                    {item.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSavedIds((prev) => ({ ...prev, [item.address]: !saved }))}
                    aria-label={`Save ${item.address}`}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 999,
                      border: 'none',
                      background: 'rgba(255,255,255,0.9)',
                      color: saved ? '#ef4444' : '#5b6470',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <Heart size={14} fill={saved ? 'currentColor' : 'none'} />
                  </button>
                </div>
                <div style={{ padding: 14 }}>
                  <p style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px' }}>{item.price}</p>
                  <p style={{ fontSize: 13, fontWeight: 600, margin: '0 0 2px' }}>{item.address}</p>
                  <p style={{ fontSize: 12, color: '#5b6470', margin: '0 0 10px' }}>{item.city}</p>
                  <div
                    style={{
                      display: 'flex',
                      gap: 10,
                      fontSize: 11,
                      color: '#5b6470',
                      borderTop: '1px solid #f0ede6',
                      paddingTop: 8,
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <BedDouble size={13} /> {item.beds} bd
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Bath size={13} /> {item.baths} ba
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Ruler size={13} /> {item.area} sqft
                    </span>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      {/* Testimonials Section (can be removed via AI prompt) */}
      {overrides.showTestimonials && (
        <section
          style={{
            padding: isMobile ? '22px 16px' : '26px 28px',
            background: '#ffffff',
            borderTop: '1px solid #e5e1d8',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} size={13} fill="#e8923a" color="#e8923a" />
            ))}
            <span style={{ fontSize: 12, fontWeight: 600, marginLeft: 4 }}>4.9 / 5 client rating</span>
          </div>
          <p style={{ fontSize: 13, color: '#5b6470', margin: 0, maxWidth: 560 }}>
            &ldquo;Nestwell made our move effortless. Every listing was accurate and our agent walked
            us through closing in under three weeks.&rdquo; —{' '}
            <strong style={{ color: '#1b1f24' }}>Elena &amp; Marcus, Austin TX</strong>
          </p>
        </section>
      )}
    </div>
  )
}
