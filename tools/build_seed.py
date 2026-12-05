"""
Builds prototype/js/data.js from the client's real Kristurajapuram.xlsx.

    python prototype/tools/build_seed.py docs/Kristurajapuram.xlsx prototype/js/data.js

Every row of the EXP sheet becomes a structured record (material receipt,
labour entry, site expense or contractor bill) with a matching payment, so the
prototype shows MG Planners their own site history inside the ERP.
Funds-in come from the 'sft' sheet; the electrician (Sheet2) and painter
(Sheet3) balances come from their side calculations.
"""
import datetime as dt
import json
import math
import re
import sys

import openpyxl

SRC, OUT = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(SRC, data_only=True)

TODAY = "2026-12-02"

# ---------------------------------------------------------------- masters
COST_HEADS = [
    {"id": "MAT", "name": "Material", "subs": [
        ["CEM", "Cement"], ["STL", "Steel"], ["SND", "Sand"], ["AGG", "Aggregate (metal)"],
        ["BRK", "Bricks"], ["ELM", "Electrical material"], ["PLM", "Plumbing & sanitary material"],
        ["TIL", "Tiles"], ["GRN", "Granite & marble"], ["WOD", "Wood & doors"],
        ["HDW", "Hardware & consumables"], ["WPF", "Waterproofing"]]},
    {"id": "LAB", "name": "Labour", "subs": [
        ["MAS", "Masonry (mestri)"], ["BAR", "Bar bending"], ["CON", "Concrete gang"],
        ["LFT", "Loading & lifting"], ["ELL", "Electrical labour"], ["PLL", "Plumbing labour"],
        ["TLL", "Tiling labour"], ["MBL", "Granite & marble labour"]]},
    {"id": "SUB", "name": "Subcontract", "subs": [
        ["PNT", "Painting"], ["POP", "POP / gypsum ceiling"], ["FAB", "Fabrication & grills"],
        ["UPV", "UPVC windows"], ["SHT", "Rolling shutters"], ["CCB", "Cement cupboards"],
        ["WTK", "Water tank"]]},
    {"id": "EQP", "name": "Equipment & centring", "subs": [
        ["CEN", "Centring / shuttering"], ["BOX", "Box & pole rent"], ["HIR", "Machinery hire"]]},
    {"id": "OVH", "name": "Overheads & site", "subs": [
        ["PUJ", "Pooja & ceremonies"], ["CNS", "Site consumables"], ["TRN", "Transport"],
        ["MSC", "Miscellaneous"]]},
]
COST_HEADS = [{"id": h["id"], "name": h["name"],
               "subs": [{"id": f"{h['id']}-{s[0]}", "name": s[1]} for s in h["subs"]]}
              for h in COST_HEADS]

MATERIALS = [
    # id, category, name, unit, sub-head
    ("M-CEM-KCP", "Cement", "KCP OPC 53 cement", "bag", "MAT-CEM"),
    ("M-CEM-MAHA", "Cement", "Maha OPC cement", "bag", "MAT-CEM"),
    ("M-CEM-OTH", "Cement", "Cement (other brand)", "bag", "MAT-CEM"),
    ("M-STL", "Steel", "TMT steel bars", "ton", "MAT-STL"),
    ("M-STL-MSC", "Steel", "Binding wire, mesh & 4 mm rods", "lot", "MAT-STL"),
    ("M-SND", "Sand", "River sand", "load", "MAT-SND"),
    ("M-SND-BAG", "Sand", "Sand (bags)", "bag", "MAT-SND"),
    ("M-AGG", "Aggregate", "20 mm metal", "load", "MAT-AGG"),
    ("M-AGG40", "Aggregate", "40 mm metal", "load", "MAT-AGG"),
    ("M-AGG-BAG", "Aggregate", "Metal / baby chips (bags)", "bag", "MAT-AGG"),
    ("M-BRK", "Bricks/Blocks", "Red bricks", "nos", "MAT-BRK"),
    ("M-ELE", "Electrical", "Electrical material (wires, pipes, switches)", "lot", "MAT-ELM"),
    ("M-PLB", "Plumbing", "PVC / CPVC pipes & fittings", "lot", "MAT-PLM"),
    ("M-TIL", "Tiles", "Floor & wall tiles", "lot", "MAT-TIL"),
    ("M-GRN", "Granite & Marble", "Granite & marble", "lot", "MAT-GRN"),
    ("M-WOD", "Wood", "Doors, frames & wood material", "lot", "MAT-WOD"),
    ("M-HDW", "Hardware", "Hardware & consumables", "lot", "MAT-HDW"),
    ("M-WPF", "Waterproofing", "Waterproofing chemicals", "lot", "MAT-WPF"),
]
MAT_SUB = {m[0]: m[4] for m in MATERIALS}
MATERIALS = [{"id": m[0], "cat": m[1], "name": m[2], "unit": m[3], "sub": m[4]} for m in MATERIALS]

LABOUR_CATS = [
    {"id": "LC-MAS", "name": "Mason", "rateM": 1000, "rateF": 1000},
    {"id": "LC-HLP", "name": "Helper", "rateM": 800, "rateF": 800},
    {"id": "LC-CAR", "name": "Carpenter", "rateM": 1100, "rateF": 1100},
    {"id": "LC-BAR", "name": "Bar bender", "rateM": 1000, "rateF": 900},
    {"id": "LC-ELE", "name": "Electrician", "rateM": 1000, "rateF": 1000},
    {"id": "LC-PLB", "name": "Plumber", "rateM": 1000, "rateF": 1000},
    {"id": "LC-PNT", "name": "Painter", "rateM": 900, "rateF": 900},
    {"id": "LC-TIL", "name": "Tile mason", "rateM": 1100, "rateF": 1100},
]

EXPENSE_CATS = ["Transport", "Equipment rent", "Fuel", "Food / tea", "Site office",
                "Repairs", "Pooja & ceremonies", "Site consumables", "Miscellaneous"]

V = {}  # name -> vendor dict


def vendor(name, vtype, cats="", phone=""):
    if name not in V:
        V[name] = {"id": f"V{len(V) + 1:02d}", "name": name, "type": vtype, "contact": "",
                   "phone": phone, "email": "", "address": "", "gstin": "", "pan": "",
                   "bank": "", "cats": cats}
    return V[name]["id"]


