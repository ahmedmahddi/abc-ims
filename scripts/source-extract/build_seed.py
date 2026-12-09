"""
Build the seed JSON (clients, folders, templates, example instances) from the
analysis specs and, for two large documents, directly from the client's source
files so that labels, criteria and formulas are verbatim.

Run:  python3 -I scripts/source-extract/build_seed.py <EBA root folder>
      (EBA root = the folder that contains "Application 2025/")

Outputs seed/clients/<client>/... . Personal data (names, phones, IDs, PINs)
is never read into the seed: only roles and document content.
"""
import json, os, re, sys, datetime, pathlib
import openpyxl
import docx

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "seed" / "clients"


def write(client, rel, obj):
    p = OUT / client / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def clean(s):
    if s is None:
        return None
    if isinstance(s, str):
        s = s.replace("\xa0", " ").rstrip()
        return s
    return s


def to_cell(v):
    if v is None:
        return None
    if isinstance(v, datetime.datetime):
        return v.date().isoformat()
    if isinstance(v, (int, float)):
        return v
    return clean(str(v))


def opts(*pairs):
    return [{"value": v, "label": l} for v, l in pairs]


# ------------------------------------------------------------------ shared blocks

def nc_form_definition(notes):
    """Fiche de traitement de non-conformité (ID-QSE-008): same consultant layout for both clients."""
    action_cols = lambda resp_label, delai_label: [
        {"key": "action", "label": "Action", "type": "longtext", "width": "60%"},
        {"key": "responsable", "label": resp_label, "type": "text"},
        {"key": "delai", "label": delai_label, "type": "flexDate", "placeholder": "date ou texte (ex. Fin 2025)"},
    ]
    realisees = opts(("oui", "Oui"), ("non", "Non"), ("en_cours", "En cours"))
    return {
        "schemaVersion": 1,
        "kind": "form",
        "languages": ["fr"],
        "page": {"orientation": "portrait", "dir": "ltr"},
        "cartouche": {"title": "Fiche de traitement de non-conformité", "extra": ["PAGE : 1/1"]},
        "notes": notes,
        "tabs": [{
            "id": "fiche", "name": "Fiche",
            "blocks": [
                {"id": "s_source", "kind": "section", "title": "Source de la non-conformité", "blocks": [
                    {"id": "source", "kind": "fields", "columns": 1, "fields": [
                        {"key": "source", "label": "Source", "type": "multiChoice", "inline": True, "options": opts(
                            ("reclamation", "Réclamation client"),
                            ("audit", "Audit"),
                            ("indicateur", "Indicateur non atteint"),
                            ("dysfonctionnement", "Dysfonctionnement/non application SMI"),
                            ("legal", "Non satisfaction d'une exigence légale / réglementaire"),
                            ("urgence", "Situation d'urgence"),
                            ("produit", "Produit non conforme"),
                        )},
                    ]},
                ]},
                {"id": "s_constat", "kind": "section", "title": "Constat & Non-conformité", "blocks": [
                    {"id": "constat", "kind": "richtext", "minLines": 4},
                    {"id": "constat_meta", "kind": "fields", "columns": 2, "fields": [
                        {"key": "constatePar", "label": "Constaté par", "type": "text"},
                        {"key": "date", "label": "Date", "type": "flexDate"},
                    ]},
                ]},
                {"id": "s_correction", "kind": "section", "title": "Les actions de correction (Immédiate)", "blocks": [
                    {"id": "corrections", "kind": "table", "columns": action_cols("Responsable", "Délai"), "initialRows": 3},
                    {"id": "correction_suivi", "kind": "fields", "columns": 2, "fields": [
                        {"key": "responsableSuivi", "label": "Responsable de suivi", "type": "text"},
                        {"key": "realisees", "label": "Actions réalisées", "type": "choice", "inline": True, "options": realisees},
                        {"key": "commentaires", "label": "Commentaires", "type": "longtext"},
                    ]},
                ]},
                {"id": "s_causes", "kind": "section", "title": "Recherche des causes à l'origine de la non-conformité", "blocks": [
                    {"id": "causes", "kind": "fields", "columns": 1, "fields": [
                        {"key": "matiere", "label": "Matière", "type": "longtext"},
                        {"key": "mainOeuvre", "label": "Main d'œuvre", "type": "longtext"},
                        {"key": "methode", "label": "Méthode", "type": "longtext"},
                        {"key": "materiel", "label": "Matériel", "type": "longtext"},
                        {"key": "milieu", "label": "Milieu", "type": "longtext"},
                    ]},
                ]},
                {"id": "s_correctives", "kind": "section", "title": "Les actions correctives", "blocks": [
                    {"id": "correctives", "kind": "table", "columns": action_cols("Responsable(s)", "Délais"), "initialRows": 3},
                    {"id": "correctives_suivi", "kind": "fields", "columns": 2, "fields": [
                        {"key": "responsableSuivi", "label": "Responsable de suivi", "type": "text"},
                        {"key": "realisees", "label": "Actions réalisées", "type": "choice", "inline": True, "options": realisees},
                        {"key": "commentaires", "label": "Commentaires", "type": "longtext"},
                    ]},
                ]},
                {"id": "s_risques", "kind": "section", "title": "Risques / Opportunités", "blocks": [
                    {"id": "risques", "kind": "richtext", "minLines": 2},
                ]},
                {"id": "s_efficacite", "kind": "section", "title": "Mesure de l'efficacité", "blocks": [
                    {"id": "efficacite", "kind": "fields", "columns": 3, "fields": [
                        {"key": "methode", "label": "Méthode", "type": "longtext"},
                        {"key": "responsable", "label": "Responsable", "type": "text"},
                        {"key": "delais", "label": "Délais", "type": "flexDate"},
                    ]},
                ]},
                {"id": "s_modif", "kind": "section", "title": "Besoin de modification du système", "blocks": [
                    {"id": "modif", "kind": "fields", "columns": 2, "fields": [
                        {"key": "besoin", "label": "Besoin", "type": "choice", "inline": True, "options": opts(("oui", "Oui"), ("non", "Non"))},
                        {"key": "precision", "label": "Si oui, préciser", "type": "text"},
                    ]},
                ]},
            ],
        }],
    }


