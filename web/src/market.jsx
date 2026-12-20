import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { apiUrl } from './api.js';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import { cities, cityName, districts } from './locations.js';
import Diagnostics from './Diagnostics.jsx';
import './market.css';

const labels = ['Cheap', 'Fair', 'Expensive'];
const examples = [
  { city_slug: 'casablanca', district_name: 'Maarif', surface: 80, rooms: 3, bedrooms: 2, bathrooms: 1, asking_price: 1450000 },
  { city_slug: 'marrakech', district_name: 'Guéliz', surface: 120, rooms: 4, bedrooms: 3, bathrooms: 2, asking_price: 1620000 },
];
const layoutFields = [
  { name: 'surface', label: 'Floor area', min: 15, max: 500, step: 'any', unit: 'm²' },
  { name: 'rooms', label: 'Rooms', min: 1, max: 10 },
  { name: 'bedrooms', label: 'Bedrooms', min: 0, max: 8 },
  { name: 'bathrooms', label: 'Bathrooms', min: 1, max: 6 },
];
const format = new Intl.NumberFormat('en-MA', { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });

async function request(path, options = {}) {
  const response = await fetch(apiUrl(path), { signal: AbortSignal.timeout(12000), ...options });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('The market assessment service is unavailable.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The market assessment service is unavailable.');
  return data;
}

function requestAssessment(property) {
  return request('/api/assessment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(property),
  });
}

function InputNumber({ field, value, change }) {
  return <label className="market-field" htmlFor={field.name}>
    {field.label}
    <span className="input-frame">
      <input id={field.name} type="number" value={value} min={field.min} max={field.max}
        step={field.step || '1'} inputMode={field.step === 'any' ? 'decimal' : 'numeric'}
        onChange={(event) => change(field.name, event.target.value)} required />
      {field.unit && <small>{field.unit}</small>}
    </span>
  </label>;
}

function Result({ assessment, stale }) {
  const result = assessment?.result;
  const property = assessment?.property;
  const gap = result ? (property.asking_price - result.price) / result.price : 0;
  const move = Math.max(0, Math.min(100, (gap + 0.5) * 100));
  return <section className="assessment-card" aria-labelledby="assessment-title" aria-live="polite" aria-atomic="true">
    <div className="assessment-heading">
      <h2 id="assessment-title">Price assessment</h2>
      {result && (stale || assessment.example) && <span>{stale ? 'Previous result' : 'Example assessment'}</span>}
    </div>
    {result ? <>
      <div className="verdict">
        <strong className={result.label.toLowerCase()}>{result.label}</strong>
        <span>{[property.district_name, cityName(property.city_slug)].filter(Boolean).join(', ')}</span>
      </div>
      <dl className="price-pair">
        <div><dt>Seller’s asking price</dt><dd>{format.format(property.asking_price)} <small>MAD</small></dd></div>
        <div><dt>Ridge estimate used by classifier</dt><dd>{format.format(result.price)} <small>MAD</small></dd></div>
        {Number.isFinite(result.boostingPrice) && <div className="boosting-estimate">
          <dt>Updated boosting estimate</dt><dd>{format.format(result.boostingPrice)} <small>MAD</small></dd>
        </div>}
      </dl>
      <div className="price-gap">
        <div><span>Difference from Ridge estimate</span><strong>{gap > 0 ? '+' : ''}{percent.format(gap)}</strong></div>
        <div className="gap-scale" aria-hidden="true"><i style={{ left: `${move}%` }} /></div>
        <div className="gap-labels" aria-hidden="true"><span>50% below</span><span>Estimate</span><span>50% above</span></div>
      </div>
      <div className="scores">
        <h3>Classifier scores</h3>
        {labels.map((label, index) => <div className={result.label === label ? 'leading-score' : undefined} key={label}>
          <span>{label}</span><meter aria-label={`${label} score`} min="0" max="1" value={result.scores[index]} />
          <strong>{percent.format(result.scores[index])}</strong>
        </div>)}
      </div>
      <details className="result-explainer">
        <summary>How was this category chosen?</summary>
        <p>The trained ordinal classifier uses the asking price relative to the Ridge estimate, floor area, and estimated price per m². The category with the highest score is shown above. The price gap and the category can differ because the classifier uses more than the gap.</p>
      </details>
    </> : <p className="empty-result">Submit the apartment details to see the estimate, price gap, and classification.</p>}
  </section>;
}

