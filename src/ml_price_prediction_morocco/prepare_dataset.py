"""Build the shareable, compressed copy of the listings dataset.

The raw export carries columns from the database it came from and free text in
which some sellers left phone numbers. This script drops those columns, replaces
the phone numbers with "[phone]", and writes a zip archive small enough to
version with the code. The training scripts read the CSV inside unchanged.
"""

import argparse
import re
import zipfile
from pathlib import Path

INTERNAL_COLUMNS = ["id", "is_active", "country"]
FREE_TEXT_COLUMNS = ["listing_title", "description", "district_name"]

# Moroccan phone numbers: a prefix (0, 212, +212, 00212, optionally followed
# by "(0)"), then 5-8 and eight more digits, with any run of spaces, dots,
# dashes or brackets between digits. Matches "06 61 23 45 67", "0661234567",
# "+212 (0)6 61 23 45 67", "212 690-767010" and "wa.me/212602966335".
_SEP = r"[\s.\-()]*"
PHONE_PATTERN = re.compile(
    rf"(?<!\d)(?:(?:\+|00)?\s*212{_SEP}(?:0{_SEP})?|0{_SEP})[5-8](?:{_SEP}\d){{8}}(?!\d)"
)


def redact_phones(text):
    return PHONE_PATTERN.sub("[phone]", text)


def prepare(source, archive):
    import pandas as pd

    listings = pd.read_csv(source, low_memory=False)
    listings = listings.drop(columns=[c for c in INTERNAL_COLUMNS if c in listings.columns])

    redacted = 0
    for column in FREE_TEXT_COLUMNS:
        text = listings[column].fillna("").astype(str)
        cleaned = text.map(redact_phones)
        redacted += int((cleaned != text).sum())
        listings[column] = cleaned.where(listings[column].notna())

    archive.parent.mkdir(parents=True, exist_ok=True)
    csv_name = source.name
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.writestr(csv_name, listings.to_csv(index=False))

    print(
        f"Wrote {archive} ({archive.stat().st_size / 1e6:.1f} MB): {len(listings):,} listings, "
        f"{redacted:,} text fields redacted."
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, default=Path("data/scraped_sales_listings.csv"))
    parser.add_argument("--output", type=Path, default=Path("data/scraped_sales_listings.csv.zip"))
    args = parser.parse_args()
    if not args.csv.is_file():
        parser.error(f"Listing CSV missing: {args.csv}")
    prepare(args.csv, args.output)


if __name__ == "__main__":
    main()