# Real names from the client's sheet
VN = {
    "nagaraju": vendor("Nagaraju Mastry", "Labour Contractor", "Masonry, lifting"),
    "bheem": vendor("Bheem (Rod Bender)", "Labour Contractor", "Bar bending"),
    "guravayya": vendor("Guravayya (Concrete)", "Labour Contractor", "Concrete gang"),
    "muta": vendor("Slab Concrete Gang (Muta)", "Labour Contractor", "Concrete gang"),
    "centring": vendor("Centring Contractor", "Equipment Rental", "Centring, boxes"),
    "anji": vendor("Anji Electricals (Anjaneyulu)", "Labour Contractor", "Electrical work"),
    "munna": vendor("Munna (Plumbing & Sanitary)", "Labour Contractor", "Plumbing"),
    "sreenu": vendor("Sreenu (Tiles Mason)", "Labour Contractor", "Tiling"),
    "ravi": vendor("Ravi (Marble & Granite)", "Labour Contractor", "Granite & marble"),
    "painter": vendor("Painter (Total Building)", "Service Provider", "Painting"),
    "pandu": vendor("Pandu Fabrication", "Service Provider", "Grills, gates"),
    "kcp": vendor("KCP Cement Dealer", "Material Supplier", "Cement"),
    "maha": vendor("Maha Cement Dealer", "Material Supplier", "Cement"),
    "arna": vendor("Arna Cement", "Material Supplier", "Cement"),
    "steel": vendor("Steel Supplier", "Material Supplier", "Steel"),
    "venkanna": vendor("Venkanna Sand Supply", "Material Supplier", "Sand"),
    "sand": vendor("Local Sand Supplier", "Material Supplier", "Sand"),
    "metal": vendor("Metal (Aggregate) Supplier", "Material Supplier", "Aggregate"),
    "rakesh": vendor("Rakesh Bricks", "Material Supplier", "Bricks"),
    "vihan": vendor("Vihan Electricals & Pipes", "Material Supplier", "Electrical, plumbing"),
    "mk": vendor("MK Hardware", "Material Supplier", "Hardware, consumables"),
    "tiles": vendor("Tiles Showroom", "Material Supplier", "Tiles"),
    "granite": vendor("Granite & Marble Store", "Material Supplier", "Granite, marble"),
    "navabharat": vendor("Navabharat Wood Works", "Material Supplier", "Doors, wood"),
    "wood": vendor("Wood & Frames Supplier", "Material Supplier", "Frames"),
    "pop": vendor("POP Ceiling Contractor", "Service Provider", "POP, gypsum"),
    "upvc": vendor("UPVC Windows Supplier", "Material Supplier", "UPVC windows"),
    "shutter": vendor("Shutter Works", "Service Provider", "Rolling shutters"),
    "cupboard": vendor("Cement Cupboard Works", "Service Provider", "Cement cupboards"),
    "tank": vendor("Water Tank Works", "Service Provider", "Water tank"),
    "elec_store": vendor("Local Electrical Store", "Material Supplier", "Electrical"),
}
VENDOR_DEFAULT_SUB = {
    VN["nagaraju"]: "LAB-MAS", VN["bheem"]: "LAB-BAR", VN["guravayya"]: "LAB-CON",
    VN["muta"]: "LAB-CON", VN["anji"]: "LAB-ELL", VN["munna"]: "LAB-PLL",
    VN["sreenu"]: "LAB-TLL", VN["ravi"]: "LAB-MBL",
}
VENDOR_LCAT = {
    VN["nagaraju"]: "LC-MAS", VN["bheem"]: "LC-BAR", VN["guravayya"]: "LC-HLP", VN["muta"]: "LC-HLP",
    VN["anji"]: "LC-ELE", VN["munna"]: "LC-PLB", VN["sreenu"]: "LC-TIL", VN["ravi"]: "LC-TIL",
}

ACCOUNTS = [
    {"id": "A1", "name": "SBI · MG Sir", "type": "bank", "bank": "State Bank of India",
     "holder": "MG Sir", "last4": "", "ifsc": ""},
    {"id": "A2", "name": "Axis · MG Madam", "type": "bank", "bank": "Axis Bank",
     "holder": "MG Madam", "last4": "", "ifsc": ""},
    {"id": "A3", "name": "Cash in hand", "type": "cash", "bank": "", "holder": "Office", "last4": "", "ifsc": ""},
    {"id": "A4", "name": "Petty cash · Kristurajapuram", "type": "petty", "bank": "",
     "holder": "Srinivas (Supervisor)", "last4": "", "ifsc": ""},
]

# ---------------------------------------------------------------- helpers


def as_date(v, fallback):
    if isinstance(v, (dt.datetime, dt.date)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, str):
        m = re.match(r"(\d{1,2})[-/]0*(\d{1,2})[-/](\d{4})", v.strip())
        if m:
            d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
            try:
                return dt.date(y, mo, d).strftime("%Y-%m-%d")
            except ValueError:  # e.g. 31/04/2026
                return dt.date(y, mo, 30 if mo in (4, 6, 9, 11) else 28).strftime("%Y-%m-%d")
    return fallback


def nums(s):
    return [float(x) for x in re.findall(r"\d+(?:\.\d+)?", s or "")]


def pick_qty(amount, cands, lo, hi):
    for n in cands:
        if n and lo <= amount / n <= hi:
            return n
    return None


def tidy(s):
    s = re.sub(r"\s+", " ", (s or "").strip())
    return s[:1].upper() + s[1:]


def account_for(amount, date, project):
    if amount <= 2000 and project == "P1":
        return "A4"
    if amount <= 10000:
        return "A3"
    return "A1" if date < "2026-05-01" else "A2"


def mode_for(acc):
    return "Cash" if acc in ("A3", "A4") else ("Bank Transfer")


# ---------------------------------------------------------------- read EXP sheet
ws = wb["EXP"]
raw = []
last_date = "2026-02-23"
for r in range(2, 241):
    c, d, e, f, g = (ws.cell(r, k).value for k in (3, 4, 5, 6, 7))
    if not isinstance(g, (int, float)) or g <= 0 or not d:
        continue
    date = as_date(c, last_date)
    last_date = date
    raw.append({"row": r, "date": date, "desc": tidy(str(d)), "e": e,
                "cat": str(f or "").strip().lower(), "amt": round(float(g))})