# ------------------------------------------------------------------ EBA

def eba_demande_intervention():
    return {
        "code": "ID-GSM-002", "title": "Demande d'intervention – مطلب تصليح", "version": "00",
        "documentDate": "12/05/2025", "folder": "Processus gestion des ressources matérielles",
        "definition": {
            "schemaVersion": 1, "kind": "form", "languages": ["ar"],
            "page": {"orientation": "portrait", "dir": "rtl"},
            "cartouche": {"title": {"ar": "مطلب تصليح", "fr": "DEMANDE D'INTERVENTION"}},
            "notes": [
                "Source EBA-348. Corps entièrement en arabe, de droite à gauche.",
                "Question ouverte : les types de panne sont-ils exclusifs ? Par défaut : plusieurs choix.",
                "Pas de numéro de demande dans la source : ne pas en inventer.",
            ],
            "tabs": [{"id": "demande", "name": {"ar": "مطلب تصليح"}, "blocks": [
                {"id": "demande", "kind": "fields", "columns": 1, "fields": [
                    {"key": "date", "label": "التاريخ", "type": "date"},
                    {"key": "demandeur", "label": "مقدم الطلب", "type": "text"},
                    {"key": "vehicule", "label": "نوع العربة", "type": "text"},
                    {"key": "panne", "label": "طبيعة العطب", "type": "multiChoice", "inline": True, "options": opts(
                        ("fuite_huile", "تسريب زيت"), ("temperature", "حرارة"),
                        ("bruit_moteur", "صوت غريب في المحرك"), ("feux", "أضواء"), ("freins", "فرامل"))},
                    {"key": "autre", "label": "آخر", "type": "longtext", "lines": 2},
                ]},
                {"id": "reception", "kind": "fields", "columns": 2, "fields": [
                    {"key": "dateReception", "label": "تاريخ الاستلام", "type": "date"},
                    {"key": "approbation", "label": "الموافقة على التصليح", "type": "text"},
                ]},
                {"id": "signatures", "kind": "fields", "columns": 2, "fields": [
                    {"key": "sigMecanicien", "label": "إمضاء الميكانيكي", "type": "signature"},
                    {"key": "sigDemandeur", "label": "إمضاء مقدم الطلب", "type": "signature"},
                ]},
            ]}],
        },
    }


def eba_registre_nc():
    base = [
        ("num", "N°", "number", {"width": "3rem"}),
        ("designation", "Désignation NC", "longtext", {"width": "18rem"}),
        ("date", "Date", "flexDate", {}),
        ("origine", "Origine de la NC", "text", {}),
        ("correction", "Action de correction", "longtext", {"width": "14rem"}),
        ("respCorrection", "Responsable", "text", {}),
        ("clotureCorrection", "Date de clôture", "flexDate", {}),
        ("corrective", "Action corrective", "longtext", {"width": "14rem"}),
        ("respCorrective", "Responsable", "text", {}),
        ("clotureCorrective", "Date de clôture", "flexDate", {}),
    ]
    tail = [("efficacite", "Efficacité", "text", {}), ("observation", "Observation", "longtext", {})]
    with_eval = [("dateEvalEfficacite", "Date évaluation efficacité", "flexDate", {})]
    tab3 = [
        ("num", "N°", "number", {"width": "3rem"}),
        ("designation", "Désignation NC", "longtext", {"width": "18rem"}),
        ("date", "Date", "flexDate", {}),
        ("action", "Action de correction / Action corrective", "longtext", {"width": "18rem"}),
        ("resp", "Resp", "text", {}),
        ("cloture", "Date de clôture", "flexDate", {}),
        ("efficacite", "Efficacité", "text", {}),
        ("observation", "Observation", "longtext", {}),
    ]

    def cols(spec):
        out = []
        for k, l, t, extra in spec:
            c = {"key": k, "label": l, "type": t, **extra}
            if t == "flexDate":
                c["placeholder"] = "date ou texte"
            out.append(c)
        return out

    tabs = [
        ("audit", "NC Audit interne", base + tail),
        ("indicateurs", "NC Indicateurs non atteints", base + tail),
        ("produit", "NC PRODUIT-SERVICE-RECLAMATION", tab3),
        ("urgence", "NC SITUATION D'URGENCE-ACCIDENT", base + with_eval + tail),
        ("veille", "NC Veille", base + with_eval + tail),
    ]
    return {
        "code": "ID-QSE-012", "title": "Registre de traitement des non-conformités", "version": "00",
        "documentDate": "21/05/25", "folder": "Application 2025/10-Traitement des NC",
        "definition": {
            "schemaVersion": 1, "kind": "register", "languages": ["fr"],
            "page": {"orientation": "landscape", "dir": "ltr"},
            "cartouche": {"title": "REGISTRE DE TRAITEMENT DES NON CONFORMITES"},
            "notes": [
                "Source EBA-032 (5 onglets). Les colonnes Date / Date de clôture acceptent date ou texte ('Septembre 2025', 'Fin 2025').",
                "N° saisi à la main, pas de renumérotation automatique (comme la source).",
                "La mise en forme 'date de cette semaine' sur G10/J10/J11 n'est pas reproduite (accidentelle).",
            ],
            "tabs": [{"id": t, "name": name, "blocks": [
                {"id": f"reg_{t}", "kind": "table", "columns": cols(spec), "initialRows": 1},
            ]} for t, name, spec in tabs],
        },
    }


