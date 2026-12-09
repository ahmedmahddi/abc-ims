"""
Second batch of templates: legal watch register, waste register, accident
report, training attendance, worker meetings planning and report.

Run:  python3 -I scripts/source-extract/build_batch2.py <MTS root> <EBA root>
      MTS root = the extracted "MTS/" folder of MTS.zip
      EBA root = the folder that contains "Application 2025/"

Labels, column headings and template rows are read from the source files so
they stay verbatim (typos included). Only templates are produced: filled
registers are not imported (they contain names of people).
"""
import json, pathlib, sys
import docx
import openpyxl

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "seed" / "clients"
MTS = pathlib.Path(sys.argv[1])
EBA = pathlib.Path(sys.argv[2])

MTS_SRC = {
    "veille": MTS / "Fiche de fonction/Application QSE 2025/5-Veille légale réglementaire/ID-QSE-002 Veilles légales, réglementaires et normatives.xlsx",
    "dechets": MTS / "Processus QSE/Informations documentées/ID-QSE-016 Registre des déchets dangereux & non dangereux + AES.xlsx",
    "accident": MTS / "Processus QSE/Informations documentées/ID-QSE-009 Rapport accident de travail.docx",
    "planning": MTS / "Processus MRH/Informations Documentées/ID-MRH-019 Planning des réunions des Travailleurs.docx",
    "rapport": MTS / "Processus MRH/Informations Documentées/ID-MRH-020 Rapport des réunions des Travailleurs.docx",
}
EBA_SRC = {
    "veille": EBA / "Application 2025/4-Veille légale et réglementaires/ID-QSE-002 Veilles légales, réglementaires et normatives ben ayed.xlsx",
    "dechets": EBA / "Application 2025/8-Gestion de déchet (A revoir)/ID-QSE-017 Registre des déchets.xlsx",
}


def write(client, code, meta, definition):
    p = OUT / client / "templates" / f"{code}.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    obj = {"code": code, **meta, "definition": definition}
    p.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("wrote", p.relative_to(ROOT))


def clean(v):
    if v is None:
        return None
    s = str(v).replace("\xa0", " ").strip()
    return s or None


def opts(*labels):
    return [{"value": l, "label": l} for l in labels]


def opts_kv(*pairs):
    return [{"value": v, "label": l} for v, l in pairs]


def base(kind, title, orientation="portrait", notes=None, extra=None):
    d = {
        "schemaVersion": 1,
        "kind": kind,
        "languages": ["fr"],
        "page": {"orientation": orientation, "dir": "ltr"},
        "cartouche": {"title": title},
    }
    if extra:
        d["cartouche"]["extra"] = extra
    if notes:
        d["notes"] = notes
    return d


# ------------------------------------------------------------------ ID-QSE-002 veille légale

def veille(src, source_id, taux_note):
    ws = openpyxl.load_workbook(src).worksheets[0]
    title = clean(ws["C1"].value)
    heads = [clean(ws.cell(3, c).value) for c in range(1, 11)]
    keys = ["systeme", "domaine", "type", "refType", "titre", "conformite", "frequence", "risque", "planAction", "responsableEcheance"]
    cols = []
    for k, h in zip(keys, heads):
        col = {"key": k, "label": h, "type": "text"}
        if k in ("titre", "risque", "planAction"):
            col["type"] = "longtext"
        if k == "titre":
            col["width"] = "22%"
        if k == "conformite":
            col.update(type="choice", options=opts("C", "NC", "Non applicable"))
        cols.append(col)
    d = base("register", title, "landscape", notes=[
        f"Source {source_id} (registre en usage). Colonnes et libellés repris tels quels.",
        "Le taux de conformité est saisi à la main dans la source " + taux_note + " Calcul possible C ÷ (C + NC), non appliqué : à décider.",
        "MTS-153 (ancien modèle THEME / REFERENCE / RESUME…) n'est pas repris : question ouverte sur la mise en page à garder.",
        "Version non indiquée dans l'en-tête de la source : 00 par défaut.",
    ])
    d["tabs"] = [{
        "id": "textes", "name": clean(ws.title), "blocks": [
            {"id": "maj", "kind": "fields", "columns": 2, "fields": [
                {"key": "dateMaj", "label": "Date de mise à jour", "type": "flexDate"},
            ]},
            {"id": "textes_applicables", "kind": "table", "initialRows": 5, "columns": cols},
            {"id": "synthese", "kind": "fields", "columns": 2, "fields": [
                {"key": "taux", "label": "Taux de conformité", "type": "numberOrText", "help": "Saisi comme dans la source (ex. 0,94)."},
            ]},
        ],
    }]
    return d


