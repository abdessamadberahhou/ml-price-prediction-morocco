const maxRequestBytes = 4096;

function json(payload, status = 200, headers = {}) {
  return Response.json(payload, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

async function readProperty(request) {
  if (!request.body) throw new Error('Provide the apartment details as a JSON object.');
  const reader = request.body.getReader();
  const bytes = new Uint8Array(maxRequestBytes);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > bytes.length) {
      await reader.cancel();
      throw new Error('The apartment details must fit in a 4 KB request.');
    }
    bytes.set(value, length);
    length += value.length;
  }

  let property;
  try {
    property = JSON.parse(new TextDecoder().decode(bytes.subarray(0, length)));
  } catch {
    throw new Error('Provide valid JSON apartment details.');
  }
  if (!property || typeof property !== 'object' || Array.isArray(property)) {
    throw new Error('Provide the apartment details as an object.');
  }
  return property;
}

function estimate(model, property) {
  let price = model.intercept;
  for (const [feature, { weight, mean, scale, range }] of Object.entries(model.numeric)) {
    const value = property[feature];
    const [minimum, maximum] = range;
    if (!Number.isFinite(value) || value < minimum || value > maximum ||
        (feature !== 'surface' && !Number.isInteger(value))) {
      const label = feature === 'surface' ? 'Floor area' : feature[0].toUpperCase() + feature.slice(1);
      throw new Error(`${label} must be between ${minimum} and ${maximum}.`);
    }
    price += (value - mean) / scale * weight;
  }

  for (const [feature, weights] of Object.entries(model.categorical)) {
    const input = property[feature];
    const label = feature === 'city_slug' ? 'City' : 'Neighborhood';
    if (input != null && (typeof input !== 'string' || input.length > 100)) {
      throw new Error(`${label} must be at most 100 characters.`);
    }
    const category = input?.trim().toLowerCase();
    if (!category && feature === 'city_slug') throw new Error('Enter a city to estimate the asking price.');
    const key = category || 'unknown';
    if (Object.hasOwn(weights, key)) price += weights[key];
  }
  return price;
}

function decodeAsset(encoded) {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function estimateHgb(model, property) {
  const normalize = (value = '') => value.normalize('NFKD').replace(/[^\x00-\x7F]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const slug = normalize(property.city_slug);
  const city = Object.hasOwn(model.aliases, slug) ? model.aliases[slug] : slug;
  const neighborhood = normalize(property.district_name ?? '');
  const district = neighborhood === 'centre-ville' ? 'centre' : neighborhood;
  const cityDistrict = district && !model.missingDistricts.includes(district) ? `${city} - ${district}` : '';
  const features = [city, cityDistrict].map((key, index) => {
    const categories = model.categories[index];
    return Object.hasOwn(categories, key) ? categories[key] : null;
  });
  features.push(...model.numeric.map((key) => property[key]));
  let logPrice = model.baseline;
  for (const tree of model.trees) {
    let node = tree[0];
    while (node.length > 1) {
      const [index, split, left, right, missingLeft] = node;
      const value = features[index];
      let goesLeft = missingLeft;
      if (value !== null) {
        goesLeft = Array.isArray(split)
          ? Boolean((split[value >>> 5] >>> (value & 31)) & 1)
          : value <= split;
      }
      node = tree[goesLeft ? left : right];
    }
    logPrice += node[0];
  }
  return Math.expm1(logPrice);
}

function classify(assessment, askingPrice, price, surface) {
  const ridge = Math.max(price, assessment.priceFloor);
  const features = [Math.log(askingPrice / ridge), Math.log(surface), Math.log(ridge / surface)];
  let [atLeastFair, expensive] = assessment.cutoffs.map(({ intercept, weights }) => {
    const logit = weights.reduce((sum, weight, index) => sum + weight * features[index], intercept);
    return 1 / (1 + Math.exp(-logit));
  });
  if (expensive > atLeastFair) {
    atLeastFair = expensive = (atLeastFair + expensive) / 2;
  }
  const scores = [1 - atLeastFair, atLeastFair - expensive, expensive];
  return {
    label: assessment.metrics.labels[scores.indexOf(Math.max(...scores))],
    scores,
  };
}

export function createWorker(model, assets) {
  const site = createSite(model, assets);
  return {
    async fetch(request) {
      const path = new URL(request.url).pathname;
      const isApi = path.startsWith('/api/');
      const fromPages = isApi && model.pagesOrigin && request.headers.get('Origin') === model.pagesOrigin;
      if (fromPages && request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': model.pagesOrigin,
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
            Vary: 'Origin',
          },
        });
      }

      const response = await site.fetch(request);
      if (isApi && model.pagesOrigin) response.headers.append('Vary', 'Origin');
      if (fromPages) response.headers.set('Access-Control-Allow-Origin', model.pagesOrigin);
      return response;
    },
  };
}

function createSite(model, assets) {
  return {
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === '/api/status') {
        return request.method === 'GET'
          ? json(model.hgb ? { modelReady: true, priceModel: 'HGB', regression: model.hgb.metrics } : { modelReady: true })
          : json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' });
      }
      const isAssessment = path === '/api/assessment';
      if (path === '/api/assessment/metrics') {
        if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { Allow: 'GET' });
        return model.assessment
          ? json({ ...model.assessment.metrics, boosting: model.hgb?.metrics })
          : json({ error: 'The classification model is unavailable.' }, 503);
      }
      if (path === '/api/predict' || isAssessment) {
        if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405, { Allow: 'POST' });
        if (isAssessment && !model.assessment) {
          return json({ error: 'The classification model is unavailable.' }, 503);
        }
        let property;
        let price;
        try {
          property = await readProperty(request);
          if (isAssessment && (!Number.isFinite(property.asking_price) ||
              property.asking_price < 100_000 || property.asking_price > 20_000_000)) {
            throw new Error('Asking price must be between 100,000 and 20,000,000 MAD.');
          }
          price = estimate(model, property);
          if (!isAssessment && model.hgb) price = estimateHgb(model.hgb, property);
        } catch (error) {
          return json({ error: error.message }, 400);
        }
        if (!Number.isFinite(price) || price <= 0) {
          return json({ error: 'The model could not produce a positive estimate for these details.' }, 422);
        }
        return isAssessment
          ? json({
            price,
            boostingPrice: model.hgb ? estimateHgb(model.hgb, property) : undefined,
            ...classify(model.assessment, property.asking_price, price, property.surface),
          })
          : json({ price });
      }

      const asset = Object.hasOwn(assets, path) ? assets[path] : null;
      if (!asset) return new Response('Not found', { status: 404 });
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      }
      const [type, encoded] = asset;
      return new Response(request.method === 'HEAD' ? null : decodeAsset(encoded), {
        headers: {
          'Content-Type': type,
          'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    },
  };
}
