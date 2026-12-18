// Planche de contrôle des schémas (développement uniquement).
import { FigureView } from './FigureView';
import { PPL_FIGURES, RENFO_FIGURES } from './library';

export default function Gallery() {
  return (
    <div className="page">
      {Object.entries(PPL_FIGURES).map(([k, v]) => (
        <section key={k} style={{ marginBottom: 18 }}>
          <h3 style={{ margin: '0 0 4px' }}>{k}</h3>
          <FigureView fig={v.fig} />
        </section>
      ))}
      {Object.entries(RENFO_FIGURES).map(([k, v]) => (
        <section key={k} style={{ marginBottom: 18 }}>
          <h3 style={{ margin: '0 0 4px' }}>{k}</h3>
          <FigureView fig={v} />
        </section>
      ))}
    </div>
  );
}
