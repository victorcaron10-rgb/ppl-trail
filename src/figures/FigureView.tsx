import { useState } from "react";
import { createPortal } from "react-dom";
import { Sheet } from "../app/ui";
import {
  bounds,
  solve,
  type Figure,
  type Limb,
  type Pose,
  type Pt,
} from "./pose";

const seg = (a: Pt, b: Pt) =>
  `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;

function Frame({
  fig,
  pose,
  box,
}: {
  fig: Figure;
  pose: Pose;
  box: [number, number, number, number];
}) {
  const k = solve(pose, fig);
  const hl = new Set<Limb>(fig.hl ?? []);
  const cls = (l: Limb, far = false) =>
    hl.has(l) ? "hl" : far && !fig.front ? "far" : "near";
  const floor = fig.floor === false ? null : (fig.floor ?? 150);
  const hold = pose.hold;
  const hps: Pt[] = !hold
    ? []
    : hold.at === "nk"
      ? [[k.nk[0], k.nk[1] - 9]]
      : hold.at === "both"
        ? [k.nh, k.fh]
        : [k.nh];
  return (
    <svg viewBox={box.join(" ")} className="fig" aria-hidden>
      {floor !== null && (
        <line
          className="floor"
          x1={box[0]}
          x2={box[0] + box[2]}
          y1={floor}
          y2={floor}
        />
      )}
      {(fig.props ?? []).map((p, i) =>
        p.k === "box" ? (
          <rect
            key={i}
            className="prop"
            x={p.p[0]}
            y={p.p[1]}
            width={p.p[2]}
            height={p.p[3]}
          />
        ) : p.k === "bar" ? (
          <line
            key={i}
            className="bar"
            x1={p.p[0]}
            x2={p.p[2]}
            y1={p.p[1]}
            y2={p.p[1]}
          />
        ) : (
          <line
            key={i}
            className="prop-l"
            style={{ strokeWidth: p.w ?? 4 }}
            x1={p.p[0]}
            y1={p.p[1]}
            x2={p.p[2]}
            y2={p.p[3]}
          />
        ),
      )}
      <g className={cls("fLeg", true)}>
        <path d={seg(k.fho, k.fk) + seg(k.fk, k.fa) + seg(k.fa, k.ft)} />
      </g>
      <g className={cls("fArm", true)}>
        <path d={seg(k.fso, k.fe) + seg(k.fe, k.fh)} />
      </g>
      <g className={cls("torso")}>
        <path className="torso" d={seg(k.hip, k.sh)} />
        <circle className="head" cx={k.head[0]} cy={k.head[1]} r={9} />
      </g>
      <g className={cls("nLeg")}>
        <path d={seg(k.nho, k.nk) + seg(k.nk, k.na) + seg(k.na, k.nt)} />
      </g>
      <g className={cls("nArm")}>
        <path d={seg(k.nso, k.ne) + seg(k.ne, k.nh)} />
      </g>
      {hps.map((hp, i) =>
        hold!.kind === "db" ? (
          <circle key={i} className="db" cx={hp[0]} cy={hp[1]} r={7} />
        ) : (
          <g key={i} className="kb">
            <circle cx={hp[0]} cy={hp[1] + 10} r={8} />
            <path
              d={`M${hp[0] - 5} ${hp[1] + 4}Q${hp[0]} ${hp[1] - 4} ${hp[0] + 5} ${hp[1] + 4}`}
            />
          </g>
        ),
      )}
    </svg>
  );
}

export function FigureView({ fig }: { fig: Figure }) {
  const box = bounds(fig);
  const labels =
    fig.labels ??
    (fig.frames.length > 1 ? ["Départ", "Arrivée"] : ["Position"]);
  return (
    <div className={"figs" + (fig.frames.length === 1 ? " one" : "")}>
      {fig.frames.map((p, i) => (
        <figure key={i}>
          <Frame fig={fig} pose={p} box={box} />
          <figcaption>
            {fig.frames.length > 1 && <b>{i + 1}</b>} {labels[i]}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/** Bouton discret « Schéma » qui ouvre le dessin à la demande. */
export function FigureButton({
  title,
  fig,
  cue,
  className,
}: {
  title: string;
  fig?: Figure;
  cue?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!fig) return null;
  return (
    <>
      <button
        type="button"
        className={"fig-btn" + (className ? " " + className : "")}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        Schéma
      </button>
      {open &&
        createPortal(
          <Sheet title={title} onClose={() => setOpen(false)}>
            <FigureView fig={fig} />
            {cue && <p className="fig-cue">{cue}</p>}
            <p className="small muted">
              En orange : ce qui travaille. En gris : le côté le plus éloigné.
            </p>
            <button className="btn block" onClick={() => setOpen(false)}>
              Fermer
            </button>
          </Sheet>,
          document.body,
        )}
    </>
  );
}