ZONE_KEYS = {
    "zone/unité d'œuvre": "zone", "activité": "activite", "danger": "danger", "risque sst": "risqueSST",
    "dommage 1": "dommage1", "risque management": "risqueManagement", "action de prévention": "actionPrevention",
    "actions après évaluation de risque": "actionsApres", "responsable": "responsable", "échéance": "echeance",
    "moyen de surveillance": "moyenSurveillance", "date de ré-évaluation": "dateReevaluation",
    "efficacité 1": "efficacite1", "risque résiduel": "risqueResiduel", "cause": "cause", "dommage 2": "dommage2",
    "actions à envisager ou renforcer": "actionsRenforcer", "responsable 2": "responsable2",
    "échéance 2": "echeance2", "échéance 3": "echeance3", "efficacité 3": "efficacite3",
    "g": "G", "p": "P", "m": "M", "c1": "C1", "priorité 1": "Priorite1", "g'": "G_r", "p'": "P_r", "n": "N",
    "c2": "C2", "c2=\n(p'*g'*n)": "C2", "priorité 2": "Priorite2", "c3": "C3",
}
SCORE14 = opts(*[(str(i), str(i)) for i in range(1, 5)])
SCORE13 = opts(*[(str(i), str(i)) for i in range(1, 4)])
PRIORITY_STYLES = [{"equals": 1, "tone": "red"}, {"equals": 2, "tone": "orange"}, {"equals": 3, "tone": "green"}]


def zone_tab(ws, ws_values, tab_id):
    """Columns, formulas (translated to column keys), merged groups and rows of one zone sheet."""
    hdr = 2
    letters, columns, used = [], [], {}
    for c in ws[hdr]:
        if c.value is None:
            continue
        label = clean(str(c.value))
        base = ZONE_KEYS.get(label.strip().lower())
        if base is None:
            raise SystemExit(f"Unknown header {label!r} in {ws.title}")
        n = used.get(base, 0)
        used[base] = n + 1
        key = base if n == 0 else f"{base}_{n + 1}"
        letters.append(c.column_letter)
        columns.append({"key": key, "label": label.strip()})
    letter_key = dict(zip(letters, [c["key"] for c in columns]))

    # first formula per column
    formulas = {}
    for row in ws.iter_rows(min_row=hdr + 1):
        for c in row:
            if isinstance(c.value, str) and c.value.startswith("=") and c.column_letter in letter_key:
                formulas.setdefault(c.column_letter, c.value)

    merged_cols = {ws.cell(row=1, column=m.min_col).column_letter for m in ws.merged_cells.ranges if m.min_row > hdr and m.max_row > m.min_row}

    for letter, col in zip(letters, columns):
        k = col["key"]
        if letter in formulas:
            src = formulas[letter]
            translated = re.sub(r"\$?([A-Z]{1,2})\$?\d+", lambda m: letter_key[m.group(1)], src[1:])
            col.update({"type": "calculated", "formula": translated, "sourceFormula": src,
                        "format": "number" if k.startswith("C") else "integer", "blankWhenInputsBlank": True})
            if k.startswith("Priorite"):
                col["styles"] = PRIORITY_STYLES
        elif k in ("G", "P", "M", "G_r", "P_r", "G_r_2", "P_r_2"):
            col.update({"type": "choice", "options": SCORE14, "width": "3.2rem"})
        elif k in ("N", "N_2"):
            col.update({"type": "choice", "options": SCORE13, "width": "3.2rem"})
        elif k.startswith("C") or k.startswith("Priorite"):
            col.update({"type": "number", "width": "4rem"})
        elif k.startswith("echeance") or k.startswith("dateReevaluation"):
            col.update({"type": "flexDate", "dateFormat": "mmm-yy" if k.startswith("echeance") else "dd/mm/yyyy"})
        else:
            col.update({"type": "longtext"})
        if letter in merged_cols:
            col["mergeDown"] = True
        if ws.column_dimensions[letter].hidden:
            col["hidden"] = True

    rows, cached = [], []
    for r in range(hdr + 1, ws.max_row + 1):
        cells, any_value = {}, False
        for letter, col in zip(letters, columns):
            v = ws[f"{letter}{r}"].value
            if col["type"] == "calculated":
                continue
            v = to_cell(v)
            if isinstance(v, str) and v.strip() == "":
                v = None
            if col["type"] == "choice" and v is not None:
                v = str(int(v)) if isinstance(v, (int, float)) else str(v)
            cells[col["key"]] = v
            any_value = any_value or v is not None
        if not any_value:
            continue
        rows.append(cells)
        cached.append({col["key"]: ws_values[f"{letter}{r}"].value for letter, col in zip(letters, columns) if col["type"] == "calculated"})
    block = {"id": f"zone_{tab_id}", "kind": "table", "columns": columns, "initialRows": 1}
    return block, rows, cached


