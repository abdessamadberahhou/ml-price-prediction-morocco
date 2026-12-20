import { useState } from 'react';
import treeDepthChart from '../../outputs/courbe_profondeur_arbre.png';
import residualChart from '../../outputs/diagnostic_residus.png';
import correlationChart from '../../outputs/correlations.png';
import './diagnostics.css';

const diagnostics = {
  correlations: {
    label: 'Feature correlations',
    title: 'Which features move together?',
    image: correlationChart,
    width: 900,
    height: 750,
    alt: 'Training Pearson matrix. Floor area and price correlate at 0.72, bathrooms and price at 0.55, and rooms and bedrooms at 0.74.',
    description: 'Floor area has the strongest linear relationship with asking price (0.72). Rooms and bedrooms are strongly correlated with each other (0.74).',
    context: 'Each value uses training listings that have both fields. The matrix covers numeric inputs and asking price. City and neighborhood are categorical.',
  },
  residuals: {
    label: 'Ridge residuals',
    title: 'Where the estimates are less reliable',
    image: residualChart,
    width: 1650,
    height: 675,
    alt: 'Residual scatter plot with wider errors at higher predictions and a histogram with a long positive tail.',
    description: 'Errors spread out as the predicted price rises. Some estimates even fall below zero, because Ridge does not impose a lower bound.',
    context: 'A residual is the advertised price minus the predicted price. A positive value means the model underestimated the listing.',
  },
  tree: {
    label: 'Tree depth',
    title: 'What happened when the tree got deeper',
    image: treeDepthChart,
    width: 1050,
    height: 675,
    alt: 'Decision-tree training and validation R² by depth. The validation score peaks at depth 15 and falls as the training score rises.',
    description: 'Depth 15 gave the best mean validation R² of 0.641. With no depth limit, training R² rose to 0.966 while validation R² fell to 0.603.',
    context: 'The widening gap shows overfitting. Ridge with cleaned locations reached a mean validation R² of 0.732.',
  },
};

export default function Diagnostics({ className }) {
  const [selected, setSelected] = useState('correlations');
  const chart = diagnostics[selected];

  return <section id="diagnostics" className={className} aria-labelledby="diagnostics-title">
    <div className="model-heading">
      <div className="project-card-heading">
        <h3 id="diagnostics-title">Data and model diagnostics</h3>
        <p>Original charts from the project notebook</p>
      </div>
      <div className="chart-controls" role="group" aria-label="Diagnostic chart">
        {Object.entries(diagnostics).map(([key, { label }]) => <button key={key} type="button" aria-pressed={selected === key}
          onClick={() => setSelected(key)}>{label}</button>)}
      </div>
    </div>
    <figure className="diagnostic-chart">
      <div className="diagnostic-plot">
        <img src={chart.image} width={chart.width} height={chart.height} alt={chart.alt} loading="lazy" />
      </div>
      <figcaption>
        <h4>{chart.title}</h4>
        <p>{chart.description}</p>
        <p>{chart.context}</p>
        <a href={chart.image} target="_blank" rel="noopener">Open full chart</a>
      </figcaption>
    </figure>
  </section>;
}