grns, labour, expenses, bills, payments = [], [], [], [], []
counters = {"GRN": 0, "LAB": 0, "EXP": 0, "BIL": 0, "PAY": 0}


def nid(prefix):
    counters[prefix] += 1
    return f"{prefix}-{counters[prefix]:04d}"


def pay(date, vendor_id, project, amount, note, acc=None):
    acc = acc or account_for(amount, date, project)
    payments.append({"id": nid("PAY"), "date": date, "vendorId": vendor_id, "projectId": project,
                     "amount": amount, "mode": mode_for(acc), "accountId": acc, "ref": "",
                     "note": note, "by": "u4", "hist": True})


def add_grn(row, project, vendor_id, mat, qty):
    amount = row["amt"]
    qty = qty or 1
    rate = round(amount / qty, 2)
    gid = nid("GRN")
    grns.append({"id": gid, "projectId": project, "vendorId": vendor_id, "billNo": "",
                 "billDate": row["date"], "date": row["date"],
                 "lines": [{"materialId": mat, "qty": qty, "rate": rate}],
                 "tax": 0, "transport": 0, "status": "confirmed", "by": "u3", "costedBy": "u2",
                 "note": row["desc"], "photos": [], "hist": True, "src": f"EXP!D{row['row']}"})
    pay(row["date"], vendor_id, project, amount, row["desc"])


def add_labour(row, project, vendor_id, sub):
    amount = row["amt"]
    lines, extra, note = [], 0, row["desc"]
    m = re.search(r"(\d+)\s*(?:and|&)\s*(\d+)", row["desc"].lower())
    if m and vendor_id == VN["nagaraju"]:
        mas, hlp = int(m.group(1)), int(m.group(2))
        base = mas * 1000 + hlp * 800
        if base <= amount:
            lines = [{"catId": "LC-MAS", "male": mas, "female": 0, "shift": "Full day", "rate": 1000},
                     {"catId": "LC-HLP", "male": hlp, "female": 0, "shift": "Full day", "rate": 800}]
            extra = amount - base
    lid = nid("LAB")
    labour.append({"id": lid, "projectId": project, "date": row["date"], "period": "week",
                   "contractorId": vendor_id, "sub": sub, "lines": lines,
                   "extra": extra if lines else 0, "extraNote": "Lifting / extra work" if extra else "",
                   "lumpsum": 0 if lines else amount, "amount": amount, "status": "approved",
                   "by": "u3", "approvedBy": "u2", "note": note, "hist": True,
                   "src": f"EXP!D{row['row']}"})
    pay(row["date"], vendor_id, project, amount, row["desc"])


def add_bill(row, project, vendor_id, sub, amount=None, desc=None, with_payment=True):
    amount = amount if amount is not None else row["amt"]
    bills.append({"id": nid("BIL"), "projectId": project, "vendorId": vendor_id,
                  "date": row["date"], "amount": amount, "desc": desc or row["desc"],
                  "sub": sub, "hist": True, "src": f"EXP!D{row['row']}" if row.get("row") else ""})
    if with_payment:
        pay(row["date"], vendor_id, project, amount, desc or row["desc"])


def add_expense(row, project, sub, cat, vendor_id=None):
    acc = account_for(row["amt"], row["date"], project)
    expenses.append({"id": nid("EXP"), "projectId": project, "date": row["date"], "cat": cat,
                     "amount": row["amt"], "desc": row["desc"], "vendorId": vendor_id, "sub": sub,
                     "status": "paid", "by": "u3", "approvals": [{"by": "u2", "date": row["date"]}],
                     "payment": {"date": row["date"], "mode": mode_for(acc), "accountId": acc, "ref": ""},
                     "photos": [], "hist": True, "src": f"EXP!D{row['row']}"})


anji_paid = []

