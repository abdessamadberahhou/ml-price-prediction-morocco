import { useState } from 'react';
import treeDepthChart from '../../outputs/courbe_profondeur_arbre.png';
import residualChart from '../../outputs/diagnostic_residus.png';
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
  { name: 'Mean-price baseline', mae: 745085.85, rmse: 1067821.57, r2: '≈ 0.00' },
  { name: 'Linear regression', mae: 324785.85, rmse: 561564.69, r2: '0.72' },
  { name: 'Ridge regression', mae: 323447.31, rmse: 559963.88, r2: '0.73', selected: true },
  { name: 'Decision tree (depth 10)', mae: 412551.51, rmse: 656607.07, r2: '0.62' },
];

const diagnostics = {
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
    description: 'Depth 15 gave the best mean validation R² of 0.604. With no depth limit, training R² rose to 0.978 while validation R² fell to 0.568.',
    context: 'The widening gap shows overfitting. Ridge reached 0.726 mean validation R² under the same five-fold evaluation.',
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

  return <section className="panel project-card model-card" aria-labelledby="model-title">
    <div className="model-heading">
      <div className="project-card-heading">
        <h3 id="model-title">How the models compared</h3>
        <p>Initial benchmark on the same 14,494 test listings</p>
      </div>
      <div className="chart-controls" role="group" aria-label="Error metric">
        <button type="button" aria-pressed={metric === 'mae'} onClick={() => setMetric('mae')}>MAE</button>
        <button type="button" aria-pressed={metric === 'rmse'} onClick={() => setMetric('rmse')}>RMSE</button>
      </div>
    </div>
    <table className="model-chart">
      <caption aria-live="polite">
        {metric === 'mae' ? 'Mean absolute error' : 'Root mean squared error'} in MAD · Lower is better
      </caption>
      <thead><tr><th scope="col">Model</th><th scope="col">Error (MAD)</th><th scope="col">R²</th></tr></thead>
      <tbody>
        {models.map((model) => <tr key={model.name} className={model.selected ? 'selected-model' : undefined}>
          <th scope="row">{model.name}</th>
          <td>
            <span className="model-error">{count.format(model[metric])}</span>
            <div className="chart-track" aria-hidden="true">
              <div className="chart-fill" style={{ width: `${model[metric] / maximum * 100}%` }} />
            </div>
          </td>
          <td>{model.r2}</td>
        </tr>)}
      </tbody>
    </table>
    <p className="model-summary"><strong>Why Ridge?</strong> Ridge with α = 1 had the best five-fold validation score of the tuned models. On the test set, its MAE was 57% lower than the mean-price baseline and only slightly lower than ordinary linear regression.</p>
  </section>;
}

function Diagnostics() {
  const [selected, setSelected] = useState('residuals');
  const chart = diagnostics[selected];

  return <section className="panel project-card diagnostics" aria-labelledby="diagnostics-title">
    <div className="model-heading">
      <div className="project-card-heading">
        <h3 id="diagnostics-title">Model diagnostics</h3>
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
      <div><dt>Mean absolute error</dt><dd>323,447 <small>MAD</small></dd></div>
      <div><dt>Test R²</dt><dd>0.73</dd></div>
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
          <li><h4>Prepare six inputs</h4><p>Use floor area, rooms, bedrooms, bathrooms, city, and neighborhood. Fill missing numbers with medians, standardize them, and one-hot encode locations with an “unknown” category.</p></li>
          <li><h4>Train, tune, and evaluate</h4><p>Train on 57,973 listings (80%). Tune Ridge and the decision tree with five-fold cross-validation, then report performance on the other 14,494 listings (20%).</p></li>
        </ol>
      </section>
    </div>

    <ModelComparison />
    <Diagnostics />

    <section className="project-takeaway" aria-labelledby="takeaway-title">
      <div>
        <h3 id="takeaway-title">What the estimate can tell you</h3>
        <p>Use it as a starting point for asking prices. Condition, views, and parking can affect a property’s value beyond what the model captures. The random test split measures performance within the filtered listings, whose prices come from advertisements.</p>
      </div>
      <a href="#estimator">Back to estimator</a>
    </section>
    <p className="project-source">Figures come from the saved notebook runs. See sections 6–7 for the dataset and sections 10–12 for model evaluation.</p>
  </section>;
}