# ------------------------------------------------------------------ registre des déchets

def expand_vertical_merges(ws):
    """Copy the value of each vertically merged range into every row it covers (first column only)."""
    filled = {}
    for m in ws.merged_cells.ranges:
        if m.max_row > m.min_row:
            v = ws.cell(m.min_row, m.min_col).value
            for r in range(m.min_row, m.max_row + 1):
                filled[(r, m.min_col)] = v
    return lambda r, c: filled.get((r, c), ws.cell(r, c).value)


def waste_columns(with_example):
    first = [{"key": "type", "label": "Type de déchet", "type": "longtext"}]
    if with_example:
        first.append({"key": "exemple", "label": "Exemple", "type": "longtext"})
    first.append({"key": "source", "label": "Source", "type": "longtext"})
    stages = []
    for prefix in ("collecte", "stockage", "elimination"):
        stages += [
            {"key": f"{prefix}Methode", "label": "Méthode", "type": "longtext"},
            {"key": f"{prefix}Responsable", "label": "Responsable", "type": "longtext"},
            {"key": f"{prefix}Frequence", "label": "Fréquence", "type": "longtext"},
        ]
    groups = [{"label": "", "span": len(first)}, {"label": "Collecte en interne", "span": 3}, {"label": "Stockage", "span": 3}, {"label": "Elimination", "span": 3}]
    return first + stages, groups


def waste_tab(ws, tab_id, header_row, with_example, take_rows):
    cols, groups = waste_columns(with_example)
    keys = [c["key"] for c in cols]
    rows = []
    if take_rows:
        get = expand_vertical_merges(ws)
        for r in range(header_row + 2, ws.max_row + 1):
            vals = [clean(get(r, c)) for c in range(1, len(keys) + 1)]
            if vals[0] in (None,) and not any(vals[1:]):
                continue
            if vals[3] == "Méthode":
                continue
            rows.append({k: v for k, v in zip(keys, vals) if v is not None})
    table = {"id": f"registre_{tab_id}", "kind": "table", "headerGroups": groups, "columns": cols, "initialRows": 0 if rows else 5}
    if rows:
        table["templateRows"] = rows
    return {
        "id": tab_id, "name": clean(ws.title), "orientation": "landscape", "blocks": [
            {"id": f"maj_{tab_id}", "kind": "fields", "columns": 2, "fields": [
                {"key": "dateMaj", "label": "Date mise à jour", "type": "flexDate"},
            ]},
            table,
        ],
    }


def dechets_mts():
    wb = openpyxl.load_workbook(MTS_SRC["dechets"])
    nd, dg = wb["Non Dangereux"], wb["Dangereux"]
    d = base("register", "REGISTRE DES DECHETS", "landscape", notes=[
        "Source MTS-167 (modèle). Les lignes d'exemple du modèle sont reprises et restent modifiables ; les cellules fusionnées verticalement sont recopiées sur chaque ligne.",
        "Le titre du fichier mentionne « + AES » mais le classeur n'a que deux onglets (Non Dangereux, Dangereux).",
    ])
    d["tabs"] = [waste_tab(nd, "non_dangereux", 6, True, True), waste_tab(dg, "dangereux", 7, True, True)]
    return d


def dechets_eba():
    wb = openpyxl.load_workbook(EBA_SRC["dechets"])
    nd, dg = wb["Non Dangereux"], wb["Dangereux"]
    d = base("register", "REGISTRE DES DECHETS", "landscape", notes=[
        "Mise en page reprise de EBA-190 (registre rempli, dossier « A revoir ») : le modèle vierge EBA-312 est illisible.",
        "Sans colonne « Exemple », contrairement à la copie MTS. Les lignes remplies ne sont pas reprises (elles contiennent un nom de personne) : à saisir dans un document.",
        "Ce registre répond à la NC mineure BV sur le tri des déchets.",
    ])
    d["tabs"] = [waste_tab(nd, "non_dangereux", 6, False, False), waste_tab(dg, "dangereux", 7, False, False)]
    return d


# ------------------------------------------------------------------ ID-QSE-009 rapport d'accident

