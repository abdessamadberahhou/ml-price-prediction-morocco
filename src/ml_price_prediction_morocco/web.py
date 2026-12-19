"""Serve the built React estimator and its local prediction API."""

import argparse
import json
import math
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from .train import CATEGORICAL_FEATURES, FEATURE_LIMITS, FEATURES


def parse_property(data):
    if not isinstance(data, dict):
        raise ValueError("Provide the apartment details as an object.")

    property_data = {}
    for feature, (minimum, maximum) in FEATURE_LIMITS.items():
        value = data.get(feature)
        if (
            type(value) not in (int, float)
            or not minimum <= value <= maximum
            or (feature != "surface" and int(value) != value)
        ):
            label = "Floor area" if feature == "surface" else feature.capitalize()
            raise ValueError(f"{label} must be between {minimum} and {maximum}.")
        property_data[feature] = value

    for feature in CATEGORICAL_FEATURES:
        value = data.get(feature)
        label = "City" if feature == "city_slug" else "Neighborhood"
        if value is not None and (not isinstance(value, str) or len(value) > 100):
            raise ValueError(f"{label} must be at most 100 characters.")
        property_data[feature] = (value or "").strip()
    if not property_data["city_slug"]:
        raise ValueError("Enter a city to estimate the asking price.")
    return property_data


class Estimator:
    def __init__(self, model_path):
        import joblib
        import pandas as pd

        self.dataframe = pd.DataFrame
        self.model = joblib.load(model_path)
        encoder = self.model.named_steps["columntransformer"].named_transformers_["cat"].named_steps["onehotencoder"]
        self.categories = {
            feature: {value.casefold(): value for value in values}
            for feature, values in zip(CATEGORICAL_FEATURES, encoder.categories_)
        }

    def predict(self, property_data):
        for feature in CATEGORICAL_FEATURES:
            value = property_data[feature]
            property_data[feature] = self.categories[feature].get(value.casefold(), value) or math.nan
        row = self.dataframe([property_data], columns=FEATURES)
        return float(self.model.predict(row)[0])


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, estimator, directory):
        self.estimator = estimator
        super().__init__(*args, directory=directory)

    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/status":
            self.send_json(HTTPStatus.OK, {"modelReady": self.estimator is not None})
        elif path.startswith("/api/"):
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found."})
        else:
            super().do_GET()

    def do_POST(self):
        if urlsplit(self.path).path != "/api/predict":
            self.send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found."})
            return
        if self.estimator is None:
            self.send_json(HTTPStatus.SERVICE_UNAVAILABLE, {"error": "The trained model is unavailable."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 4096:
                raise ValueError("Provide the apartment details in a request under 4 KB.")
            raw = self.rfile.read(length)
            try:
                data = json.loads(raw)
            except (ValueError, RecursionError):
                raise ValueError("Provide valid JSON apartment details.") from None
            property_data = parse_property(data)
        except ValueError as error:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": str(error)})
            return

        price = self.estimator.predict(property_data)
        if not math.isfinite(price) or price <= 0:
            self.send_json(
                HTTPStatus.UNPROCESSABLE_ENTITY,
                {"error": "The model could not produce a positive estimate for these details."},
            )
            return
        self.send_json(HTTPStatus.OK, {"price": price})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, default=Path("outputs/ridge_estimator.joblib"))
    parser.add_argument("--directory", type=Path, default=Path("web/dist"))
    parser.add_argument("--port", type=int, default=4173)
    args = parser.parse_args()

    estimator = Estimator(args.model) if args.model.is_file() else None
    handler = partial(Handler, estimator=estimator, directory=str(args.directory))
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        mode = "trained model" if estimator else "preview mode"
        print(f"Darvalue running at http://127.0.0.1:{server.server_port} ({mode})", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