for row in raw:
    d, cat, amt = row["desc"].lower(), row["cat"], row["amt"]
    p = "P2" if "sir house" in d else "P1"
    e = row["e"] if isinstance(row["e"], (int, float)) else None
    cands = ([e] if e else []) + nums(d)

    if cat.startswith("cement") and "cupb" not in cat:
        if "lifting" in d:
            add_labour(row, p, VN["nagaraju"], "LAB-LFT")
        elif "water proof" in d or "redoxide" in d:
            add_grn(row, p, VN["mk"], "M-WPF", 1)
        else:
            mat, ven = ("M-CEM-MAHA", VN["maha"]) if "maha" in d else \
                       ("M-CEM-OTH", VN["arna"]) if "arna" in d else ("M-CEM-KCP", VN["kcp"])
            add_grn(row, p, ven, mat, pick_qty(amt, cands, 200, 400))
    elif cat == "steel":
        if any(k in d for k in ("mesh", "binding", "4 mm", "4mm")):
            add_grn(row, p, VN["mk"] if "mk" in d else VN["steel"], "M-STL-MSC", 1)
        else:
            t = pick_qty(amt, [x for x in cands if x and x < 5], 55000, 90000) or round(amt / 72000, 3)
            add_grn(row, p, VN["steel"], "M-STL", t)
    elif cat.startswith("sand"):
        if "bag" in d:
            add_grn(row, p, VN["sand"], "M-SND-BAG", pick_qty(amt, nums(d), 50, 200))
        else:
            q = re.search(r"(\d+)\s*(lorry|load|tractor)", d)
            add_grn(row, p, VN["venkanna"] if "venkann" in d else VN["sand"], "M-SND",
                    float(q.group(1)) if q else 1)
    elif cat.startswith("metal"):
        if "bag" in d or "chips" in d:
            add_grn(row, p, VN["metal"], "M-AGG-BAG", pick_qty(amt, nums(d), 50, 200))
        else:
            q = re.search(r"(\d+)\s*(units?|loads?|tractor)", d)
            add_grn(row, p, VN["metal"], "M-AGG40" if "40" in d else "M-AGG",
                    float(q.group(1)) if q else 1)
    elif cat.startswith("bricks"):
        add_grn(row, p, VN["rakesh"], "M-BRK", pick_qty(amt, cands, 6, 10))
    elif cat == "ele material":
        ven = VN["vihan"] if "vihan" in d or "viha" in d else VN["mk"] if " mk" in f" {d}" else VN["elec_store"]
        add_grn(row, p, ven, "M-ELE", 1)
    elif cat.startswith("water and sanitory"):
        add_grn(row, p, VN["mk"] if "mk" in d else VN["vihan"], "M-PLB", 1)
    elif cat.startswith("tile") and "sreenu" not in cat:
        if "lifting" in d:
            add_labour(row, p, VN["nagaraju"], "LAB-LFT")
        elif "mk" in d or "sponz" in d:
            add_grn(row, p, VN["mk"], "M-HDW", 1)
        else:
            add_grn(row, p, VN["tiles"], "M-TIL", 1)
    elif cat.startswith("granite"):
        if "mk" in d or "eralred" in d:
            add_grn(row, p, VN["mk"], "M-HDW", 1)
        else:
            add_grn(row, p, VN["granite"], "M-GRN", 1)
    elif cat.startswith("wood"):
        if "mk" in d:
            add_grn(row, p, VN["mk"], "M-HDW", 1)
        elif "navabharat" in d:
            add_grn(row, p, VN["navabharat"], "M-WOD", 1)
        else:
            add_grn(row, p, VN["wood"], "M-WOD", 1)
    elif cat.startswith("cement cupb"):
        add_bill(row, p, VN["cupboard"], "SUB-CCB")
    elif cat == "pop":
        add_bill(row, p, VN["pop"], "SUB-POP")
    elif cat.startswith("painting"):
        # Bill only - payments come from the painter sheet (Sheet3)
        add_bill(row, p, VN["painter"], "SUB-PNT", with_payment=False)
    elif cat == "fab":
        add_bill(row, p, VN["pandu"], "SUB-FAB")
    elif cat == "upvc":
        add_bill(row, p, VN["upvc"], "SUB-UPV")
    elif cat == "shutter":
        add_bill(row, p, VN["shutter"], "SUB-SHT")
    elif cat == "munna":
        add_labour(row, p, VN["munna"], "LAB-PLL")
    elif cat.startswith("tiles sreenu"):
        add_labour(row, p, VN["sreenu"], "LAB-TLL")
    elif cat.startswith("marble ravi"):
        add_labour(row, p, VN["ravi"], "LAB-MBL")
    elif cat == "ele anji":
        anji_paid.append(row)
    elif cat in ("mastry", "ma"):
        if "rod" in d and ("bend" in d or "bedn" in d):
            add_labour(row, p, VN["bheem"], "LAB-BAR")
        elif "sentring" in d or "centring" in d:
            add_bill(row, p, VN["centring"], "EQP-CEN")
        elif "box" in d:
            add_bill(row, p, VN["centring"], "EQP-BOX")
        elif "miller" in d or "vibrator" in d:
            add_expense(row, p, "EQP-HIR", "Equipment rent")
        elif "guravayya" in d:
            add_labour(row, p, VN["guravayya"], "LAB-CON")
        elif "muta" in d:
            add_labour(row, p, VN["muta"], "LAB-CON")
        elif "water tank" in d:
            add_bill(row, p, VN["tank"], "SUB-WTK")
        elif "cupb" in d or "cubb" in d:
            add_bill(row, p, VN["cupboard"], "SUB-CCB")
        elif "lifting" in d and "nagar" not in d and "weekly" not in d:
            add_labour(row, p, VN["nagaraju"], "LAB-LFT")
        elif any(k in d for k in ("pegs", "taps", "gamel", "karralu", "brickets")):
            add_expense(row, p, "OVH-CNS", "Site consumables", VN["mk"] if "mk" in d else None)
        else:
            add_labour(row, p, VN["nagaraju"], "LAB-MAS")
    else:  # 'other'
        if "puja" in d or "pooja" in d:
            add_expense(row, p, "OVH-PUJ", "Pooja & ceremonies")
        elif "balla" in d or "badulu" in d:
            add_expense(row, p, "EQP-BOX", "Equipment rent")
        elif "trasport" in d or "transport" in d:
            add_expense(row, p, "OVH-TRN", "Transport")
        elif "pest" in d or "raddu" in d:
            add_expense(row, p, "OVH-MSC", "Miscellaneous")
        else:
            add_expense(row, p, "OVH-CNS", "Site consumables", VN["mk"] if "mk" in d else None)

# ---- Electrician Anji (Sheet2): contract 73,500 + extras 22,000; paid 60,000 + 10,000 on 5 Oct
bills.append({"id": nid("BIL"), "projectId": "P1", "vendorId": VN["anji"], "date": "2026-04-16",
              "amount": 73500, "desc": "Electrical work – full building (contract)", "sub": "LAB-ELL",
              "hist": True, "src": "Sheet2!E8"})
bills.append({"id": nid("BIL"), "projectId": "P1", "vendorId": VN["anji"], "date": "2026-10-05",
              "amount": 22000,
              "desc": "Extras – pent house 8,000; ceiling light wiring 9,600; tube lights 30×100; fans 14×150",
              "sub": "LAB-ELL", "hist": True, "src": "Sheet2!E11"})
for row in anji_paid:
    pay(row["date"], VN["anji"], "P1", row["amt"], row["desc"])
pay("2026-10-05", VN["anji"], "P1", 10000, "Payment (Sheet2)")

# ---- Painter (Sheet3): bill 2,80,000 already added; payments
for date, amt in [("2026-08-04", 100000), ("2026-08-22", 50000), ("2026-09-12", 30000),
                  ("2026-09-19", 20000), ("2026-10-10", 20000), ("2026-10-24", 10000)]:
    pay(date, VN["painter"], "P1", amt, "Painting payment (Sheet3)")

# ---------------------------------------------------------------- funds in (sft sheet)
funds = [("2026-02-20", "A3", 200000, "Capital – cash"),
         ("2026-02-20", "A1", 500000, "Capital – MG Sir (SBI)"),
         ("2026-02-23", "A1", 500000, "Capital – MG Sir (SBI)"),
         ("2026-03-09", "A1", 500000, "Capital – MG Sir (SBI)"),
         ("2026-05-09", "A2", 350000, "Capital – MG Madam (Axis)"),
         ("2026-05-11", "A2", 320000, "Capital – MG Madam (Axis)"),
         ("2026-06-17", "A2", 100000, "Capital – MG Madam (Axis)"),
         ("2026-07-12", "A3", 250000, "Capital – cash"),
         ("2026-08-10", "A2", 300000, "Capital – MG Madam (Axis)")]
