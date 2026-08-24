import { useMemo } from 'react'
import qrcode from 'qrcode-generator'

/**
 * A QR code as an inline SVG.
 *
 * The library only computes the module grid; the drawing is ours, so the ink
 * and paper come from `tokens.css` like every other colour in the app. That is
 * the whole reason this is not `createDataURL()` - a PNG would bake a hex into
 * a module that has no business owning one.
 */
export function QrCode({
  value,
  title,
  className,
}: {
  value: string
  title: string
  className?: string
}) {
  const path = useMemo(() => {
    // Type 0 = pick the smallest that fits. 'M' survives a phone camera at an
    // angle in a dim room, which is the actual operating condition here.
    const qr = qrcode(0, 'M')
    qr.addData(value)
    qr.make()

    const count = qr.getModuleCount()
    const parts: string[] = []
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        // One path of many little squares beats thousands of <rect> elements:
        // the browser lays out one node instead of n².
        if (qr.isDark(row, col)) parts.push(`M${col} ${row}h1v1h-1z`)
      }
    }
    return { d: parts.join(''), count }
  }, [value])

  // The quiet zone is part of the spec - without it readers struggle.
  const margin = 2
  const size = path.count + margin * 2

  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={title}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="var(--c-qr-paper)" />
      <g transform={`translate(${margin} ${margin})`}>
        <path d={path.d} fill="var(--c-qr-ink)" />
      </g>
    </svg>
  )
}
