import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { apiUrl } from './api.js';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-500.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import './style.css';
import ProjectOverview from './ProjectOverview.jsx';
import { cities, districts, cityName, citySlug } from './locations.js';

const icons = {
  brand: <><path d="M4 20V10l8-6 8 6v10H4Z"/><path d="M9 20v-6a3 3 0 0 1 6 0v6"/></>,
  building: <><path d="M4 21h16M6 21V5l12-2v18M10 8h1m3 0h1m-5 4h1m3 0h1m-5 4h1m3 0h1"/></>,
  pin: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  district: <><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></>,
  ruler: <><rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 7v4m5-4v3m5-3v4"/></>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  minus: <path d="M5 12h14"/>,
  plus: <path d="M5 12h14m-7-7v14"/>,
  chart: <><path d="M4 19V5m0 14h16M8 15l4-5 3 2 5-6m-4 0h4v4"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></>,
};

function Icon({ name, size = 19 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}

const examples = [
  { city_slug: 'casablanca', district_name: 'Maarif', surface: 80, rooms: 3, bedrooms: 2, bathrooms: 1, price: 1196000 },
  { city_slug: 'casablanca', district_name: 'Sidi Moumen', surface: 80, rooms: 3, bedrooms: 2, bathrooms: 1, price: 566000 },
  { city_slug: 'marrakech', district_name: 'Guéliz', surface: 120, rooms: 4, bedrooms: 3, bathrooms: 2, price: 1939000 },
];

const otherCity = '__other__';
const counts = [
  { name: 'rooms', label: 'Rooms', min: 1, max: 10 },
  { name: 'bedrooms', label: 'Bedrooms', min: 0, max: 8 },
  { name: 'bathrooms', label: 'Bathrooms', min: 1, max: 6 },
];
const number = new Intl.NumberFormat('en-MA', { maximumFractionDigits: 0 });
const fields = ({ price, ...property }) => property;
const exampleResult = ({ price, ...property }) => ({ price, property, example: true });

function Counter({ name, label, value, min, max, onChange }) {
  return <div className="counter-field">
    <label htmlFor={name}>{label}</label>
    <div className="counter">
      <button type="button" aria-label={`Decrease ${label.toLowerCase()}`} disabled={value === '' || Number(value) <= min}
        onClick={() => onChange(name, Math.max(min, Number(value) - 1))}><Icon name="minus" size={15} /></button>
      <input id={name} type="number" min={min} max={max} step="1" value={value} required
        onChange={(event) => onChange(name, event.target.value)} />
      <button type="button" aria-label={`Increase ${label.toLowerCase()}`} disabled={value !== '' && Number(value) >= max}
        onClick={() => onChange(name, value === '' ? min : Math.min(max, Number(value) + 1))}><Icon name="plus" size={15} /></button>
    </div>
  </div>;
}

function App() {
  const [form, setForm] = useState(() => fields(examples[0]));
  const [customCity, setCustomCity] = useState(false);
  const [result, setResult] = useState(() => exampleResult(examples[0]));
  const [modelReady, setModelReady] = useState(false);
  const [priceModel, setPriceModel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [edited, setEdited] = useState(false);
  const sampleMenu = useRef(null);
  const resultCard = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(apiUrl('/api/status'), { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((status) => {
        setModelReady(status?.modelReady === true);
        setPriceModel(status?.priceModel ?? null);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  function change(name, value) {
    setForm((current) => ({
      ...current,
      [name]: value,
      ...(name === 'city_slug' && citySlug(value) !== citySlug(current.city_slug) ? { district_name: '' } : {}),
    }));
    setEdited(true);
    setError('');
  }

  function showResult(nextResult) {
    setResult(nextResult);
    setEdited(false);
    if (window.matchMedia('(max-width: 760px)').matches) {
      resultCard.current.scrollIntoView({ block: 'nearest' });
    }
  }

  function loadExample(example) {
    setForm(fields(example));
    setCustomCity(false);
    setError('');
    sampleMenu.current.open = false;
    sampleMenu.current.querySelector('summary').focus({ preventScroll: true });
    showResult(exampleResult(example));
  }

  async function estimate(event) {
    event.preventDefault();
    const property = {
      city_slug: citySlug(form.city_slug),
      district_name: form.district_name.trim() || null,
      surface: Number(form.surface),
      rooms: Number(form.rooms),
      bedrooms: Number(form.bedrooms),
      bathrooms: Number(form.bathrooms),
    };
    if (!property.city_slug) {
      setError('Enter a city to estimate the asking price.');
      return;
    }
    setError('');
    if (!modelReady) {
      const example = examples.find(({ price, ...sample }) => Object.keys(sample).every((key) =>
        key === 'district_name' ? sample[key].toLowerCase() === property[key]?.toLowerCase() : sample[key] === property[key]
      ));
      if (example) {
        showResult(exampleResult(example));
      } else {
        setError('Custom estimates require the trained model. Choose a saved example to continue in preview mode.');
      }
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(apiUrl('/api/predict'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(property),
        signal: AbortSignal.timeout(10000),
      });
      const data = await response.json();
      if (response.status === 503) setModelReady(false);
      if (!response.ok || !Number.isFinite(data.price)) {
        setError(data.error || 'The model is temporarily unavailable. Try again in a moment.');
        return;
      }
      showResult({ price: data.price, property, example: false });
    } catch {
      setError('The model service could not be reached. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }

  const resultLabel = [result.property.district_name, cityName(result.property.city_slug)].filter(Boolean).join(', ');

  return <>
    <header className="topbar">
      <div className="shell topbar-inner">
        <a className="brand" href="#top" aria-label="Darvalue home">
          <span className="brand-mark"><Icon name="brand" size={23} /></span>Darvalue<span className="brand-dot">.</span>
        </a>
        <nav aria-label="Main navigation">
          <a href="#estimator" className="estimator-link">Estimator</a>
          <a href="#project" className="project-link">Project overview</a>
        </nav>
        <div className="mode"><span className={modelReady ? 'mode-dot live' : 'mode-dot'} />{modelReady ? (priceModel === 'HGB' ? 'HGB online' : 'Model online') : 'Preview mode'}</div>
      </div>
    </header>

    <main id="top" className="shell">
      <section className="intro" aria-labelledby="page-title">
        <p className="eyebrow"><span /> MOROCCO REAL ESTATE</p>
        <h1 id="page-title">What’s your apartment <em>worth?</em></h1>
        <p className="intro-copy">Estimate an apartment’s asking price in Morocco using its location, size, and layout.</p>
      </section>

      <div id="estimator" className="workspace">
        <section className="panel form-panel" aria-labelledby="details-title">
          <div className="panel-heading">
            <div className="heading-icon"><Icon name="building" size={22} /></div>
            <div><h2 id="details-title">Property details</h2><p>Tell us a little about the apartment.</p></div>
          </div>
          <form onSubmit={estimate}>
            <fieldset disabled={busy}>
              <div className="location-grid">
                <div className="field">
                  <label htmlFor="city">City</label>
                  <div className="input-wrap city-select"><Icon name="pin" />
                    <select id="city" value={customCity ? otherCity : form.city_slug} onChange={(event) => {
                      const value = event.target.value;
                      setCustomCity(value === otherCity);
                      change('city_slug', value === otherCity ? '' : value);
                    }} required>
                      {Array.from(cities, ([key, name]) => <option key={key} value={key}>{name}</option>)}
                      <option value={otherCity}>Other city…</option>
                    </select>
                    <Icon name="chevron" size={15} />
                  </div>
                  {customCity && <div className="custom-city">
                    <label htmlFor="custom-city">City name</label>
                    <div className="input-wrap">
                      <input id="custom-city" placeholder="Enter a city" maxLength="100" value={form.city_slug}
                        onChange={(event) => change('city_slug', event.target.value)} required />
                    </div>
                  </div>}
                </div>
                <div className="field">
                  <label htmlFor="district">Neighborhood <span className="optional">Optional</span></label>
                  <div className="input-wrap"><Icon name="district" size={17} />
                    <input id="district" list="districts" placeholder="e.g. Maarif" maxLength="100" value={form.district_name} onChange={(event) => change('district_name', event.target.value)} />
                    <datalist id="districts">{(districts.get(citySlug(form.city_slug)) ?? []).map((district) => <option key={district} value={district} />)}</datalist>
                  </div>
                </div>
              </div>
              <div className="field surface-field">
                <label htmlFor="surface">Floor area</label>
                <div className="input-wrap"><Icon name="ruler" />
                  <input id="surface" type="number" inputMode="decimal" min="15" max="500" step="any" value={form.surface} onChange={(event) => change('surface', event.target.value)} required />
                  <span className="unit">m²</span>
                </div>
              </div>

              <div className="counter-grid">
                {counts.map((count) => <Counter key={count.name} {...count} value={form[count.name]} onChange={change} />)}
              </div>

              <button className="primary" type="submit">{busy ? 'Estimating…' : 'Estimate price'}<Icon name="arrow" size={19} /></button>
              {error && <p className="form-error" role="alert">{error}</p>}
              <details className="samples" ref={sampleMenu} onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  sampleMenu.current.open = false;
                  sampleMenu.current.querySelector('summary').focus();
                }
              }}>
                <summary>Try a saved example <Icon name="chevron" size={14} /></summary>
                <div className="sample-options">
                  {examples.map((sample) => <button type="button" key={sample.district_name} onClick={() => loadExample(sample)}>{sample.district_name}, {cityName(sample.city_slug)}</button>)}
                </div>
              </details>
            </fieldset>
          </form>
        </section>

        <aside className="result-column" aria-label="Price result">
          <section ref={resultCard} className="panel result-panel" aria-labelledby="result-title" aria-live="polite" aria-atomic="true">
            <div className="result-top">
              <div className="heading-icon result-icon"><Icon name="chart" size={21} /></div>
              {(edited || result.example) && <span className="result-tag">{edited ? 'Previous result' : 'Saved example'}</span>}
            </div>
            <h2 id="result-title">Estimated asking price</h2>
            <p className="price"><strong>{number.format(result.price)}</strong><span>MAD</span></p>
            <div className="result-meta">
              <span><Icon name="pin" size={17} />{resultLabel}</span>
              <span><Icon name="ruler" size={17} />{number.format(result.property.surface)} m²</span>
              <span>{number.format(result.price / result.property.surface)} MAD/m²</span>
            </div>
          </section>
          <figure className="architecture">
            <img src={`${import.meta.env.BASE_URL}marrakech-courtyard.webp`} alt="Sunlit terracotta arches in a Moroccan courtyard" width="900" height="600" />
            <figcaption>Marrakech-inspired courtyard</figcaption>
          </figure>
        </aside>
      </div>

      <ProjectOverview />

      <footer className="footer">
        <span><Icon name="info" size={17} /> Estimates reflect advertised prices and vary with listing quality.</span>
        <a href={`${import.meta.env.BASE_URL}market.html`}>Market Lens · Assess an asking price</a>
      </footer>
    </main>

  </>;
}

createRoot(document.getElementById('root')).render(<App />);