def eba_mmq(eba_root):
    f = next(pathlib.Path(eba_root, "Application 2025").rglob("MMQ-QSE-002*.xlsx"))
    wb = openpyxl.load_workbook(f)
    wv = openpyxl.load_workbook(f, data_only=True)
    cs = wb["Critère SST "]
    v = lambda ref: clean(cs[ref].value)

    criteria_blocks = [
        {"id": "crit_g", "kind": "table", "title": v("A2"), "readOnly": True, "initialRows": 0,
         "columns": [{"key": "critere", "label": "Critères", "type": "longtext"}, {"key": "note", "label": v("B4"), "type": "number"}],
         "templateRows": [{"critere": v(f"A{r}"), "note": cs[f"B{r}"].value} for r in range(5, 9)]},
        {"id": "crit_p", "kind": "table", "title": v("D2"), "readOnly": True, "initialRows": 0,
         "columns": [{"key": "critere", "label": "Critères", "type": "longtext"}, {"key": "note", "label": v("E4"), "type": "number"}],
         "templateRows": [{"critere": v(f"D{r}"), "note": cs[f"E{r}"].value} for r in range(5, 9)]},
        {"id": "crit_m", "kind": "table", "title": v("G2"), "readOnly": True, "initialRows": 0,
         "columns": [{"key": "details", "label": "Détails", "type": "longtext"}, {"key": "note", "label": "Note", "type": "number"}],
         "templateRows": [{"details": v(f"G{r}"), "note": cs[f"H{r}"].value} for r in range(5, 9)]},
        {"id": "crit_formules", "kind": "static", "tone": "legend", "text": f"{v('A10')}\n{v('A12')}"},
        {"id": "crit_n", "kind": "table", "title": v("A14"), "readOnly": True, "initialRows": 0,
         "columns": [{"key": "critere", "label": "Critères", "type": "longtext"}, {"key": "note", "label": v("B16"), "type": "number"}],
         "templateRows": [{"critere": v(f"A{r}"), "note": cs[f"B{r}"].value} for r in range(17, 20)]},
        {"id": "crit_eff1", "kind": "table", "title": v("D14"), "readOnly": True, "initialRows": 0,
         "columns": [{"key": "critere", "label": "Critères", "type": "text"}, {"key": "note", "label": "Note E", "type": "number"}],
         "templateRows": [{"critere": v(f"D{r}"), "note": cs[f"E{r}"].value} for r in range(17, 20)]},
        {"id": "crit_eff2", "kind": "table", "title": v("G14"), "readOnly": True, "initialRows": 0,
         "columns": [{"key": "critere", "label": "Critères", "type": "text"}, {"key": "note", "label": "Note E", "type": "number"}],
         "templateRows": [{"critere": v(f"G{r}"), "note": cs[f"H{r}"].value} for r in range(17, 19)]},
        {"id": "crit_priorite", "kind": "table", "title": v("A22"), "readOnly": True, "initialRows": 0,
         "columns": [{"key": "niveau", "label": "Niveau", "type": "text"}, {"key": "seuil", "label": "C1", "type": "text"}],
         "templateRows": [{"niveau": v(f"A{r}"), "seuil": v(f"B{r}")} for r in range(23, 26)]},
    ]

    zones, instance_tabs, cached = [], {}, {}
    for sheet, tid in [("Parc", "parc"), ("Administration", "administration"), ("Chantier ", "chantier"), ("Trafic routier", "trafic")]:
        block, rows, cache = zone_tab(wb[sheet], wv[sheet], tid)
        zones.append({"id": tid, "name": sheet.strip(), "orientation": "landscape", "blocks": [block]})
        instance_tabs[block["id"]] = rows
        cached[block["id"]] = cache

    op = wb["Opportunités"]
    op_cols = []
    for c in op[3]:
        if c.value is None:
            continue
        label = clean(str(c.value)).strip()
        key = re.sub(r"[^A-Za-z]", "", label.title()) or f"c{c.column}"
        key = key[0].lower() + key[1:]
        op_cols.append({"key": key, "label": label, "type": "flexDate" if label.startswith("Échéance") else "longtext"})
    co = wb["Critères évaluation opportunité"]

    page_garde = {"id": "garde", "kind": "fields", "columns": 2, "fields": [
        {"key": "dateCreation", "label": "Date de création", "type": "date"},
        {"key": "dateRevue", "label": "Date de revue", "type": "date"},
        {"key": "redacteur", "label": "Rédacteur", "type": "text"},
        {"key": "verificateur", "label": "Vérificateur et approbateur", "type": "text"},
    ]}

    definition = {
        "schemaVersion": 1, "kind": "matrix", "languages": ["fr"],
        "page": {"orientation": "landscape", "dir": "ltr"},
        "cartouche": {"title": "MANUEL D'IDENTIFICATION DES DANGERS SST"},
        "notes": [
            "Source EBA-051. Formules reproduites telles quelles (traduites colonne par colonne).",
            "Signalé, non corrigé : C1 = 3·G·P·M (les poids s'annulent) ; seuils de Trafic routier priorité 2 (<8, <24, >23) différents des autres onglets ; légende 'Supérieur à 37' vs formule '>36'.",
            "Choix par défaut (question ouverte) : C et Priorité restent vides tant que G/P/M sont vides (Excel afficherait 0 et 3).",
        ],
        "tabs": [
            {"id": "garde", "name": "Page de garde", "orientation": "portrait", "blocks": [
                page_garde,
                {"id": "garde_contenu", "kind": "static", "text": "\n".join(clean(wb["Page de garde"][f"A{r}"].value) for r in range(11, 20))},
            ]},
            {"id": "procedure", "name": "Procédure", "orientation": "portrait", "blocks": [
                {"id": "procedure_texte", "kind": "richtext", "label": clean(wb["Procédure"]["D2"].value), "minLines": 20},
            ]},
            {"id": "critere_sst", "name": "Critère SST", "orientation": "portrait", "blocks": criteria_blocks},
            {"id": "critere_opp", "name": "Critères évaluation opportunité", "orientation": "portrait", "blocks": [
                {"id": "crit_opp", "kind": "static", "text": "\n".join(clean(co[f"A{r}"].value) for r in range(5, 8))},
            ]},
            *zones,
            {"id": "opportunites", "name": "Opportunités", "orientation": "landscape", "blocks": [
                {"id": "opportunites", "kind": "table", "columns": op_cols, "initialRows": 1},
            ]},
        ],
    }

    # Procedure text (document content, consultant wording). Company legal name replaced by its short code.
    proc = wb["Procédure"]
    parts = []
    for row in proc.iter_rows(min_row=5):
        for c in row:
            if isinstance(c.value, str) and c.value.strip():
                parts.append(clean(c.value).strip())
    procedure_text = "\n\n".join(parts).replace("Entreprise Abdellatif Ben Ayed", "EBA")

    g = wb["Page de garde"]
    data = {
        "garde": {"dateCreation": to_cell(g["C5"].value), "dateRevue": to_cell(g["C6"].value),
                  "redacteur": clean(g["C7"].value), "verificateur": clean(g["C8"].value)},
        "procedure_texte": procedure_text,
        **{bid: {"rows": [{"id": f"r{i + 1}", "cells": cells} for i, cells in enumerate(rows)]} for bid, rows in instance_tabs.items()},
        "opportunites": {"rows": []},
    }
    template = {"code": "MMQ-QSE-002", "title": "Manuel d'analyse des dangers SST", "version": "00",
                "documentDate": "30/06/2025", "folder": "Application 2025/2-Analyse des risques-dangers-aspects-opportunités",
                "definition": definition}
    instance = {"template": "MMQ-QSE-002", "title": "MMQ-QSE-002 Manuel d'analyse des dangers SST – 2025",
                "documentDate": "30/06/2025", "data": data}
    return template, instance, cached