funds_in = [{"id": f"FIN-{i + 1:03d}", "date": d, "accountId": a, "amount": amt, "source": s,
             "ref": "", "projectId": "P1", "src": "sft!E14:G22", "hist": True}
            for i, (d, a, amt, s) in enumerate(funds)]

# ---------------------------------------------------------------- sample projects (clearly marked)
SAMPLE = [("P3", "M-CEM-KCP", VN["kcp"], 60, 290), ("P4", "M-CEM-MAHA", VN["maha"], 80, 300),
          ("P5", "M-CEM-KCP", VN["kcp"], 40, 295)]
for pid, mat, ven, bags, rate in SAMPLE:
    for i, month in enumerate(["2026-09", "2026-10", "2026-11"]):
        base = {"P3": 1.0, "P4": 1.6, "P5": 0.7}[pid] * (1 + i * 0.25)
        rows = [
            ({"row": 0, "date": f"{month}-05", "desc": f"Cement {bags} bags", "amt": round(bags * rate)}, "grn", (ven, mat, bags)),
            ({"row": 0, "date": f"{month}-08", "desc": "TMT steel", "amt": round(72000 * 0.8 * base)}, "grn", (VN["steel"], "M-STL", round(0.8 * base, 3))),
            ({"row": 0, "date": f"{month}-10", "desc": "Sand 1 lorry", "amt": 6000}, "grn", (VN["venkanna"], "M-SND", 1)),
            ({"row": 0, "date": f"{month}-12", "desc": "Bricks", "amt": round(3000 * 8.2)}, "grn", (VN["rakesh"], "M-BRK", 3000)),
            ({"row": 0, "date": f"{month}-14", "desc": "Weekly masonry", "amt": round(26000 * base / 100) * 100}, "lab", None),
            ({"row": 0, "date": f"{month}-21", "desc": "Weekly masonry", "amt": round(24000 * base / 100) * 100}, "lab", None),
            ({"row": 0, "date": f"{month}-18", "desc": "Tea & snacks", "amt": 650}, "exp", None),
        ]
        for row, kind, x in rows:
            if kind == "grn":
                add_grn(row, pid, x[0], x[1], x[2])
            elif kind == "lab":
                add_labour(row, pid, VN["nagaraju"], "LAB-MAS")
            else:
                add_expense(row, pid, "OVH-CNS", "Food / tea")
for g in grns + labour + expenses + payments:
    if g.get("projectId") in ("P3", "P4", "P5"):
        g["sample"] = True
        g.pop("src", None)
for g in grns + labour + expenses:
    if g.get("projectId") in ("P3", "P4", "P5"):
        g["note"] = g.get("note", g.get("desc", "")) + " (sample)"

# ---------------------------------------------------------------- petty cash top-ups + opening balances
acc_transfers = []
petty_by_month = {}
for p_ in payments:
    if p_["accountId"] == "A4":
        petty_by_month[p_["date"][:7]] = petty_by_month.get(p_["date"][:7], 0) + p_["amount"]
for e in expenses:
    if e["payment"] and e["payment"]["accountId"] == "A4":
        petty_by_month[e["date"][:7]] = petty_by_month.get(e["date"][:7], 0) + e["amount"]
for i, (m, s) in enumerate(sorted(petty_by_month.items())):
    acc_transfers.append({"id": f"TRF-{i + 1:03d}", "date": f"{m}-01", "from": "A3", "to": "A4",
                          "amount": int(math.ceil(s / 1000.0) * 1000), "ref": "",
                          "note": "Petty cash top-up", "by": "u4", "hist": True})
# bank → cash withdrawals so cash never runs dry
cash_need = {}
for p_ in payments:
    if p_["accountId"] == "A3":
        cash_need[p_["date"][:7]] = cash_need.get(p_["date"][:7], 0) + p_["amount"]
for e in expenses:
    if e["payment"] and e["payment"]["accountId"] == "A3":
        cash_need[e["date"][:7]] = cash_need.get(e["date"][:7], 0) + e["amount"]
for m, s in sorted(cash_need.items()):
    acc_transfers.append({"id": f"TRF-{len(acc_transfers) + 1:03d}", "date": f"{m}-01",
                          "from": "A1" if m < "2026-05" else "A2", "to": "A3",
                          "amount": int(math.ceil(s / 10000.0) * 10000), "ref": "",
                          "note": "Cash withdrawal for site payments", "by": "u4", "hist": True})


def flows(acc):
    ev = []
    for f in funds_in:
        if f["accountId"] == acc:
            ev.append((f["date"], f["amount"]))
    for t in acc_transfers:
        if t["to"] == acc:
            ev.append((t["date"], t["amount"]))
        if t["from"] == acc:
            ev.append((t["date"], -t["amount"]))
    for p_ in payments:
        if p_["accountId"] == acc:
            ev.append((p_["date"], -p_["amount"]))
    for e in expenses:
        if e["payment"] and e["payment"]["accountId"] == acc:
            ev.append((e["date"], -e["amount"]))
    ev.sort(key=lambda x: (x[0], -x[1]))
    bal, low = 0, 0
    for _, a in ev:
        bal += a
        low = min(low, bal)
    return low


for a in ACCOUNTS:
    low = flows(a["id"])
    buffer = {"A1": 150000, "A2": 250000, "A3": 20000, "A4": 2000}[a["id"]]
    a["opening"] = int(math.ceil((-low + buffer) / 10000.0) * 10000) if a["id"] != "A4" else 2000
    a["openingDate"] = "2026-02-01"

# ---------------------------------------------------------------- budgets (Kristurajapuram: 3,500 sft × ₹1,457 ≈ ₹51 lakh, from EXP!F244:F246)
sub_head = {s["id"]: h["id"] for h in COST_HEADS for s in h["subs"]}


