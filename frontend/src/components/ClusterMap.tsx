import type { StorageNode, StorageObject, Ring } from '../types';
import { healthy } from '../utils';
type MapNode = Pick<StorageNode, 'id' | 'state'>;
export default function ClusterMap({
  nodes,
  ring,
  object,
  onSelect,
  small = false,
}: {
  nodes: MapNode[];
  ring?: Ring | null;
  object?: StorageObject | null;
  onSelect?: (id: string) => void;
  small?: boolean;
}) {
  const cx = 300,
    cy = 220,
    radius = 145;
  const positions = nodes.map((n, i) => {
    const angle = (i / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2;
    return { ...n, x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
  });
  return (
    <div className={`cluster-map ${small ? 'small' : ''}`}>
      <svg
        viewBox="0 0 600 440"
        role={onSelect ? 'group' : 'img'}
        aria-label={`Live cluster with ${nodes.length} registered nodes`}
      >
        <defs>
          <radialGradient id="map-glow">
            <stop stopColor="var(--sage)" stopOpacity=".12" />
            <stop offset="1" stopColor="var(--sage)" stopOpacity="0" />
          </radialGradient>
          <pattern id="map-grid" width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r=".65" fill="var(--border)" />
          </pattern>
        </defs>
        <rect width="600" height="440" fill="url(#map-grid)" />
        <circle cx={cx} cy={cy} r="200" fill="url(#map-glow)" />
        <circle cx={cx} cy={cy} r={radius} fill="none" stroke="var(--border)" />
        <circle cx={cx} cy={cy} r="178" fill="none" stroke="var(--border)" strokeDasharray="2 8" />
        {ring?.positions.map((p) => {
          const a = p.position * Math.PI * 2 - Math.PI / 2;
          return (
            <line
              key={p.hash}
              x1={cx + Math.cos(a) * 171}
              y1={cy + Math.sin(a) * 171}
              x2={cx + Math.cos(a) * 176}
              y2={cy + Math.sin(a) * 176}
              stroke="var(--sage)"
              opacity=".55"
            />
          );
        })}
        {positions.map((n, i) => (
          <g key={`line-${n.id}`}>
            <path
              d={`M ${n.x} ${n.y} Q ${cx + (i % 2 ? 30 : -30)} ${cy} ${cx} ${cy}`}
              stroke={healthy(n.state) ? 'var(--sage)' : 'var(--danger)'}
              strokeWidth="1.2"
              strokeDasharray={healthy(n.state) ? '4 6' : '2 5'}
              opacity=".65"
              fill="none"
              className={healthy(n.state) ? 'flow-line' : ''}
            />
            {positions.slice(i + 1).map((other) => (
              <line
                key={other.id}
                x1={n.x}
                y1={n.y}
                x2={other.x}
                y2={other.y}
                stroke="var(--border)"
                strokeWidth=".6"
              />
            ))}
          </g>
        ))}
        <rect
          x={cx - 47}
          y={cy - 32}
          width="94"
          height="64"
          rx="15"
          fill="var(--surface)"
          stroke="var(--border)"
        />
        <path
          d={`m${cx - 16} ${cy - 4} 16-9 16 9-16 9z M${cx - 16} ${cy + 4}l16 9 16-9`}
          stroke="var(--sage)"
          strokeWidth="1.8"
          fill="none"
        />
        <text x={cx} y={cy + 49} textAnchor="middle" className="map-label">
          CONTROL PLANE
        </text>
        {positions.map((n) => {
          const owns = object?.owners.includes(n.id);
          const copy = object?.replicas.find((r) => r.nodeId === n.id);
          return (
            <g
              key={n.id}
              className={onSelect ? 'map-node clickable' : 'map-node'}
              role={onSelect ? 'button' : undefined}
              tabIndex={onSelect ? 0 : undefined}
              aria-label={`Node ${n.id}, ${n.state}`}
              onClick={() => onSelect?.(n.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect?.(n.id);
                }
              }}
            >
              <circle
                cx={n.x}
                cy={n.y}
                r="34"
                fill="var(--surface)"
                stroke={owns ? 'var(--sage)' : 'var(--border)'}
                strokeWidth={owns ? 2 : 1}
              />
              <rect
                x={n.x - 12}
                y={n.y - 13}
                width="24"
                height="10"
                rx="3"
                stroke="var(--text)"
                fill="none"
                strokeWidth="1.3"
              />
              <rect
                x={n.x - 12}
                y={n.y + 3}
                width="24"
                height="10"
                rx="3"
                stroke="var(--text)"
                fill="none"
                strokeWidth="1.3"
              />
              <circle cx={n.x + 7} cy={n.y - 8} r="1.5" fill="var(--sage)" />
              <circle cx={n.x + 7} cy={n.y + 8} r="1.5" fill="var(--sage)" />
              <circle
                cx={n.x + 25}
                cy={n.y - 23}
                r="5.5"
                fill={healthy(n.state) ? 'var(--sage)' : 'var(--danger)'}
                stroke="var(--surface)"
                strokeWidth="3"
              />
              <text x={n.x} y={n.y + 54} textAnchor="middle" className="map-node-label">
                {n.id}
              </text>
              {object && (
                <text x={n.x} y={n.y + 69} textAnchor="middle" className="map-label">
                  {copy?.hintTarget ? 'HINT' : copy?.state || 'NO REPLICA'}
                </text>
              )}
            </g>
          );
        })}
        {!nodes.length && (
          <text x="300" y="340" textAnchor="middle" className="map-label">
            Waiting for cluster connection
          </text>
        )}
      </svg>
    </div>
  );
}