def accident():
    doc = docx.Document(MTS_SRC["accident"])
    intro = clean(doc.paragraphs[0].text) or clean(next(p.text for p in doc.paragraphs if p.text.strip()))
    body = doc.tables[2].rows[0].cells
    parts = []
    for c in body[:2]:
        for line in c.text.split("\n"):
            s = clean(line)
            if s and s not in parts:
                parts.append(s)
    gravite = [clean(doc.tables[4].cell(r, c).text) for c in (0, 2) for r in range(1, 4)]  # left column, then right: by severity
    d = base("form", "Rapport accident de travail", notes=[
        "Source MTS-160 (modèle vierge). Libellés repris tels quels, fautes comprises.",
        "La silhouette du corps de la source n'est pas reproduite : les parties du corps listées à côté deviennent une case à cocher multiple.",
        "Chevauche ID-MRH-018 (fiche accident plus simple) : garder les deux ? question ouverte.",
    ])
    yes_no = opts_kv(("oui", "Oui"), ("non", "Non"))
    d["tabs"] = [{"id": "rapport", "name": "Rapport", "blocks": [
        {"id": "consigne", "kind": "static", "text": intro, "tone": "note"},
        {"id": "s_circonstances", "kind": "section", "title": "CIRCONSTANCES DE L’ACCIDENT", "blocks": [
            {"id": "circonstances", "kind": "fields", "columns": 2, "fields": [
                {"key": "date", "label": "Date", "type": "date"},
                {"key": "heure", "label": "Heure", "type": "text"},
                {"key": "lieu", "label": "Lieu", "type": "text"},
                {"key": "activite", "label": "Activité au moment de l’accident", "type": "longtext"},
            ]},
        ]},
        {"id": "s_explication", "kind": "section", "title": "Explication détaillées de l’accident", "blocks": [
            {"id": "explication", "kind": "richtext", "minLines": 5},
        ]},
        {"id": "lesions", "kind": "fields", "columns": 1, "fields": [
            {"key": "siege", "label": "Parties du corps atteintes", "type": "multiChoice", "inline": True,
             "options": [{"value": f"p{i:02d}", "label": p} for i, p in enumerate(parts, 1)]},
        ]},
        {"id": "s_epi", "kind": "section", "title": "LES EQUIPEMENT DE PROTECTION INDUVIDUELLE", "blocks": [
            {"id": "epi", "kind": "fields", "columns": 1, "fields": [
                {"key": "portEpi", "label": "Port des Equipements de Protection Individuelle au moment de l’accident", "type": "choice", "inline": True,
                 "options": opts_kv(("oui", "OUI"), ("non", "NON"))},
            ]},
        ]},
        {"id": "s_gravite", "kind": "section", "title": "GRAVITE DE L’ACCIDENT", "blocks": [
            {"id": "gravite", "kind": "fields", "columns": 1, "fields": [
                {"key": "gravite", "label": "Gravité", "type": "choice", "inline": True,
                 "options": [{"value": f"g{i}", "label": g} for i, g in enumerate(gravite, 1)]},
            ]},
        ]},
        {"id": "s_victime", "kind": "section", "title": "VICTIME", "blocks": [
            {"id": "victime", "kind": "fields", "columns": 2, "fields": [
                {"key": "nom", "label": "Nom", "type": "text"},
                {"key": "prenom", "label": "Prénom", "type": "text"},
                {"key": "age", "label": "Age", "type": "number"},
                {"key": "sexe", "label": "Sexe", "type": "text"},
                {"key": "service", "label": "Service", "type": "text"},
                {"key": "grade", "label": "Grade", "type": "text"},
                {"key": "fonction", "label": "Fonction", "type": "text"},
                {"key": "typeContrat", "label": "Type de contrat", "type": "text"},
                {"key": "dateEmbauche", "label": "Date d’embauche", "type": "flexDate"},
                {"key": "anciennete", "label": "Ancienneté", "type": "text"},
            ]},
            {"id": "evenement", "kind": "fields", "columns": 1, "fields": [
                {"key": "nature", "label": "Nature de l’évènement", "type": "choice", "inline": True, "options": opts_kv(
                    ("circulation", "Accident de circulation"), ("lieu_travail", "Accident survenu sur le lieu de travail"), ("maladie", "Maladie professionnelle"))},
            ]},
            {"id": "temoins", "kind": "table", "title": "Témoins", "initialRows": 2, "columns": [
                {"key": "nom", "label": "Nom", "type": "text"},
                {"key": "prenom", "label": "Prénom", "type": "text"},
                {"key": "fonction", "label": "Fonction", "type": "text"},
            ]},
            {"id": "autres_victimes", "kind": "fields", "columns": 1, "fields": [
                {"key": "autresVictimes", "label": "L’accident va-t-il fait d’autres victimes", "type": "choice", "inline": True, "options": yes_no},
            ]},
            {"id": "secours", "kind": "fields", "columns": 2, "fields": [
                {"key": "premiersSecours", "label": "Premiers secours", "type": "choice", "inline": True, "options": yes_no},
                {"key": "premiersSecoursPar", "label": "Premiers secours : oui, par", "type": "text"},
                {"key": "evacuation", "label": "Evacuation", "type": "choice", "inline": True, "options": yes_no},
                {"key": "evacuationPar", "label": "Evacuation : oui, par", "type": "text"},
            ]},
            {"id": "anomalies", "kind": "richtext", "label": "Les anomales existants", "minLines": 3},
            {"id": "causes", "kind": "richtext", "label": "L’analyse des causes", "minLines": 3},
            {"id": "mesures", "kind": "richtext", "label": "Mesures prises immédiatement", "minLines": 3},
        ]},
        {"id": "prevention", "kind": "richtext", "label": "Propositions des mesures de prévention à long terme :", "minLines": 4},
        {"id": "visas", "kind": "fields", "columns": 2, "fields": [
            {"key": "visaSdp", "label": "Visa responsable SDP", "type": "signature"},
            {"key": "visaTemoins", "label": "Visa des témoins", "type": "signature"},
        ]},
    ]}]
    return d


