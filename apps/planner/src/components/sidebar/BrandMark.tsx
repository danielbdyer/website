// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useId } from 'react';

const STAR =
  'M36.5 6.3Q37.74 11.26 42.7 12.5Q37.74 13.74 36.5 18.7Q35.26 13.74 30.3 12.5Q35.26 11.26 36.5 6.3Z';

function Diamond({ cx, cy, s }: { cx: number; cy: number; s: number }) {
  return (
    <rect
      x={cx - s / 2}
      y={cy - s / 2}
      width={s}
      height={s}
      rx={s * 0.12}
      transform={`rotate(45 ${cx} ${cy})`}
    />
  );
}

/**
 * Renders the badumching mark: three diamonds of increasing size on a shallow upward diagonal.
 * The largest has a four-point star cut out of it.
 */
export function BrandMark({ height = 40 }: { height?: number }) {
  const uid = useId().replaceAll(/[^a-zA-Z0-9]/g, '');
  const id = (name: string) => `${name}-${uid}`;
  return (
    <svg
      className="brand-mark"
      viewBox="0 0 50 27"
      width={Math.round((height * 50) / 27)}
      height={height}
      role="img"
      aria-label="badumching"
    >
      <defs>
        {/*
          A radial gradient like the today card's: darkest at the left, the plain accent at the
          largest diamond, and slightly lighter at its far tip.
        */}
        <radialGradient id={id('wash')} cx="0" cy="27" r="54" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--accent) 76%, #000)' }} />
          <stop offset="0.7" style={{ stopColor: 'var(--accent)' }} />
          <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--accent) 92%, #fff)' }} />
        </radialGradient>
        {/* The three diamonds, minus the star, mask the gradient. */}
        <mask id={id('mark')}>
          <g fill="#fff">
            <Diamond cx={5} cy={22} s={6} />
            <Diamond cx={17} cy={18.5} s={9} />
            <Diamond cx={36.5} cy={12.5} s={17} />
          </g>
          <path d={STAR} fill="#000" />
        </mask>
      </defs>
      <rect width="50" height="27" fill={`url(#${id('wash')})`} mask={`url(#${id('mark')})`} />
    </svg>
  );
}