def eba_pcs_gsm(eba_root):
    f = next(pathlib.Path(eba_root).rglob("Processus gestion des ressources matérielles v 01.docx"))
    d = docx.Document(f)
    t3 = d.tables[3]
    txt = lambda cell: "\n".join(clean(p.text) for p in cell.paragraphs).strip()

    def section_text(row_idx):
        full = txt(t3.rows[row_idx].cells[0])
        head, _, body = full.partition("\n")
        return head.strip(), body.strip()

    sections = [section_text(i) for i in range(4)]
    s8_head, s8_body = section_text(16)

    def uniq(row):
        # Horizontally merged cells come back once per grid column: keep one.
        out, seen = [], []
        for c in row.cells:
            if any(c._tc is e for e in seen):
                continue
            seen.append(c._tc)
            out.append(txt(c))
        return out

    obj_rows = []
    prev_obj = None
    for r in t3.rows[6:9]:
        vals = uniq(r)
        if len(vals) == 3:  # indicator spans two columns (no separate "Mesure")
            vals = [vals[0], vals[1], "", vals[2]]
        obj = vals[0]
        obj_rows.append({"objectif": None if obj == prev_obj else obj, "indicateur": vals[1], "mesure": vals[2], "cible": vals[3]})
        prev_obj = obj
    s6 = uniq(t3.rows[12])
    s7 = uniq(t3.rows[15])

    flow = d.tables[4]
    flow_rows = []
    for r in flow.rows[1:]:
        vals = uniq(r)
        if not any(vals):
            continue
        keys = ["etape", "entrees", "activites", "responsable", "interactions", "sorties", "description", "documents"]
        flow_rows.append(dict(zip(keys, vals)))

    diffusion_rows = [dict(zip(["num", "lieu", "fonctions", "ai"], uniq(d.tables[0].rows[1])))]
    revision_rows = [dict(zip(["revision", "date", "objet"], uniq(r))) for r in d.tables[1].rows[1:] if any(uniq(r))]

    definition = {
        "schemaVersion": 1, "kind": "procedure", "languages": ["fr"],
        "page": {"orientation": "portrait", "dir": "ltr"},
        "cartouche": {"title": "Processus gestion des ressources matérielles"},
        "notes": [
            "Source EBA-359 (v01). Mise en page commune à toutes les fiches processus (PCS-*) du consultant.",
            "Étapes numérotées 1, 2, 3, 5, 6, 7 dans la source (pas d'étape 4) : reproduit tel quel.",
            "LIS-QSE-001 liste ce code comme 'GSM-MRS' (incohérence signalée).",
        ],
        "tabs": [
            {"id": "fiche", "name": "Fiche processus", "blocks": [
                {"id": "diffusion", "kind": "table", "title": "POINT DE DIFFUSION", "initialRows": 1, "columns": [
                    {"key": "num", "label": "N° point de diffusion", "type": "text"},
                    {"key": "lieu", "label": "Lieu", "type": "text"},
                    {"key": "fonctions", "label": "Fonctions concernées", "type": "text"},
                    {"key": "ai", "label": "A/I", "type": "choice", "options": opts(("A", "A"), ("I", "I"))}]},
                {"id": "diffusion_legende", "kind": "static", "tone": "legend", "text": "A : Pour application.\nI : Pour information."},
                {"id": "revisions", "kind": "table", "title": "Historique des révisions", "initialRows": 1, "columns": [
                    {"key": "revision", "label": "Révision", "type": "text", "width": "5rem"},
                    {"key": "date", "label": "Date", "type": "flexDate", "width": "8rem"},
                    {"key": "objet", "label": "Objet de la modification", "type": "text"}]},
                {"id": "validation", "kind": "matrix", "title": "Validation",
                 "rows": [{"id": "nom", "label": "Nom et prénom"}, {"id": "fonction", "label": "Fonction"},
                          {"id": "signature", "label": "Signature", "type": "signature"}],
                 "columns": [{"id": "redacteur", "label": "Rédacteur"}, {"id": "verificateur", "label": "Vérificateur"},
                             {"id": "approbateur", "label": "Approbateur"}]},
                *[{"id": f"s{i + 1}", "kind": "richtext", "label": head} for i, (head, _) in enumerate(sections)],
                {"id": "s5", "kind": "table", "title": "5. Objectifs et indicateurs :", "initialRows": 1, "columns": [
                    {"key": "objectif", "label": "Objectifs", "type": "longtext", "mergeDown": True},
                    {"key": "indicateur", "label": "Indicateur", "type": "longtext"},
                    {"key": "mesure", "label": "Mesure de la performance", "type": "longtext"},
                    {"key": "cible", "label": "Cible /Fréquence", "type": "text"}]},
                {"id": "s6", "kind": "table", "title": "6. Fournisseurs et clients du processus :", "initialRows": 1, "columns": [
                    {"key": "fournisseurs", "label": "Fournisseurs du processus", "type": "longtext"},
                    {"key": "clients", "label": "Clients du processus", "type": "longtext"},
                    {"key": "exigences", "label": "Exigences", "type": "longtext"}]},
                {"id": "s7", "kind": "table", "title": "7. Début et fin du processus :", "initialRows": 1, "columns": [
                    {"key": "debut", "label": "Début du processus", "type": "longtext"},
                    {"key": "fin", "label": "Fin du processus", "type": "longtext"}]},
                {"id": "s8", "kind": "richtext", "label": s8_head},
            ]},
            {"id": "deroulement", "name": "9. Déroulement", "orientation": "landscape", "blocks": [
                {"id": "flow", "kind": "table", "initialRows": 1, "columns": [
                    {"key": "etape", "label": "Étape N°", "type": "text", "width": "3.5rem"},
                    {"key": "entrees", "label": "Données d'entrée", "type": "longtext"},
                    {"key": "activites", "label": "Activités du processus", "type": "longtext"},
                    {"key": "responsable", "label": "Responsable", "type": "longtext"},
                    {"key": "interactions", "label": "Interactions", "type": "longtext"},
                    {"key": "sorties", "label": "Données de sortie", "type": "longtext"},
                    {"key": "description", "label": "Description", "type": "longtext", "width": "18rem"},
                    {"key": "documents", "label": "Documents associés", "type": "longtext"}]},
            ]},
        ],
    }
    rid = iter(range(1, 1000))
    rows = lambda items: {"rows": [{"id": f"r{next(rid)}", "cells": c} for c in items]}
    data = {
        "diffusion": rows(diffusion_rows),
        "revisions": rows(revision_rows),
        "validation": {"columns": [], "cells": {"fonction": {
            "redacteur": {"value": "Responsable gestion des matérielles"},
            "verificateur": {"value": "R QSE"}, "approbateur": {"value": "Gérant"}}}},
        **{f"s{i + 1}": body for i, (_, body) in enumerate(sections)},
        "s5": rows(obj_rows),
        "s6": rows([dict(zip(["fournisseurs", "clients", "exigences"], s6))]),
        "s7": rows([dict(zip(["debut", "fin"], s7))]),
        "s8": s8_body,
        "flow": rows(flow_rows),
    }
    for k in ("s1", "s2", "s3", "s4", "s8"):
        data[k] = data[k].replace("l’entreprise Abdellatif Ben Ayed", "l’entreprise EBA").replace("l'entreprise Abdellatif Ben Ayed", "l'entreprise EBA")
    template = {"code": "PCS-GSM", "title": "Processus gestion des ressources matérielles", "version": "01",
                "documentDate": "14/10/2025", "folder": "Processus gestion des ressources matérielles", "definition": definition}
    instance = {"template": "PCS-GSM", "title": "PCS-GSM Processus gestion des ressources matérielles (v01)",
                "documentDate": "14/10/2025", "data": data}
    return template, instance