# ------------------------------------------------------------------ ID-MRH-008 liste de présence

def presence():
    d = base("form", "LISTE DE PRÉSENCE EN FORMATION", notes=[
        "Source MTS-125 (modèle vierge .doc). 12 lignes comme la feuille papier ; on peut en ajouter.",
        "Version non indiquée dans l'en-tête de la source : 00 par défaut.",
    ])
    d["tabs"] = [{"id": "liste", "name": "Liste", "blocks": [
        {"id": "session", "kind": "fields", "columns": 2, "fields": [
            {"key": "date", "label": "Date", "type": "date"},
            {"key": "objet", "label": "Objet", "type": "text"},
            {"key": "lieu", "label": "Lieu", "type": "text"},
            {"key": "formateur", "label": "Formateur", "type": "text"},
        ]},
        {"id": "presents", "kind": "table", "title": "Étaient présents :", "initialRows": 12, "columns": [
            {"key": "nomPrenom", "label": "Nom et Prénom", "type": "text"},
            {"key": "fonction", "label": "Fonction", "type": "text"},
            {"key": "signature", "label": "Signature", "type": "signature"},
        ]},
        {"id": "visas", "kind": "fields", "columns": 2, "fields": [
            {"key": "visaFormateur", "label": "VISA Formateur", "type": "signature"},
            {"key": "visaRmrh", "label": "VISA Responsable Management des Ressources", "type": "signature"},
        ]},
    ]}]
    return d


# ------------------------------------------------------------------ ID-MRH-019 planning des réunions

def planning():
    doc = docx.Document(MTS_SRC["planning"])
    paras = [clean(p.text) for p in doc.paragraphs if clean(p.text)]
    start = paras.index("Les objectifs généraux des réunions")
    end = paras.index("Validation Gérant")
    lines = []
    for p in paras[start + 1:end]:
        lines.append(f"\n{p}" if p in ("Consultation", "Participation") else f"• {p}")
    table = doc.tables[0]
    heads = [clean(c.text) for c in table.rows[0].cells]
    months = heads[2:]
    first_service = clean(table.rows[1].cells[0].text)
    cols = [
        {"key": "service", "label": heads[0], "type": "text"},
        {"key": "participants", "label": heads[1], "type": "longtext"},
        {"key": "theme", "label": "Thème de la réunion", "type": "longtext"},
    ] + [{"key": f"m{i:02d}", "label": m, "type": "checkbox", "width": "2.6rem"} for i, m in enumerate(months, 1)]
    d = base("planner", "PLANNING DES REUNIONS DES TRAVAILLEURS", "landscape", notes=[
        "Source MTS-135 (modèle) ; la colonne « Thème de la réunion » vient de la copie en usage MTS-098, qui ne garde que Juil…Déc. Ici les 12 mois.",
        "Les mois planifiés sont cochés (« + » dans la source).",
        "Version non indiquée dans l'en-tête de la source : 00 par défaut. Répond à ISO 45001 §5.4 (consultation et participation).",
    ])
    d["tabs"] = [{"id": "planning", "name": "Planning", "blocks": [
        {"id": "objectifs_titre", "kind": "heading", "text": "Les objectifs généraux des réunions", "level": 3},
        {"id": "objectifs", "kind": "static", "text": "\n".join(lines).strip()},
        {"id": "annee", "kind": "fields", "columns": 2, "fields": [{"key": "annee", "label": "Année", "type": "text"}]},
        {"id": "reunions", "kind": "table", "initialRows": 0, "columns": cols, "templateRows": [{"service": first_service}]},
        {"id": "validation", "kind": "fields", "columns": 2, "fields": [
            {"key": "validationGerant", "label": "Validation Gérant", "type": "signature"},
        ]},
    ]}]
    return d