function Metrics({ metrics, error }) {
  return <section id="metrics" className="model-evidence market-shell" aria-labelledby="metrics-title">
    <header className="evidence-heading">
      <div><p className="section-label">Held-out evaluation</p><h2 id="metrics-title">How the models performed</h2></div>
      <p>Ridge predicts an asking price. Ordinal logistic regression predicts the listing’s category against comparable advertised prices.</p>
    </header>
    {metrics ? <>
      <dl className="metric-strip">
        <div><dt>Ridge R²</dt><dd>{metrics.regression.r2.toFixed(3)}</dd></div>
        <div><dt>Ridge MAE</dt><dd>{format.format(metrics.regression.mae)} <small>MAD</small></dd></div>
        <div><dt>Ridge RMSE</dt><dd>{format.format(metrics.regression.rmse)} <small>MAD</small></dd></div>
        <div><dt>Classification accuracy</dt><dd>{percent.format(metrics.ordinal.accuracy)}</dd></div>
      </dl>
      {metrics.boosting && <section className="metric-panel boosting-metrics" aria-labelledby="boosting-metrics-title">
        <h3 id="boosting-metrics-title">Updated boosting model</h3>
        <p>Performance of the deployed boosting estimator on {format.format(metrics.boosting.testRows)} held-out listings.</p>
        <dl className="metric-strip">
          <div><dt>MAE</dt><dd>{format.format(metrics.boosting.mae)} <small>MAD</small></dd></div>
          <div><dt>Median absolute error</dt><dd>{format.format(metrics.boosting.medianAbsoluteError)} <small>MAD</small></dd></div>
          <div><dt>MAPE</dt><dd>{percent.format(metrics.boosting.mape)}</dd></div>
          <div><dt>R²</dt><dd>{metrics.boosting.r2.toFixed(3)}</dd></div>
        </dl>
      </section>}
      <div className="metrics-grid">
        <section className="metric-panel">
          <h3>Classifier vs. baselines</h3>
          <p>{format.format(metrics.classificationRows)} of {format.format(metrics.testRows)} test listings had a positive Ridge estimate and could be classified.</p>
          <table>
            <thead><tr><th scope="col">Method</th><th scope="col">Accuracy</th><th scope="col">Balanced accuracy</th><th scope="col">Macro F1</th><th scope="col">Weighted κ</th></tr></thead>
            <tbody>{[
              ['Ordinal logistic', metrics.ordinal],
              ['±15% Ridge rule', metrics.ridgeRule],
              ['Majority class', metrics.majority],
            ].map(([name, values]) => <tr key={name}>
              <th scope="row">{name}</th><td>{percent.format(values.accuracy)}</td><td>{percent.format(values.balancedAccuracy)}</td>
              <td>{values.macroF1.toFixed(3)}</td><td>{values.weightedKappa.toFixed(3)}</td>
            </tr>)}</tbody>
          </table>
          <p>Balanced accuracy averages recall across categories. Macro F1 also gives each category equal weight.</p>
        </section>
        <section className="metric-panel">
          <h3>Where categories get mixed up</h3>
          <p>Rows are comparable-based labels. Columns are model predictions.</p>
          <table className="confusion-table">
            <thead><tr><th scope="col">Label</th>{labels.map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{metrics.confusion.map((row, index) => <tr key={labels[index]}>
              <th scope="row">{labels[index]}</th>
              {row.map((value, column) => <td className={index === column ? 'diagonal' : undefined} key={labels[column]}>{format.format(value)}</td>)}
            </tr>)}</tbody>
          </table>
        </section>
      </div>
      <section className="metric-panel class-panel">
        <h3>Scores by price category</h3>
        <table>
          <thead><tr><th scope="col">Category</th><th scope="col">Precision</th><th scope="col">Recall</th><th scope="col">F1</th><th scope="col">Test listings</th></tr></thead>
          <tbody>{labels.map((label) => {
            const row = metrics.classMetrics[label];
            return <tr key={label}><th scope="row">{label}</th><td>{percent.format(row.precision)}</td>
              <td>{percent.format(row.recall)}</td><td>{row['f1-score'].toFixed(3)}</td><td>{format.format(row.support)}</td></tr>;
          })}</tbody>
        </table>
      </section>
    </> : <p className="metrics-status" role="status">{error || 'Loading held-out metrics…'}</p>}
    <Diagnostics className="metric-panel market-diagnostics" />
  </section>;
}

function Methodology() {
  return <section id="method" className="market-shell market-method" aria-labelledby="method-title">
    <header className="evidence-heading">
      <div><p className="section-label">Methodology</p><h2 id="method-title">How the assessment works</h2></div>
      <p>The project uses advertised apartment prices from Mubawab and Avito. The categories describe how listings compare with similar advertised properties.</p>
    </header>
    <div className="method-grid">
      <section className="metric-panel">
        <h3>Estimate the price</h3>
        <p>Ridge regression uses the city, neighborhood, floor area, rooms, bedrooms, and bathrooms to estimate an asking price in MAD.</p>
      </section>
      <section className="metric-panel">
        <h3>Create the training labels</h3>
        <p>Compare each listing with the median asking price per m² for similar properties. The reference starts with the same city, neighborhood, and size band, and broadens when fewer than 20 listings match.</p>
        <dl className="label-bands">
          <div><dt>Cheap</dt><dd>More than 15% below the reference</dd></div>
          <div><dt>Fair</dt><dd>Within 15% of the reference</dd></div>
          <div><dt>Expensive</dt><dd>More than 15% above the reference</dd></div>
        </dl>
      </section>
      <section className="metric-panel">
        <h3>Predict the category</h3>
        <p>Two fitted logistic equations estimate the scores for this ordered scale. The ±15% bands define the labels used in training. The separate Ridge rule in the metrics table applies those bands to the Ridge estimate as a baseline.</p>
      </section>
    </div>
    <div className="method-callout">
      <h3>What the results measure</h3>
      <p>The models were evaluated on a held-out split. Classification metrics measure agreement with the comparable-listing labels. The study uses asking prices and has no completed-sale prices or appraiser labels.</p>
    </div>
  </section>;
}

function Market() {
  const [form, setForm] = useState(examples[0]);
  const [assessment, setAssessment] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [metricsError, setMetricsError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    request('/api/assessment/metrics').then(setMetrics).catch((failure) => setMetricsError(failure.message));
    requestAssessment(examples[0])
      .then((result) => setAssessment({ result, property: examples[0], example: true }))
      .catch((failure) => setError(failure.message))
      .finally(() => setBusy(false));
  }, []);

  function change(name, value) {
    setForm((previous) => ({
      ...previous,
      [name]: value,
      ...(name === 'city_slug' && previous.city_slug !== value ? { district_name: '' } : {}),
    }));
    setStale(true);
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    const property = { ...form, district_name: form.district_name.trim() || null };
    for (const key of [...layoutFields.map(({ name }) => name), 'asking_price']) {
      property[key] = Number(property[key]);
    }
    setBusy(true);
    setError('');
    try {
      const result = await requestAssessment(property);
      setAssessment({ result, property });
      setStale(false);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <header className="market-top">
      <div className="market-shell top-inner">
        <a href={import.meta.env.BASE_URL} className="market-brand">Darvalue<span>Market Lens</span></a>
        <nav aria-label="Main navigation"><a href="#assessment">Assess a price</a><a href="#method">How it works</a><a href="#metrics">Model results</a></nav>
      </div>
    </header>
    <main>
      <section className="market-intro">
        <div className="market-shell intro-inner">
          <div><p className="section-label">Moroccan apartment listings</p><h1>Put the asking price <em>in context.</em></h1>
            <p>Compare a seller’s price with Ridge and gradient boosting estimates. The ordinal classifier assigns a category using Ridge.</p></div>
          <div className="intro-models"><span>Gradient boosting <strong>Updated estimate</strong></span><span>Ridge + ordinal logistic <strong>Offer category</strong></span></div>
        </div>
      </section>
      <section id="assessment" className="market-shell market-workspace" aria-label="Apartment price assessment">
        <form className="listing-form" onSubmit={submit}>
          <h2>Listing details</h2>
          <p>Start with the seller’s asking price and the apartment details.</p>
          <fieldset disabled={busy}>
            <div className="location-fields">
              <label className="market-field" htmlFor="city">City
                <span className="input-frame"><select id="city" value={form.city_slug} onChange={(event) => change('city_slug', event.target.value)} required>
                  {Array.from(cities, ([key, name]) => <option key={key} value={key}>{name}</option>)}
                </select></span>
              </label>
              <label className="market-field" htmlFor="district">Neighborhood <small>Optional</small>
                <span className="input-frame"><input id="district" list="neighborhoods" value={form.district_name} maxLength="100" onChange={(event) => change('district_name', event.target.value)} placeholder="Enter a neighborhood" /></span>
                <datalist id="neighborhoods">{(districts.get(form.city_slug) ?? []).map((name) => <option key={name} value={name} />)}</datalist>
              </label>
            </div>
            <div className="layout-fields">{layoutFields.map((field) =>
              <InputNumber field={field} value={form[field.name]} change={change} key={field.name} />)}</div>
            <div className="asking-field">
              <InputNumber field={{ name: 'asking_price', label: 'Seller’s asking price', min: 100000, max: 20000000, unit: 'MAD' }}
                value={form.asking_price} change={change} />
            </div>
            <div className="form-actions">
              <button className="evaluate-button" type="submit">{busy ? 'Assessing…' : 'Assess asking price'}</button>
              <button type="button" className="example-button" onClick={() => {
                setForm(form.city_slug === examples[0].city_slug ? examples[1] : examples[0]);
                setStale(true);
                setError('');
              }}>Try another example</button>
            </div>
            {error && <p className="market-error" role="alert">{error}</p>}
          </fieldset>
        </form>
        <Result assessment={assessment} stale={stale} />
      </section>
      <Metrics metrics={metrics} error={metricsError} />
      <Methodology />
    </main>
    <footer className="market-shell market-footer"><a href={import.meta.env.BASE_URL}>Darvalue estimator</a><span>Research data from Mubawab and Avito</span></footer>
  </>;
}

createRoot(document.getElementById('root')).render(<Market />);
