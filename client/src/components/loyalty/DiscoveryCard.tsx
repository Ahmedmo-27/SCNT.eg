import { motion, MotionConfig } from 'framer-motion'
import { useId } from 'react'

export type VialSlot = {
  /** 0 to 1. Leave out for an empty slot. */
  level?: number
  color?: string
  /** Handwritten under the vial, as on the card packed in every box */
  name?: string
}

const ease = [0.22, 1, 0.36, 1] as const

function Vial({ level = 0, color = '#a8520c', delay }: { level?: number; color?: string; delay: number }) {
  const clip = useId()
  return (
    <motion.g initial={{ y: -26, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.55, ease }}>
      <clipPath id={clip}>
        <rect x="12" y="40" width="20" height="102" rx="6" />
      </clipPath>
      <rect x="10" y="37" width="24" height="107" rx="8" fill="#fff" fillOpacity="0.5" stroke="#2a2622" strokeOpacity="0.28" />
      <g clipPath={`url(#${clip})`}>
        <motion.rect
          x="12"
          y={142 - 98 * level}
          width="20"
          height={98 * level}
          fill={color}
          fillOpacity="0.78"
          style={{ originY: 1 }}
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ duration: 1.1, ease, delay }}
        />
      </g>
      <path d="M15.5 46V134" stroke="#fff" strokeOpacity="0.65" strokeWidth="2" strokeLinecap="round" />
      <rect x="12" y="3" width="20" height="35" rx="2.5" fill="#1d1b19" />
      <path d="M16 6V35M20 6V35M24 6V35M28 6V35" stroke="#fff" strokeOpacity="0.14" />
    </motion.g>
  )
}

/** The insert card from the box: spray vials held in die-cut slots, scent names in blue ink. */
export function DiscoveryCard({ slots, className = '' }: { slots: VialSlot[]; className?: string }) {
  return (
    <MotionConfig reducedMotion="user">
      <ul
        className={`flex justify-around gap-2 rounded-[1.25rem] bg-[#ecd5bf] px-4 pb-4 pt-5 shadow-[0_18px_40px_-24px_rgba(94,58,28,0.55)] ${className}`}
      >
        {slots.map((slot, i) => (
          <li key={i} className="flex min-w-0 flex-1 flex-col items-center">
            <svg viewBox="0 0 44 150" className="h-36 w-auto" aria-hidden>
              <rect x="9" y="36" width="26" height="109" rx="9" fill="#8a5a33" fillOpacity="0.14" />
              {slot.level === undefined ? null : (
                <Vial key={slot.name ?? 'vial'} level={slot.level} color={slot.color} delay={0.25 + i * 0.18} />
              )}
              {/* Strap of card that holds the vial */}
              <rect x="2" y="86" width="40" height="11" fill="#ecd5bf" />
              <path d="M5 86H39M5 97H39" stroke="#8a5a33" strokeOpacity="0.38" />
            </svg>
            {slot.name === undefined ? null : (
              <span className="mt-2 flex min-h-11 w-full items-end justify-center border-b border-[#8a5a33]/35 pb-1 text-center font-serif text-lg italic leading-5 text-[#2b4590] rtl:text-sm rtl:not-italic">
                {slot.name}
              </span>
            )}
          </li>
        ))}
      </ul>
    </MotionConfig>
  )
}