def eba_inspection(eba_root):
    f = next(pathlib.Path(eba_root, "Application 2025").rglob("5-Rapport inspection (Admin et Parc) Octobre.docx"))
    d = docx.Document(f)

    def checklist(table, bid, title):
        groups, order = {}, []
        for i, r in enumerate(table.rows[1:]):
            dom, crit = clean(r.cells[0].text).strip(), clean(r.cells[1].text).strip()
            if dom.startswith("Taux de conformité"):
                continue
            if dom not in groups:
                groups[dom] = []
                order.append(dom)
            groups[dom].append({"id": f"{bid}{len(sum(groups.values(), [])) + 1}", "text": crit})
        return {"id": bid, "kind": "checklist", "title": title, "domainLabel": "Domaine", "itemLabel": "Critère d'inspection",
                "options": opts(("C", "Conforme"), ("NC", "Non conforme")), "observations": True,
                "groups": [{"label": g, "items": groups[g]} for g in order],
                "rate": {"label": "Taux de conformité", "numerator": "C", "denominator": ["C", "NC"], "format": "percent"}}

    admin = checklist(d.tables[0], "admin", "Administration")
    parc = checklist(d.tables[1], "parc", "Parc")
    return {
        "code": "ID-QSE-007", "title": "Rapport HSE mensuel – inspection Administration et Parc", "version": "02",
        "documentDate": "14/10/2025", "folder": "Application 2025/9-Inspection (Administration et Parc)",
        "definition": {
            "schemaVersion": 1, "kind": "report", "languages": ["fr"],
            "page": {"orientation": "portrait", "dir": "ltr"},
            "cartouche": {"title": "Rapport HSE (Mensuel)"},
            "notes": [
                "Source EBA-196 (modèle v02 vierge, 24 critères Administration, 46 Parc). Les rapports de juin à septembre ont été faits sur v00 (42 critères Parc).",
                "Taux de section = Conformes / (Conformes + Non conformes). Taux global = moyenne des deux taux (méthode constatée en juin et juillet). Question ouverte : ou taux poolé ?",
                "Responsable : 'QSE' pré-imprimé dans la source ; laissé vide ici (exemple ou valeur par défaut ? à confirmer).",
            ],
            "tabs": [{"id": "rapport", "name": "Rapport", "blocks": [
                {"id": "entete", "kind": "fields", "columns": 3, "fields": [
                    {"key": "date", "label": "Date", "type": "date"},
                    {"key": "numero", "label": "Inspection N°", "type": "text"},
                    {"key": "responsable", "label": "Responsable", "type": "text"},
                ]},
                admin, parc,
                {"id": "global", "kind": "fields", "columns": 1, "fields": [
                    {"key": "tauxGlobal", "label": "Taux de conformité global", "type": "calculated",
                     "formula": "AVERAGE(rate_admin, rate_parc)", "format": "percent", "blankWhenInputsBlank": True,
                     "sourceFormula": "(saisi à la main dans la source : moyenne des deux taux)"},
                ]},
            ]}],
        },
    }