def actual_by_head(pid):
    out = {h["id"]: 0 for h in COST_HEADS}
    for g in grns:
        if g["projectId"] == pid:
            for ln in g["lines"]:
                out[sub_head[MAT_SUB[ln["materialId"]]]] += ln["qty"] * (ln["rate"] or 0)
    for l_ in labour:
        if l_["projectId"] == pid:
            out[sub_head[l_["sub"]]] += l_["amount"]
    for e in expenses:
        if e["projectId"] == pid:
            out[sub_head[e["sub"]]] += e["amount"]
    for b in bills:
        if b["projectId"] == pid:
            out[sub_head[b["sub"]]] += b["amount"]
    return out


def allocate(pid, budget, targets):
    act = actual_by_head(pid)
    alloc = {}
    for h, t in targets.items():
        if h != "MAT":
            alloc[h] = int(round(max(act[h] / t, 50000) / 10000.0) * 10000)
    alloc["MAT"] = budget - sum(alloc.values())
    return alloc


P1_BUDGET = 3500 * 1457
PROJECTS = [
    {"id": "P1", "code": "MGP-KRP-01", "name": "Kristurajapuram – G+2 Shops & Residence",
     "short": "Kristurajapuram", "type": "Commercial + Residential", "client": "MG Planners (own build)",
     "clientPhone": "", "address": "Kristurajapuram", "map": "https://maps.google.com/?q=Kristurajapuram",
     "status": "Active", "siteArea": 0, "builtUp": 3500, "floors": 3, "contractValue": 0,
     "start": "2026-02-23", "plannedEnd": "2026-12-20", "actualEnd": "", "rate": 1457,
     "budget": P1_BUDGET, "pm": "u2", "supervisors": ["u3"], "accountsUser": "u4", "sample": False,
     "pendingWorks": ["FAB windows and gate", "UPVC windows", "Wood works – doors and toilet doors", "Polishing"],
     "stages": [
         {"name": "Foundation & basement", "ps": "2026-02-23", "pe": "2026-03-10", "as": "2026-02-23", "ae": "2026-03-07", "pct": 100},
         {"name": "Structure – slabs (shops + 2)", "ps": "2026-03-10", "pe": "2026-07-10", "as": "2026-03-10", "ae": "2026-07-18", "pct": 100},
         {"name": "Brickwork", "ps": "2026-04-15", "pe": "2026-07-31", "as": "2026-04-20", "ae": "2026-08-29", "pct": 100},
         {"name": "Electrical & plumbing", "ps": "2026-06-01", "pe": "2026-10-15", "as": "2026-06-13", "ae": "", "pct": 90},
         {"name": "Plastering & POP", "ps": "2026-07-01", "pe": "2026-09-15", "as": "2026-06-24", "ae": "2026-09-10", "pct": 100},
         {"name": "Flooring, tiles & granite", "ps": "2026-08-01", "pe": "2026-10-31", "as": "2026-08-04", "ae": "", "pct": 85},
         {"name": "Finishing – paint, windows, doors", "ps": "2026-07-25", "pe": "2026-12-10", "as": "2026-07-29", "ae": "", "pct": 60},
         {"name": "Handover", "ps": "2026-12-10", "pe": "2026-12-20", "as": "", "ae": "", "pct": 0}]},
    {"id": "P2", "code": "MGP-SH-02", "name": "Sir House – Individual Residence", "short": "Sir House",
     "type": "Residential", "client": "MG Sir", "clientPhone": "", "address": "Address to be confirmed",
     "map": "", "status": "Active", "siteArea": 2400, "builtUp": 1800, "floors": 2, "contractValue": 0,
     "start": "2026-06-16", "plannedEnd": "2027-03-31", "actualEnd": "", "rate": 1600,
     "budget": 1800 * 1600, "pm": "u2", "supervisors": ["u3"], "accountsUser": "u4", "sample": False,
     "pendingWorks": [],
     "stages": [
         {"name": "Foundation & basement", "ps": "2026-06-15", "pe": "2026-08-15", "as": "2026-06-16", "ae": "", "pct": 70},
         {"name": "Structure", "ps": "2026-08-15", "pe": "2026-11-30", "as": "", "ae": "", "pct": 0},
         {"name": "Brickwork", "ps": "2026-11-15", "pe": "2027-01-15", "as": "", "ae": "", "pct": 0},
         {"name": "Finishing", "ps": "2027-01-15", "pe": "2027-03-20", "as": "", "ae": "", "pct": 0},
         {"name": "Handover", "ps": "2027-03-20", "pe": "2027-03-31", "as": "", "ae": "", "pct": 0}]},
]
for pid, name, short, typ, bu, rate, start, end, pm, sup in [
        ("P3", "Sample – Villa, Plot 12", "Sample Villa", "Villa", 2600, 1750, "2026-09-01", "2027-05-31", "u2", "u7"),
        ("P4", "Sample – Apartment G+4", "Sample Apartment", "Apartment", 9000, 1550, "2026-08-20", "2027-12-31", "u5", "u6"),
        ("P5", "Sample – Commercial Shops", "Sample Shops", "Commercial", 2200, 1400, "2026-09-10", "2027-04-30", "u5", "u6")]:
    PROJECTS.append({"id": pid, "code": f"MGP-DEMO-{pid[1]}", "name": name, "short": short, "type": typ,
                     "client": "Sample client", "clientPhone": "", "address": "Sample data – for demo only",
                     "map": "", "status": "Active", "siteArea": 0, "builtUp": bu, "floors": 2,
                     "contractValue": 0, "start": start, "plannedEnd": end, "actualEnd": "", "rate": rate,
                     "budget": bu * rate, "pm": pm, "supervisors": [sup], "accountsUser": "u4", "sample": True,
                     "pendingWorks": [],
                     "stages": [{"name": "Foundation & basement", "ps": start, "pe": "2026-11-15", "as": start, "ae": "", "pct": 80},
                                {"name": "Structure", "ps": "2026-11-15", "pe": "2027-02-28", "as": "2026-11-20", "ae": "", "pct": 10},
                                {"name": "Brickwork", "ps": "2027-01-15", "pe": "2027-03-15", "as": "", "ae": "", "pct": 0},
                                {"name": "Finishing", "ps": "2027-03-01", "pe": end, "as": "", "ae": "", "pct": 0},
                                {"name": "Handover", "ps": end, "pe": end, "as": "", "ae": "", "pct": 0}]})