# ------------------------------------------------------------------ ID-MRH-020 rapport des réunions

def rapport():
    doc = docx.Document(MTS_SRC["rapport"])
    t_presents, t_planifiee, t_sorties, t_reclam = doc.tables[:4]
    h = lambda t: [clean(c.text) for c in t.rows[0].cells]
    hp, hs, hr = h(t_presents), h(t_sorties), h(t_reclam)
    d = base("report", "RAPPORT DES REUNIONS DES TRVAILLEURS", notes=[
        "Source MTS-136 (modèle vierge). Titre repris tel quel (« TRVAILLEURS »).",
        f"La source imprime {len(t_presents.rows) - 1} lignes de présence et {len(t_sorties.rows) - 1} lignes d'actions ; ici {len(t_presents.rows) - 1} et 10, on peut en ajouter.",
        "Version non indiquée dans l'en-tête de la source : 00 par défaut.",
    ])
    d["tabs"] = [{"id": "rapport", "name": "Rapport", "blocks": [
        {"id": "reunion", "kind": "fields", "columns": 2, "fields": [
            {"key": "date", "label": "Date de réunion", "type": "date"},
            {"key": "planifiee", "label": "Réunion planifiée", "type": "choice", "inline": True, "options": opts_kv(("oui", "Oui"), ("non", "Non"))},
        ]},
        {"id": "presents", "kind": "table", "title": "Étaient présents", "initialRows": len(t_presents.rows) - 1, "columns": [
            {"key": "nomPrenom", "label": hp[0], "type": "text"},
            {"key": "fonction", "label": hp[1], "type": "text"},
            {"key": "signature", "label": hp[2], "type": "signature"},
        ]},
        {"id": "documents", "kind": "richtext", "label": "Documents utilisés", "minLines": 2},
        {"id": "sorties", "kind": "table", "title": "Éléments de sortie de la réunion", "initialRows": 10, "columns": [
            {"key": "nomPrenom", "label": hs[0], "type": "text"},
            {"key": "actionsBesoins", "label": hs[1], "type": "longtext", "width": "35%"},
            {"key": "responsable", "label": hs[2], "type": "text"},
            {"key": "datePrevue", "label": hs[3], "type": "flexDate"},
            {"key": "realisation", "label": hs[4], "type": "text"},
        ]},
        {"id": "reclamations", "kind": "table", "title": "Réclamations :", "initialRows": len(t_reclam.rows) - 1, "columns": [
            {"key": "nomPrenom", "label": hr[0], "type": "text"},
            {"key": "motif", "label": hr[1], "type": "longtext"},
            {"key": "actions", "label": hr[2], "type": "longtext"},
        ]},
    ]}]
    return d


if __name__ == "__main__":
    write("mts", "ID-QSE-002", {"title": "Veille légale, réglementaire et normative", "version": "00", "documentDate": "24/04/2025", "folder": "Processus QSE"},
          veille(MTS_SRC["veille"], "MTS-024", "(0.94 sous la colonne CONFORMITE)."))
    write("eba", "ID-QSE-002", {"title": "Veille légale, réglementaire et normative", "version": "00", "documentDate": "21/05/2025", "folder": "Processus QSE"},
          veille(EBA_SRC["veille"], "EBA-070", "(« =77/85 » sous la colonne CONFORMITE)."))
    write("mts", "ID-QSE-016", {"title": "Registre des déchets dangereux & non dangereux", "version": "00", "documentDate": "24/04/2025", "folder": "Processus QSE"}, dechets_mts())
    write("eba", "ID-QSE-017", {"title": "Registre des déchets dangereux & non dangereux", "version": "00", "documentDate": "21/05/2025", "folder": "Processus QSE"}, dechets_eba())
    write("mts", "ID-QSE-009", {"title": "Rapport accident de travail", "version": "00", "documentDate": "24/04/25", "folder": "Processus QSE"}, accident())
    write("mts", "ID-MRH-008", {"title": "Liste de présence en formation", "version": "00", "documentDate": "07/04/2025", "folder": "Processus MRH"}, presence())
    write("mts", "ID-MRH-019", {"title": "Planning des réunions des travailleurs", "version": "00", "documentDate": "07/04/2025", "folder": "Processus MRH"}, planning())
    write("mts", "ID-MRH-020", {"title": "Rapport des réunions des travailleurs", "version": "00", "documentDate": "07/04/2025", "folder": "Processus MRH"}, rapport())