# ------------------------------------------------------------------ MTS

def mts_ach007():
    def crit(key, label, pairs):
        return {"key": key, "label": label, "type": "choice",
                "options": [{"value": str(s), "label": f"{s} – {l}", "score": s} for l, s in pairs]}
    criteria = [
        ("prix", "prix", [("Le plus cher", 5), ("Le prix moyen", 15), ("Le moins cher", 25)]),
        ("delais", "Délais de livraison", [("Retard non acceptable", 0), ("Retard acceptable", 15), ("Livraison à temps", 25)]),
        ("paiement", "Modalité de paiement", [("Au comptant", 5), ("Entre 30 et 120 jours", 15), ("Plus que 120 jours", 25)]),
        ("qualite", "Qualité", [("Produit non conforme", 0), ("Produit conforme avec dérogation", 15), ("Produit conforme", 25)]),
        ("sstEnv", "Respect des exigences SST et ENV", [("Aucun", 5), ("Partiel", 15), ("Total", 25)]),
    ]
    crit_rows = [{"critere": label if i == 0 else None, "niveau": l, "note": s}
                 for _, label, pairs in criteria for i, (l, s) in enumerate(pairs)]
    cnc = opts(("C", "C"), ("NC", "NC"))
    return {
        "code": "ID-ACH-007", "title": "Registre de suivi des commandes et d'évaluation des fournisseurs", "version": "00",
        "documentDate": "07-04-25", "folder": "Processus Achat",
        "definition": {
            "schemaVersion": 1, "kind": "register", "languages": ["fr"],
            "page": {"orientation": "landscape", "dir": "ltr"},
            "cartouche": {"title": "Registre de suivi des commandes et d'évaluation des fournisseurs"},
            "notes": [
                "Source MTS-071 (modèle) ; formule Moyenne = SUM(notes)/125 reprise des exemplaires remplis MTS-055/056.",
                "Question ouverte : échelle officielle (modèle : >20 / 15–20 / <15 ; exemplaires : >70 / 50–70 / <50). Les deux textes sont affichés.",
                "Décision non calculée automatiquement (saisie dans la source).",
            ],
            "tabs": [{"id": "periode", "name": "Période", "blocks": [
                {"id": "criteres", "kind": "table", "title": "Critères d'évaluation", "readOnly": True, "initialRows": 0,
                 "columns": [{"key": "critere", "label": "Critère", "type": "text", "mergeDown": True},
                             {"key": "niveau", "label": "Niveau", "type": "text"},
                             {"key": "note", "label": "Note", "type": "number"}],
                 "templateRows": crit_rows},
                {"id": "acceptation", "kind": "static", "tone": "legend", "text":
                    "Note d'acceptation (modèle) : > 20 accepté ; entre 15 et 20 accepté sous réserve ; < 15 écarté.\n"
                    "Note d'acceptation (exemplaires remplis) : > 70 performant ; entre 50 et 70 moyennement performant ; < 50 non performant (à écarter)."},
                {"id": "commandes", "kind": "table", "initialRows": 1,
                 "headerGroups": [{"label": "Définition commande", "span": 6}, {"label": "Délai", "span": 2},
                                  {"label": "Réception", "span": 3}, {"label": "Évaluation fournisseurs", "span": 6},
                                  {"label": "", "span": 1}],
                 "columns": [
                     {"key": "dateCde", "label": "Date Cde", "type": "flexDate"},
                     {"key": "numBon", "label": "N° Bon Cde", "type": "text"},
                     {"key": "fournisseur", "label": "Fournisseur", "type": "text"},
                     {"key": "produits", "label": "Produits achetés", "type": "longtext"},
                     {"key": "prixUnitaire", "label": "Prix unitaire", "type": "numberOrText"},
                     {"key": "quantite", "label": "Quantité", "type": "numberOrText"},
                     {"key": "datePrevue", "label": "Date prévue", "type": "flexDate"},
                     {"key": "delaiCNC", "label": "C/NC", "type": "choice", "options": cnc},
                     {"key": "dateReception", "label": "Date réception", "type": "flexDate"},
                     {"key": "quantiteRecue", "label": "Quantité reçue", "type": "numberOrText"},
                     {"key": "receptionCNC", "label": "C/NC", "type": "choice", "options": cnc},
                     *[crit(k, l, p) for k, l, p in criteria],
                     {"key": "moyenne", "label": "Moyenne (Somme des notes /5)", "type": "calculated",
                      "formula": "SUM(prix,delais,paiement,qualite,sstEnv)/125", "sourceFormula": "=SUM(J28:N28)/125",
                      "format": "percent", "blankWhenInputsBlank": True},
                     {"key": "decision", "label": "Décision", "type": "choice", "options": opts(
                         ("performant", "Performant"), ("moyen", "Moyennement performant"), ("non_performant", "Non performant"))},
                 ]},
            ]}],
        },
    }


