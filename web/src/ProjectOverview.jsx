import { useState } from 'react';
import treeDepthChart from '../../outputs/courbe_profondeur_arbre.png';
import residualChart from '../../outputs/diagnostic_residus.png';
import correlationChart from '../../outputs/correlations.png';
import './project.css';

const count = new Intl.NumberFormat('en-MA', { maximumFractionDigits: 0 });

const cleaningStages = [
  ['All scraped listings', 203930],
  ['Apartments only', 105683],
  ['Unique URLs', 102030],
  ['Unique listing signatures', 92779],
  ['Plausible price and area', 73162],
  ['Final dataset', 72467],
];

const models = [
  { name: 'Mean-price baseline', mae: 745086, mdae: 620453, rmse: 1067822, mape: 96.2, r2: '≈ 0.00' },
  { name: 'Linear regression', mae: 314476, mdae: 185250, rmse: 551527, mape: 35.8, r2: '0.733' },
  { name: 'Tuned decision tree', mae: 367281, mdae: 216071, rmse: 633632, mape: 40.1, r2: '0.648' },
  { name: 'Ridge', mae: 313792, mdae: 185131, rmse: 550202, mape: 35.7, r2: '0.735' },
  { name: 'Ridge with log price and area', mae: 300394, mdae: 161285, rmse: 551704, mape: 30.3, r2: '0.733' },
  { name: 'Histogram gradient boosting', mae: 283028, mdae: 143817, rmse: 533954, mape: 28.4, r2: '0.750', selected: true },
];

const errorMetrics = {
  mae: ['MAE', 'Mean absolute error', 'MAD'],
  mdae: ['MdAE', 'Median absolute error', 'MAD'],
  rmse: ['RMSE', 'Root mean squared error', 'MAD'],
  mape: ['MAPE', 'Mean absolute percentage error', '%'],
};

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

function DatasetChart() {
  const maximum = cleaningStages[0][1];
  return <figure className="panel project-card">
    <figcaption className="project-card-heading">
      <h3>How the dataset was cleaned</h3>
      <p>Listing count after each cleaning step</p>
    </figcaption>
    <ol className="dataset-chart">
      {cleaningStages.map(([label, listings]) => <li key={label}>
        <div className="bar-label"><span>{label}</span><strong>{count.format(listings)}</strong></div>
        <div className="chart-track" aria-hidden="true">
          <div className="chart-fill" style={{ width: `${listings / maximum * 100}%` }} />
        </div>
      </li>)}
    </ol>
  </figure>;
}

function ModelComparison() {
  const [metric, setMetric] = useState('mae');
  const maximum = Math.max(...models.map((model) => model[metric]));
  const [, metricName, unit] = errorMetrics[metric];

  return <section className="panel project-card model-card" aria-labelledby="model-title">
    <div className="model-heading">
      <div className="project-card-heading">
        <h3 id="model-title">How the models compared</h3>
        <p>Notebook benchmarks on the same 14,494 held-out listings</p>
      </div>
      <div className="chart-controls" role="group" aria-label="Error metric">
        {Object.entries(errorMetrics).map(([key, [name]]) => (
          <button type="button" key={key} aria-pressed={metric === key} onClick={() => setMetric(key)}>{name}</button>
        ))}
      </div>
    </div>
    <table className="model-chart">
      <caption aria-live="polite">
        {metricName} · Lower is better
      </caption>
      <thead><tr><th scope="col">Model</th><th scope="col">Error ({unit})</th><th scope="col">R²</th></tr></thead>
      <tbody>
        {models.map((model) => <tr key={model.name} className={model.selected ? 'selected-model' : undefined}>
          <th scope="row">{model.name}</th>
          <td>
            <span className="model-error">{metric === 'mape' ? `${model.mape.toFixed(1)}%` : count.format(model[metric])}</span>
            <div className="chart-track" aria-hidden="true">
              <div className="chart-fill" style={{ width: `${model[metric] / maximum * 100}%` }} />
            </div>
          </td>
          <td>{model.r2}</td>
        </tr>)}
      </tbody>
    </table>
    <p className="model-summary"><strong>Why gradient boosting?</strong> Histogram gradient boosting trained on log prices had the lowest five-fold validation MAE among the final candidates (284,013 MAD). On the test split, its MAE was about 10% lower than Ridge with cleaned locations.</p>
  </section>;
}

function Diagnostics() {
  const [selected, setSelected] = useState('correlations');
  const chart = diagnostics[selected];

  return <section className="panel project-card diagnostics" aria-labelledby="diagnostics-title">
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

export default function ProjectOverview() {
  return <section id="project" className="project" aria-labelledby="project-title">
    <header className="project-heading">
      <p className="eyebrow"><span /> MACHINE LEARNING PROJECT</p>
      <h2 id="project-title">From listings to <em>price estimates.</em></h2>
      <p>This supervised regression project learns from Mubawab and Avito listings to estimate advertised apartment prices in Morocco.</p>
    </header>

    <dl className="project-stats panel">
      <div><dt>Cleaned listings</dt><dd>72,467</dd></div>
      <div><dt>Boosting test MAE</dt><dd>283,028 <small>MAD</small></dd></div>
      <div><dt>Boosting test R²</dt><dd>0.75</dd></div>
    </dl>

    <div className="project-grid">
      <DatasetChart />
      <section className="panel project-card methodology" aria-labelledby="method-title">
        <div className="project-card-heading">
          <h3 id="method-title">How the model was built</h3>
          <p>From raw data to a held-out test</p>
        </div>
        <ol>
          <li><h4>Clean the listings</h4><p>Remove duplicate URLs and matching listing signatures. Keep apartments within the notebook’s price, floor area, and price-per-square-metre limits.</p></li>
          <li><h4>Clean location data</h4><p>Use listing titles and URLs to recover mislabeled cities. Cleaning reduced 789 distinct city labels to 64. Combine city and neighborhood so neighborhoods with the same name stay distinct.</p></li>
          <li><h4>Train, tune, and evaluate</h4><p>Train on 57,973 listings (80%). Choose the model with five-fold validation on training data, then report performance on the other 14,494 listings (20%).</p></li>
        </ol>
      </section>
    </div>

    <ModelComparison />
    <Diagnostics />

    <section className="panel project-card diagnostics" aria-labelledby="robustness-title">
      <div className="project-card-heading">
        <h3 id="robustness-title">Additional evaluation</h3>
        <p>The selected boosting model had a 292,089 MAD MAE on a chronological test split with 14,913 listings. A separate experiment adding floor and listing keywords reached 271,340 MAD MAE on the random test set. This experiment was developed after reviewing the test results and needs a fresh evaluation.</p>
      </div>
    </section>

    <section className="project-takeaway" aria-labelledby="takeaway-title">
      <div>
        <h3 id="takeaway-title">What the estimate can tell you</h3>
        <p>Use it as a starting point for asking prices. Condition, views, and parking can affect a property’s value beyond what the model captures. The random test split measures performance within the filtered listings, whose prices come from advertisements.</p>
      </div>
      <a href="#estimator">Back to estimator</a>
    </section>
    <p className="project-source">Figures come from the updated notebook. See section 8.1 for feature correlations and sections 10–15 for model evaluation.</p>
  </section>;
}