# Head allocations. The client's sheet gives only the total (3,500 sft × ₹1,457 ≈ ₹51 L), with no split.
# For the demo, Kristurajapuram's split is derived from actual spend so the budget screen shows
# on-track, above-80% and over-budget heads. It is flagged in the UI as illustrative (allocNote).
PROJECTS[0]["alloc"] = allocate("P1", P1_BUDGET, {"LAB": 0.86, "SUB": 1.04, "EQP": 0.70, "OVH": 0.55, "MAT": 0})
PROJECTS[0]["allocNote"] = ("Illustrative split. Your sheet gives only the ₹51 L total (3,500 sft × ₹1,457), so the head-wise "
                            "allocation was set from actual spend for this demo. Enter MG Planners' real split with Edit budget.")
for pr in PROJECTS[1:]:
    pr["allocNote"] = "Sample project – illustrative split."
    b = pr["budget"]
    pr["alloc"] = {"MAT": round(b * 0.55), "LAB": round(b * 0.25), "SUB": round(b * 0.12),
                   "EQP": round(b * 0.05), "OVH": b - round(b * 0.55) - round(b * 0.25) - round(b * 0.12) - round(b * 0.05)}

# ---------------------------------------------------------------- stock: consumption to date
CLOSING = {"P1": {"M-CEM-KCP": 12, "M-CEM-MAHA": 0, "M-BRK": 350, "M-SND": 0.5, "M-AGG": 0.25,
                  "M-STL": 0.1, "M-WPF": 0},
           "P2": {"M-CEM-MAHA": 84, "M-CEM-OTH": 0, "M-AGG-BAG": 2}}
consumptions = []
recv = {}
for g in grns:
    for ln in g["lines"]:
        k = (g["projectId"], ln["materialId"])
        recv[k] = recv.get(k, 0) + ln["qty"]
for (pid, mid), q in sorted(recv.items()):
    closing = CLOSING.get(pid, {}).get(mid)
    if closing is None:
        closing = round(q * 0.3, 2) if pid in ("P3", "P4", "P5") and mid not in ("M-ELE",) else 0
    used = round(q - closing, 3)
    if used > 0:
        consumptions.append({"id": f"CON-{len(consumptions) + 1:04d}", "projectId": pid,
                             "date": "2026-11-15" if pid != "P1" else "2026-10-31", "materialId": mid,
                             "qty": used, "stage": "", "by": "u3",
                             "note": "Consumed to date (opening figure from Excel)" if pid in ("P1", "P2") else "Consumed to date (sample)",
                             "hist": True})

# ---------------------------------------------------------------- live demo items (what the client clicks through)
grns += [
    {"id": "GRN-9001", "projectId": "P1", "vendorId": VN["kcp"], "billNo": "KCP/2311", "billDate": "2026-12-01",
     "date": "2026-12-01", "lines": [{"materialId": "M-CEM-KCP", "qty": 50, "rate": None}], "tax": 0, "transport": 0,
     "status": "cost_pending", "by": "u3", "note": "50 bags KCP for polishing bed & toilet sunken", "photos": ["bill", "material"]},
    {"id": "GRN-9002", "projectId": "P2", "vendorId": VN["venkanna"], "billNo": "", "billDate": "2026-11-30",
     "date": "2026-11-30", "lines": [{"materialId": "M-SND", "qty": 1, "rate": None}], "tax": 0, "transport": 0,
     "status": "cost_pending", "by": "u3", "note": "1 lorry sand – Venkanna", "photos": ["material"]},
    {"id": "GRN-9003", "projectId": "P1", "vendorId": VN["mk"], "billNo": "MK-884", "billDate": "2026-11-29",
     "date": "2026-11-29", "lines": [{"materialId": "M-HDW", "qty": 1, "rate": 1850}], "tax": 0, "transport": 0,
     "status": "submitted", "by": "u3", "note": "Sandpaper, polish pads, brooms", "photos": ["bill"]},
]
labour += [
    {"id": "LAB-9001", "projectId": "P1", "date": "2026-11-22", "period": "week", "contractorId": VN["nagaraju"],
     "sub": "LAB-MAS", "lines": [{"catId": "LC-MAS", "male": 14, "female": 0, "shift": "Full day", "rate": 1000},
                                 {"catId": "LC-HLP", "male": 9, "female": 6, "shift": "Full day", "rate": 800}],
     "extra": 2500, "extraNote": "Lifting granite to 2nd floor", "lumpsum": 0, "amount": 14000 + 12000 + 2500,
     "status": "approved", "by": "u3", "approvedBy": "u2", "note": "Weekly – Nagaraju 14 and 15"},
    {"id": "LAB-9002", "projectId": "P1", "date": "2026-11-29", "period": "week", "contractorId": VN["nagaraju"],
     "sub": "LAB-MAS", "lines": [{"catId": "LC-MAS", "male": 12, "female": 0, "shift": "Full day", "rate": 1000},
                                 {"catId": "LC-HLP", "male": 10, "female": 6, "shift": "Full day", "rate": 800}],
     "extra": 1500, "extraNote": "Lifting tiles", "lumpsum": 0, "amount": 12000 + 12800 + 1500,
     "status": "submitted", "by": "u3", "note": "Weekly – Nagaraju 12 and 16"},
]
expenses += [
    {"id": "EXP-9001", "projectId": "P1", "date": "2026-12-01", "cat": "Food / tea", "amount": 450,
     "desc": "Tea & snacks – polishing crew", "vendorId": None, "sub": "OVH-CNS", "status": "submitted",
     "by": "u3", "approvals": [], "payment": None, "photos": []},
    {"id": "EXP-9002", "projectId": "P1", "date": "2026-12-01", "cat": "Equipment rent", "amount": 3500,
     "desc": "Floor polishing machine – 5 days rent", "vendorId": None, "sub": "EQP-HIR", "status": "submitted",
     "by": "u3", "approvals": [], "payment": None, "photos": ["bill"]},
    {"id": "EXP-9003", "projectId": "P2", "date": "2026-11-30", "cat": "Equipment rent", "amount": 14000,
     "desc": "JCB – site levelling, 7 hours", "vendorId": None, "sub": "EQP-HIR", "status": "submitted",
     "by": "u3", "approvals": [], "payment": None, "photos": ["bill"]},
    {"id": "EXP-9004", "projectId": "P1", "date": "2026-11-27", "cat": "Equipment rent", "amount": 1600,
     "desc": "Sipayi balla rent", "vendorId": None, "sub": "EQP-BOX", "status": "approved",
     "by": "u3", "approvals": [{"by": "u2", "date": "2026-11-28"}], "payment": None, "photos": []},
]
transfers = [
    {"id": "TRN-9001", "date": "2026-12-01", "from": "P1", "to": "P2", "materialId": "M-CEM-KCP", "qty": 10,
     "status": "requested", "by": "u3", "note": "Sir House plinth beam – short by 10 bags"},
]
revisions = [
    {"id": "REV-9001", "projectId": "P1", "headId": "SUB", "from": PROJECTS[0]["alloc"]["SUB"],
     "to": PROJECTS[0]["alloc"]["SUB"] + 250000, "status": "pending", "by": "u2", "date": "2026-11-30",
     "reason": "Painting and gypsum ceiling over-ran; FAB windows & gate, wood doors and polishing still pending."},
]
reports = [
    {"id": "DSR-001", "projectId": "P1", "date": "2026-11-28", "stage": 5, "work": "Granite polishing – ground floor shops completed.",
     "labour": "Mason 2, Helper 3", "issues": "", "photos": ["site"], "by": "u3"},
    {"id": "DSR-002", "projectId": "P1", "date": "2026-11-29", "stage": 6, "work": "UPVC window fixing – 2nd floor, 6 of 9 done.",
     "labour": "Mason 2, Helper 4", "issues": "", "photos": ["site", "site"], "by": "u3"},
    {"id": "DSR-003", "projectId": "P1", "date": "2026-12-01", "stage": 6, "work": "Toilet sunken filling, door frame touch-up.",
     "labour": "Mason 3, Helper 4", "issues": "Navabharat wood doors delivery delayed to 6 Dec.", "photos": ["site"], "by": "u3"},
    {"id": "DSR-004", "projectId": "P2", "date": "2026-11-30", "stage": 0, "work": "Plinth beam shuttering; site levelling with JCB.",
     "labour": "Mason 2, Helper 5", "issues": "Short of cement – transfer requested from Kristurajapuram.", "photos": ["site"], "by": "u3"},
]
documents = [
    {"projectId": "P1", "name": "Approved building plan.pdf", "type": "Approval", "date": "2026-02-10", "size": "2.4 MB"},
    {"projectId": "P1", "name": "Structural drawings – slabs.pdf", "type": "Drawing", "date": "2026-02-18", "size": "5.1 MB"},
    {"projectId": "P1", "name": "Electrical layout – Anji.pdf", "type": "Drawing", "date": "2026-06-10", "size": "1.2 MB"},
    {"projectId": "P1", "name": "Painting work agreement.pdf", "type": "Agreement", "date": "2026-07-29", "size": "0.4 MB"},
    {"projectId": "P2", "name": "Sir House – floor plan.pdf", "type": "Drawing", "date": "2026-06-01", "size": "1.8 MB"},
]

