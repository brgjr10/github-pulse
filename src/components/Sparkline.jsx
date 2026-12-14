/**
 * Dependency-free sparkline (replaces the old recharts bundle).
 * `invert` suits rank series where lower is better.
 */
export default function Sparkline({
  values = [],
  height = 44,
  stroke = 'var(--accent)',
  invert = false,
  title,
}) {
  const points = values
    .map((value, index) => ({ value, index }))
    .filter((point) => typeof point.value === 'number' && !Number.isNaN(point.value));

  if (points.length === 0) return null;

  const W = 260;
  const H = height;
  const P = 5;
  const nums = points.map((point) => point.value);
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  const lastIndex = Math.max(1, values.length - 1);

  const x = (index) => (values.length === 1 ? W / 2 : P + (index / lastIndex) * (W - 2 * P));
  const y = (value) => {
    const t = (value - min) / span;
    return invert ? P + t * (H - 2 * P) : H - P - t * (H - 2 * P);
  };

  const line = points.map((point) => `${x(point.index).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ');
  const first = points[0];
  const last = points[points.length - 1];
  const area = `${x(first.index).toFixed(1)},${(H - P).toFixed(1)} ${line} ${x(last.index).toFixed(1)},${(H - P).toFixed(1)}`;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="h-full w-full"
      role="img"
      aria-label={title}
      style={{ minHeight: height }}
    >
      {title ? <title>{title}</title> : null}
      <polygon points={area} fill={stroke} opacity="0.12" />
      <polyline
        points={line}
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={x(last.index)}
        cy={y(last.value)}
        r="3"
        fill={stroke}
        stroke="var(--surface)"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
