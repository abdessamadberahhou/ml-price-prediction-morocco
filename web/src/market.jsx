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
    throw new Error('The price estimation service is unavailable.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The price estimation service is unavailable.');
  return data;
}

function requestEstimate({ asking_price, ...property }) {
  return request('/api/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(property),
  });
}

function InputNumber({ field, value, change }) {
  return <label className="market-field" htmlFor={field.name}>
    {field.label} {field.required === false && <small>Optional</small>}
    <span className="input-frame">
      <input id={field.name} type="number" value={value} min={field.min} max={field.max}
        step={field.step || '1'} inputMode={field.step === 'any' ? 'decimal' : 'numeric'}
        onChange={(event) => change(field.name, event.target.value)} required={field.required ?? true} />
      {field.unit && <small>{field.unit}</small>}
    </span>
  </label>;
}

function Result({ estimate, stale }) {
  const { price, property, example } = estimate ?? {};
  const askingPrice = property?.asking_price;
  const gap = askingPrice == null ? null : (askingPrice - price) / price;
  const marker = Math.max(0, Math.min(100, (gap + 0.5) * 100));

  return <section className="assessment-card" aria-labelledby="assessment-title" aria-live="polite" aria-atomic="true">
    <div className="assessment-heading">
      <h2 id="assessment-title">Estimated asking price</h2>
      {estimate && (stale || example) && <span>{stale ? 'Previous result' : 'Example estimate'}</span>}
    </div>
    {estimate ? <>
      <p className="estimate-amount">{format.format(price)} <small>MAD</small></p>
      <p className="estimate-location">{[property.district_name, cityName(property.city_slug)].filter(Boolean).join(', ')}</p>
      {gap !== null && <div className="price-gap">
        <dl className="comparison">
          <div><dt>Seller’s asking price</dt><dd>{format.format(askingPrice)} MAD</dd></div>
          <div><dt>Difference from estimate</dt><dd>{gap > 0 ? '+' : ''}{percent.format(gap)}</dd></div>
        </dl>
        <div className="gap-scale" aria-hidden="true"><i style={{ left: `${marker}%` }} /></div>
        <div className="gap-labels" aria-hidden="true"><span>50% below</span><span>Estimate</span><span>50% above</span></div>
      </div>}
    </> : <p className="empty-result">Submit the apartment details to see its estimated asking price.</p>}
  </section>;
}

function Metrics({ metrics, error }) {
  return <section id="metrics" className="model-evidence market-shell" aria-labelledby="metrics-title">
    <header className="evidence-heading">
      <div><p className="section-label">Held-out evaluation</p><h2 id="metrics-title">How the model performed</h2></div>
      <p>The histogram gradient boosting model was evaluated on {metrics ? `${format.format(metrics.testRows)} held-out listings` : 'held-out listings'}.</p>
    </header>
    {metrics ? <dl className="metric-strip">
      <div><dt>Mean absolute error</dt><dd>{format.format(metrics.mae)} <small>MAD</small></dd></div>
      <div><dt>Median absolute error</dt><dd>{format.format(metrics.medianAbsoluteError)} <small>MAD</small></dd></div>
      <div><dt>RMSE</dt><dd>{format.format(metrics.rmse)} <small>MAD</small></dd></div>
      <div><dt>MAPE</dt><dd>{percent.format(metrics.mape)}</dd></div>
      <div><dt>R²</dt><dd>{metrics.r2.toFixed(3)}</dd></div>
    </dl> : <p className="metrics-status" role="status">{error || 'Loading held-out metrics…'}</p>}
    <Diagnostics className="metric-panel market-diagnostics" />
  </section>;
}

function Methodology() {
  return <section id="method" className="market-shell market-method" aria-labelledby="method-title">
    <header className="evidence-heading">
      <div><p className="section-label">Methodology</p><h2 id="method-title">How the estimate works</h2></div>
      <p>The model learns from advertised apartment prices on Mubawab and Avito.</p>
    </header>
    <div className="method-grid">
      <section className="metric-panel">
        <h3>Estimate the asking price</h3>
        <p>Histogram gradient boosting uses the city, neighborhood, floor area, rooms, bedrooms, and bathrooms to estimate an asking price in MAD.</p>
      </section>
      <section className="metric-panel">
        <h3>Compare with a listing</h3>
        <p>Enter a seller’s asking price to see the percentage difference from the estimate. The asking price is used only for this comparison.</p>
      </section>
    </div>
    <div className="method-callout">
      <h3>What the results measure</h3>
      <p>The evaluation measures how closely the model predicts advertised asking prices on held-out listings.</p>
    </div>
  </section>;
}

function Market() {
  const [form, setForm] = useState(examples[0]);
  const [estimate, setEstimate] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [metricsError, setMetricsError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    request('/api/status')
      .then(({ regression }) => {
        if (!regression) throw new Error('Held-out metrics are unavailable.');
        setMetrics(regression);
      })
      .catch((failure) => setMetricsError(failure.message));
    requestEstimate(examples[0])
      .then(({ price }) => setEstimate({ price, property: examples[0], example: true }))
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
    const property = {
      ...form,
      district_name: form.district_name.trim() || null,
      asking_price: form.asking_price === '' ? null : Number(form.asking_price),
    };
    for (const { name } of layoutFields) property[name] = Number(property[name]);
    setBusy(true);
    setError('');
    try {
      const { price } = await requestEstimate(property);
      setEstimate({ price, property });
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
        <a href={import.meta.env.BASE_URL} className="market-brand">Darvalue<span>Market</span></a>
        <nav aria-label="Main navigation"><a href="#assessment">Estimate a price</a><a href="#method">How it works</a><a href="#metrics">Model results</a></nav>
      </div>
    </header>
    <main>
      <section className="market-intro">
        <div className="market-shell intro-inner">
          <div><p className="section-label">Moroccan apartment listings</p><h1>Put the asking price <em>in context.</em></h1>
            <p>Estimate a Moroccan apartment’s asking price from its location, size, and layout. Compare the estimate with a listing price if you have one.</p></div>
        </div>
      </section>
      <section id="assessment" className="market-shell market-workspace" aria-label="Apartment price estimate">
        <form className="listing-form" onSubmit={submit}>
          <h2>Listing details</h2>
          <p>Enter the apartment details to get a price estimate.</p>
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
              <InputNumber field={{ name: 'asking_price', label: 'Seller’s asking price', min: 100000, max: 20000000, unit: 'MAD', required: false }}
                value={form.asking_price} change={change} />
            </div>
            <div className="form-actions">
              <button className="evaluate-button" type="submit">{busy ? 'Estimating…' : 'Estimate price'}</button>
              <button type="button" className="example-button" onClick={() => {
                setForm(form.city_slug === examples[0].city_slug ? examples[1] : examples[0]);
                setStale(true);
                setError('');
              }}>Try another example</button>
            </div>
            {error && <p className="market-error" role="alert">{error}</p>}
          </fieldset>
        </form>
        <Result estimate={estimate} stale={stale} />
      </section>
      <Metrics metrics={metrics} error={metricsError} />
      <Methodology />
    </main>
    <footer className="market-shell market-footer"><a href="#assessment">Estimate a price</a><span>Research data from Mubawab and Avito</span></footer>
  </>;
}

createRoot(document.getElementById('root')).render(<Market />);
