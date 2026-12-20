"""Normalize listing locations using the upstream notebook methodology."""

import re
import unicodedata

import numpy as np
import pandas as pd

ALIAS = {"sidi-rahal": "sidi-rahhal", "skhirate": "skhirat", "ain-attig": "ain-atig",
         "casa": "casablanca", "fez": "fes", "tangier": "tanger", "ben-guerir": "benguerir"}
FOURRE_TOUT = {"had-soualem", "sidi-rahhal"}           # slugs Avito peu fiables
REMPLISSAGE = {"autre-secteur", "toute-la-ville"}       # = quartier inconnu

def slugify(texte):
    """'Maârif Extension' -> 'maarif-extension' (minuscules, sans accents ni ponctuation)."""
    if pd.isna(texte):
        return np.nan
    texte = unicodedata.normalize("NFKD", str(texte)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", texte).strip("-")


def clean_geography(listings):
    df_clean = listings.copy()
    VILLES = set(df_clean.loc[df_clean.source.eq(1), "city_slug"].replace(ALIAS)) | {
        "kenitra", "fes", "sale", "tetouan", "martil", "saidia", "asilah", "tamesna", "mdiq", "fnideq",
        "nador", "beni-mellal", "safi", "essaouira", "ifrane", "khouribga", "larache", "taza", "khemisset",
        "tiznit", "azemmour", "laayoune", "dakhla", "ouarzazate", "taroudant", "al-hoceima", "berkane",
        "inezgane", "tit-mellil", "nouaceur", "mediouna", "benguerir", "drargua", "guercif", "selouane",
        "oued-laou", "cabo-negro", "sidi-bouzid"}
    MOTIF_VILLE = {v: re.compile(r"(^|-)" + v + r"(-|$)") for v in VILLES}

    def ville_du_titre(titre):
        """Renvoie la ville citée dans le titre, seulement s'il y en a exactement une."""
        t = slugify(titre)
        if pd.isna(t):
            return np.nan
        t = re.sub(r"(^|-)casa(-|$)", r"\1casablanca\2", t)
        trouvees = {v for v, motif in MOTIF_VILLE.items() if motif.search(t)}
        return trouvees.pop() if len(trouvees) == 1 else np.nan

    avito = df_clean.source.eq(2)
    slug = df_clean.city_slug.map(slugify).replace(ALIAS)
    segment = df_clean.listing_url.str.extract(r"www\.avito\.ma/fr/([^/]+)/")[0].map(slugify).replace(ALIAS)
    titre = df_clean.listing_title.map(ville_du_titre)
    slug_fiable = slug.where(slug.isin(VILLES - FOURRE_TOUT))

    # Étape 3 : ville majoritaire de chaque quartier Avito (appris sur les annonces dont la ville est sûre)
    connus = pd.DataFrame({"quartier": segment, "ville": titre.fillna(slug_fiable)})
    connus = connus[avito & ~segment.isin(VILLES)].dropna()
    parts = connus.groupby("quartier").ville.value_counts(normalize=True).rename("part").reset_index()
    parts = parts[parts.part.ge(0.8) & parts.quartier.map(connus.quartier.value_counts()).ge(5)]
    ville_du_quartier = segment.map(dict(zip(parts.quartier, parts.ville)))

    ville_avito = (titre                                    # 1. titre
                   .fillna(segment.where(segment.isin(VILLES)))   # 2. URL = ville
                   .fillna(ville_du_quartier)                     # 3. quartier -> ville majoritaire
                   .fillna(slug_fiable))                          # 4. city_slug fiable
    df_clean["city"] = ville_avito.where(avito, slug)

    quartier = df_clean.district_name.map(slugify)
    quartier = quartier.fillna(segment.where(avito & ~segment.isin(VILLES)))
    df_clean["district"] = quartier.where(~quartier.isin(REMPLISSAGE)).replace({"centre-ville": "centre"})
    df_clean["city_district"] = (df_clean.city + " - " + df_clean.district).where(
        df_clean.city.notna() & df_clean.district.notna())
    return df_clean