def main():
    eba_root = sys.argv[1] if len(sys.argv) > 1 else "/mnt/project-files/EBA/EBA"

    # EBA
    write("eba", "client.json", {"slug": "eba", "name": "EBA", "folders": [
        "Application 2025/2-Analyse des risques-dangers-aspects-opportunités",
        "Application 2025/10-Traitement des NC",
        "Application 2025/9-Inspection (Administration et Parc)",
        "Processus QSE",
        "Processus gestion des ressources matérielles",
    ]})
    write("eba", "templates/ID-QSE-008.json", {
        "code": "ID-QSE-008", "title": "Fiche de traitement de non-conformité", "version": "00", "documentDate": "21/05/25",
        "folder": "Processus QSE",
        "definition": nc_form_definition([
            "Pas de modèle vierge lisible chez EBA (EBA-303 illisible) : reconstruit à partir des 16 fiches remplies.",
            "Question ouverte : une ou plusieurs sources ? Par défaut : plusieurs autorisées.",
        ]),
    })
    write("eba", "templates/ID-GSM-002.json", eba_demande_intervention())
    write("eba", "templates/ID-QSE-007.json", eba_inspection(eba_root))
    write("eba", "templates/ID-QSE-012.json", eba_registre_nc())
    mmq_t, mmq_i, mmq_cached = eba_mmq(eba_root)
    write("eba", "templates/MMQ-QSE-002.json", mmq_t)
    write("eba", "documents/MMQ-QSE-002-2025.json", mmq_i)
    pcs_t, pcs_i = eba_pcs_gsm(eba_root)
    write("eba", "templates/PCS-GSM.json", pcs_t)
    write("eba", "documents/PCS-GSM-v01.json", pcs_i)
    (ROOT / "tests" / "fixtures").mkdir(parents=True, exist_ok=True)
    (ROOT / "tests" / "fixtures" / "mmq-qse-002-excel-cached.json").write_text(
        json.dumps(mmq_cached, ensure_ascii=False, indent=1), encoding="utf-8")

    # MTS
    write("mts", "client.json", {"slug": "mts", "name": "MTS", "folders": ["Processus Achat", "Processus QSE"]})
    write("mts", "templates/ID-QSE-008.json", {
        "code": "ID-QSE-008", "title": "Fiche de traitement de non-conformité", "version": "00", "documentDate": "24/04/25",
        "folder": "Processus QSE",
        "definition": nc_form_definition(["Source MTS-159 (modèle vierge). Copie propre à MTS, modifiable indépendamment d'EBA."]),
    })
    write("mts", "templates/ID-ACH-007.json", mts_ach007())
    print("seed written to", OUT)


if __name__ == "__main__":
    main()
