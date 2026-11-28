import { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import './TopologyMap.css';

/* Carte de l'accueil : les projets dessinés comme un réseau à trois couches.
   Cœur (moi) → distribution (les domaines) → accès (les projets).
   Un projet qui touche plusieurs domaines a plusieurs liaisons montantes, comme un équipement
   raccordé en redondance. Survol ou focus : le chemin s'allume ; clic : la fiche du projet. */

export interface MapProject {
  slug: string;
  href: string;
  node: string;
  title: string;
  context: string;
  domains: string[];
}

export interface MapDomain {
  id: string;
  label: string;
}

interface Props {
  projects: MapProject[];
  domains: MapDomain[];
  label: string;
  hint: string;
}

const ROW = 34;
const PAD = 20;
const DOM_GAP = 60;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function TopologyMap({ projects, domains, label, hint }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [project, setProject] = useState<string | null>(null);
  const [domain, setDomain] = useState<string | null>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Mesure immédiate : l'observateur peut tarder (onglet en arrière-plan) et la carte serait mise à l'échelle.
    if (el.clientWidth) setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.round(entry.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const height = PAD * 2 + (projects.length - 1) * ROW;

  // Ordre vertical : chaque projet se place à la moyenne de ses domaines, pour limiter les croisements.
  const layout = useMemo(() => {
    const rank = new Map(domains.map((d, i) => [d.id, i]));
    const mean = (p: MapProject) => p.domains.reduce((s, d) => s + (rank.get(d) ?? 0), 0) / Math.max(1, p.domains.length);
    const rows = projects
      .map((p, i) => ({ p, i, m: mean(p) }))
      .sort((a, b) => a.m - b.m || a.i - b.i)
      .map(({ p }, row) => ({ ...p, y: PAD + row * ROW, row }));

    // Chaque domaine face à ses projets, avec un écart minimal entre deux domaines.
    const doms = domains
      .map((d) => {
        const ys = rows.filter((r) => r.domains.includes(d.id)).map((r) => r.y);
        return { ...d, y: ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : height / 2 };
      })
      .filter((d) => rows.some((r) => r.domains.includes(d.id)));
    for (let i = 1; i < doms.length; i++) doms[i]!.y = Math.max(doms[i]!.y, doms[i - 1]!.y + DOM_GAP);
    for (let i = doms.length - 1; i >= 0; i--) {
      const max = i === doms.length - 1 ? height - PAD : doms[i + 1]!.y - DOM_GAP;
      doms[i]!.y = clamp(doms[i]!.y, PAD + 8, max);
    }
    return { rows, doms };
  }, [projects, domains, height]);

  const narrow = width < 460;
  const core = { x: 8, y: height / 2 };
  // Étroit : colonnes resserrées. Large : l'éventail du cœur s'allonge et les noms s'alignent à droite.
  const domX = narrow ? clamp(Math.round(width * 0.33), 96, 150) : clamp(Math.round(width * 0.4), 150, 340);
  const projX = narrow ? domX + clamp(Math.round(width * 0.27), 74, 110) : Math.max(domX + 120, width - 180);
  const domY = new Map(layout.doms.map((d) => [d.id, d.y]));

  const activeProject = layout.rows.find((r) => r.slug === project) ?? null;
  const onDomain = (id: string) =>
    activeProject ? activeProject.domains.includes(id) : domain ? domain === id : false;
  const onProject = (p: MapProject) =>
    activeProject ? activeProject.slug === p.slug : domain ? p.domains.includes(domain) : false;
  const lit = activeProject !== null || domain !== null;
  const state = (on: boolean) => (lit ? (on ? ' is-on' : ' is-off') : '');

  // Paquet : du cœur au projet survolé, par son premier domaine.
  const packet = activeProject && !reduce
    ? (() => {
        const via = layout.doms.find((d) => activeProject.domains.includes(d.id));
        return via ? `M${core.x + 6},${core.y} L${domX},${via.y} L${projX},${activeProject.y}` : null;
      })()
    : null;

  return (
    <div className="tmap" ref={box}>
      <svg
        className="tmap__svg"
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        role="group"
        aria-label={label}
        onMouseLeave={() => {
          setProject(null);
          setDomain(null);
        }}
      >
        {/* Liaisons cœur → distribution */}
        {layout.doms.map((d, i) => (
          <line
            key={`c-${d.id}`}
            className={`tmap__edge tmap__edge--core${state(onDomain(d.id))}`}
            x1={core.x + 6} y1={core.y} x2={domX} y2={d.y}
            pathLength={1}
            style={{ ['--d' as string]: `${0.25 + i * 0.06}s` }}
          />
        ))}

        {/* Liaisons distribution → accès */}
        {layout.rows.map((p) =>
          p.domains.map((id) => (
            <line
              key={`${id}-${p.slug}`}
              className={`tmap__edge${state(onProject(p) && onDomain(id))}`}
              x1={domX} y1={domY.get(id) ?? core.y} x2={projX} y2={p.y}
              pathLength={1}
              style={{ ['--d' as string]: `${0.75 + p.row * 0.035}s` }}
            />
          )),
        )}

        {/* Cœur */}
        <rect
          className="tmap__core"
          x={core.x - 1} y={core.y - 7} width={14} height={14}
          style={{ ['--d' as string]: '0.1s' }}
        />

        {/* Domaines : des commutateurs de distribution */}
        {layout.doms.map((d, i) => {
          const above = d.y < core.y;
          const words = narrow && d.label.includes(' & ') ? d.label.split(' & ').map((w, j, a) => (j < a.length - 1 ? `${w} &` : w)) : [d.label];
          const y0 = above ? d.y - 13 - (words.length - 1) * 12 : d.y + 22;
          return (
            <g
              key={d.id}
              className={`tmap__dom${state(onDomain(d.id))}`}
              onMouseEnter={() => {
                setProject(null);
                setDomain(d.id);
              }}
              style={{ ['--d' as string]: `${0.55 + i * 0.06}s` }}
            >
              <rect className="tmap__hit" x={domX - 22} y={d.y - 22} width={44} height={44} />
              <rect className="tmap__switch" x={domX - 5} y={d.y - 5} width={10} height={10} />
              <text className="tmap__dom-label" x={domX} y={y0} textAnchor="middle">
                {words.map((w, j) => (
                  <tspan key={j} x={domX} dy={j === 0 ? 0 : 12}>{w}</tspan>
                ))}
              </text>
            </g>
          );
        })}

        {/* Projets : les équipements d'accès, chacun mène à sa fiche */}
        {layout.rows.map((p) => (
          <a
            key={p.slug}
            href={p.href}
            className={`tmap__proj${state(onProject(p))}`}
            aria-label={`${p.title} — ${p.context}`}
            onMouseEnter={() => {
              setDomain(null);
              setProject(p.slug);
            }}
            onFocus={() => {
              setDomain(null);
              setProject(p.slug);
            }}
            onBlur={() => setProject(null)}
            style={{ ['--d' as string]: `${1 + p.row * 0.035}s` }}
          >
            <rect className="tmap__hit" x={projX - 12} y={p.y - ROW / 2} width={width - projX + 12} height={ROW} />
            <circle className="tmap__dot" cx={projX} cy={p.y} r={4.5} />
            <text className={`tmap__name${narrow ? ' tmap__name--sm' : ''}`} x={projX + 14} y={p.y + 4.5}>
              {p.node}
            </text>
          </a>
        ))}

        {packet && (
          <circle key={activeProject!.slug} className="tmap__packet" r={3.5}>
            <animateMotion dur="0.7s" fill="freeze" path={packet} calcMode="spline" keyTimes="0;1" keySplines="0.22 1 0.36 1" />
          </circle>
        )}
      </svg>

      <p className="tmap__caption">
        {activeProject ? (
          <>
            <span className="tmap__caption-title">{activeProject.title}</span>
            <span className="tmap__caption-ctx mono">{activeProject.context}</span>
          </>
        ) : (
          <span className="tmap__caption-hint">{hint}</span>
        )}
      </p>
    </div>
  );
}