USERS = [
    {"id": "u1", "name": "MG Sir", "role": "admin", "title": "Owner / Management", "login": "admin", "projects": []},
    {"id": "u2", "name": "Prakash", "role": "pm", "title": "Project Manager", "login": "pm", "projects": ["P1", "P2", "P3"]},
    {"id": "u3", "name": "Srinivas", "role": "supervisor", "title": "Site Supervisor", "login": "supervisor", "projects": ["P1", "P2"]},
    {"id": "u4", "name": "Lakshmi", "role": "accounts", "title": "Accounts", "login": "accounts", "projects": []},
    {"id": "u5", "name": "Kiran", "role": "pm", "title": "Project Manager", "login": "kiran", "projects": ["P4", "P5"]},
    {"id": "u6", "name": "Mahesh", "role": "supervisor", "title": "Site Supervisor", "login": "mahesh", "projects": ["P4", "P5"]},
    {"id": "u7", "name": "Ramesh", "role": "supervisor", "title": "Site Supervisor", "login": "ramesh", "projects": ["P3"]},
]

SEED = {
    "version": 2,
    "meta": {"company": "MG Planners", "today": TODAY, "approvalLimit": 10000, "budgetTemplate": {},
             "source": "docs/Kristurajapuram.xlsx (EXP, sft, Sheet2, Sheet3, MASTER, slab)",
             "notes": ["Kristurajapuram and Sir House transactions are the client's real entries, classified automatically.",
                       "Paid From accounts for past entries are inferred (small = cash/petty, large = SBI before May, Axis after).",
                       "Opening balances are set so account ledgers never go negative.",
                       "Projects named 'Sample' are illustrative only."]},
    "users": USERS, "projects": PROJECTS, "costHeads": COST_HEADS, "materials": MATERIALS,
    "labourCats": LABOUR_CATS, "expenseCats": EXPENSE_CATS, "vendors": list(V.values()),
    "accounts": ACCOUNTS, "grns": grns, "consumptions": consumptions, "transfers": transfers,
    "labour": labour, "expenses": expenses, "bills": bills, "payments": payments,
    "fundsIn": funds_in, "accTransfers": acc_transfers, "revisions": revisions,
    "reports": reports, "documents": documents, "audit": [], "notifications": [],
}

with open(OUT, "w", encoding="utf-8") as fh:
    fh.write("/* Generated by tools/build_seed.py from docs/Kristurajapuram.xlsx – do not edit by hand. */\n")
    fh.write("window.MGP_SEED = ")
    json.dump(SEED, fh, ensure_ascii=False, separators=(",", ":"))
    fh.write(";\n")

act = actual_by_head("P1")
print("rows", len(raw), "grns", len(grns), "labour", len(labour), "expenses", len(expenses),
      "bills", len(bills), "payments", len(payments), "vendors", len(V))
print("P1 actual by head", {k: round(v) for k, v in act.items()}, "total", round(sum(act.values())))
print("P1 alloc", PROJECTS[0]["alloc"], "budget", P1_BUDGET)
print("openings", {a["id"]: a["opening"] for a in ACCOUNTS})
