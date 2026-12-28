import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../ui/Button'
import { CloseIcon, PerfumeBottleIcon } from '../icons'
import { useCartStore } from '../../store/cartStore'
import { useI18n } from '../../i18n/I18nContext'
import { formatEgp } from '../../lib/formatEgp'
import { webpSrc } from '../../lib/webpSrc'

export function ExitIntentModal() {
  const { locale } = useI18n()
  const navigate = useNavigate()
  const items = useCartStore((s) => s.items)
  const [isOpen, setIsOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (items.length === 0) return

    const STORAGE_KEY = 'scnt_exit_modal_shown'
    try {
      if (sessionStorage.getItem(STORAGE_KEY)) return
    } catch {
      return // storage blocked: the once-per-session limit cannot be kept
    }

    const handleMouseLeave = (e: MouseEvent) => {
      // Trigger when mouse moves towards upper boundary (desktop browser exit intent)
      if (e.clientY <= 15 && !sessionStorage.getItem(STORAGE_KEY)) {
        sessionStorage.setItem(STORAGE_KEY, 'true')
        setIsOpen(true)
      }
    }

    document.addEventListener('mouseleave', handleMouseLeave)
    return () => document.removeEventListener('mouseleave', handleMouseLeave)
  }, [items.length])

  const showDialog = isOpen && items.length > 0
  useEffect(() => {
    if (showDialog) dialogRef.current?.showModal()
  }, [showDialog])

  if (!showDialog) return null

  // Closing the native dialog hands focus back to where it was.
  const handleDismiss = () => dialogRef.current?.close()

  const handleCompleteOrder = () => {
    setIsOpen(false)
    navigate('/checkout')
  }

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const isAr = locale === 'ar'

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="exit-modal-title"
      onClose={() => setIsOpen(false)}
      className="fixed inset-0 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center bg-black/60 p-4 backdrop-blur-sm backdrop:bg-transparent"
    >
      <div className="relative w-full max-w-lg max-h-[90svh] overflow-y-auto rounded-2xl border border-scnt-border bg-scnt-bg p-6 sm:p-8 shadow-2xl space-y-6">
        <button
          type="button"
          onClick={handleDismiss}
          className="absolute top-4 end-4 h-8 w-8 rounded-full border border-scnt-border/60 text-scnt-text-muted hover:text-scnt-text flex items-center justify-center transition-colors"
          aria-label={isAr ? 'إغلاق' : 'Close'}
        >
          <CloseIcon size={14} />
        </button>

        <div className="space-y-2 text-center sm:text-start">
          <p className="text-[11px] uppercase tracking-[0.2em] text-scnt-text-muted font-medium">
            {isAr ? 'حقيبة التسوق' : 'Reserved Selection'}
          </p>
          <h3 id="exit-modal-title" className="font-serif text-2xl sm:text-3xl text-scnt-text">
            {isAr ? 'عطرك المفضل في انتظارك' : 'Your Fragrance Is Waiting'}
          </h3>
          <p className="text-xs sm:text-sm text-scnt-text-muted leading-relaxed">
            {isAr
              ? 'تشكيلتك المختارة لا تزال محفوظة في سلتك. أكمل طلبك الآن قبل نفاد كمية هذه الدفعة الخاصة.'
              : 'Your curated selection remains reserved in your bag. Complete your order before limited artisanal batch quantities are depleted.'}
          </p>
        </div>

        {/* Items Preview */}
        <div className="divide-y divide-scnt-border/40 rounded-xl border border-scnt-border/60 bg-scnt-bg-elevated/30 max-h-48 overflow-y-auto">
          {items.map((item) => (
            <div
              key={`${item.productId}-${item.size || '100ml'}`}
              className="flex items-center justify-between gap-3 p-3 text-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                {item.image ? (
                  <img
                    src={webpSrc(item.image) ?? item.image}
                    alt={item.name}
                    className="h-10 w-10 rounded-md object-cover border border-scnt-border/60"
                  />
                ) : (
                  <div className="h-10 w-10 rounded-md bg-scnt-bg border border-scnt-border/60 flex items-center justify-center text-scnt-text-muted">
                    <PerfumeBottleIcon size={18} />
                  </div>
                )}
                <div className="min-w-0 truncate">
                  <p className="font-semibold text-scnt-text truncate">{item.name}</p>
                  <p className="text-[11px] text-scnt-text-muted">
                    {item.size || '100ml'} · Qty: {item.quantity}
                  </p>
                </div>
              </div>
              <span className="font-mono font-medium text-scnt-text shrink-0">
                {formatEgp(item.price * item.quantity, locale)}
              </span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between text-xs sm:text-sm border-t border-scnt-border/40 pt-4">
          <span className="text-scnt-text-muted">{isAr ? 'إجمالي السلة' : 'Subtotal'}</span>
          <span className="font-mono text-base font-bold text-scnt-text">
            {formatEgp(subtotal, locale)}
          </span>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Button onClick={handleCompleteOrder} className="w-full sm:flex-1 py-3 text-xs sm:text-sm">
            {isAr ? 'إتمام الطلب الآن' : 'Complete My Order'}
          </Button>
          <Button
            variant="ghost"
            onClick={handleDismiss}
            className="w-full sm:w-auto py-3 text-xs text-scnt-text-muted hover:text-scnt-text"
          >
            {isAr ? 'متابعة التصفح' : 'Continue Browsing'}
          </Button>
        </div>
      </div>
    </dialog>
  )
}
