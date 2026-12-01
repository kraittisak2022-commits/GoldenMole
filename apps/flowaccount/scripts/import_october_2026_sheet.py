# -*- coding: utf-8 -*-
"""Idempotent importer for October 2569 (2026-10) Google Sheet into FlowAccount Supabase tables.

Zero-duplication architecture:
- Sheet 1 (สรุปภาพรวม): Derived live on DashboardPage (not stored separately)
- Sheet 2 (คนงาน): fa_employees (daily + daily_driver) + fa_work_logs + fa_work_period_summaries + fa_salary_advances
- Sheet 3 (ค่าเช่ารถบรรทุก): fa_fleet_assets (fleet-truck-*) + fa_fleet_logs (flog-td-* & flog-tt-*)
- Sheet 4 (ค่าเช่ารถแม็คโคร): fa_fleet_assets (fleet-exc-*) + fa_fleet_logs (flog-exc-*, total_cost = rental ONLY; driver wage stored as reference metadata so Payroll is never double-counted)
- Sheet 5/6/8 (สลิปรถบรรทุก / สลิปเงินเดือน): Derived live on FleetPage & PayrollPage
- Sheet 7 (พนักงานรายเดือน): fa_employees (monthly) + fa_work_period_summaries (2026-10:monthly) + fa_salary_advances
- Sheet 9 (รายรับรายจ่าย): fa_categories (7 categories) + fa_ledger_entries (123 rows cols B-H ONLY, NOT cols J-N FILTER mirror)
- Sheet 10 (รายการซื้อน้ำมัน): fa_ledger_entries (8 rows under existing cat-fuel with structured fuel metadata in source_id)
"""
from __future__ import annotations

import json
import re
import sys
import urllib.error
import urllib.request
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV_PATH = ROOT / ".env"
DEFAULT_SHEET_URL = (
    "https://docs.google.com/spreadsheets/d/1teZ3PFrtyAzqBgr3qSgzN8hu9u4lFLcrQueArBBP3_Y/export?format=xlsx"
)
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL_NS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PKG_REL_NS = "{http://schemas.openxmlformats.org/package/2006/relationships}"

MONTH_KEY = "2026-10"

OCT_CATEGORIES = [
    {"id": "cat-oct-general", "name": "ค่าอุปกรณ์อื่นๆ", "kind": "expense", "archived": False, "sort_order": 90},
    {"id": "cat-utilities", "name": "ค่าสาธารณูปโภค", "kind": "expense", "archived": False, "sort_order": 92},
    {"id": "cat-excavator-parts", "name": "อะไหล่รถแมคโค", "kind": "expense", "archived": False, "sort_order": 93},
    {"id": "cat-ban-pkang", "name": "บ้านพี่กั้ง", "kind": "expense", "archived": False, "sort_order": 94},
    {"id": "cat-food", "name": "ค่าอาหาร", "kind": "expense", "archived": False, "sort_order": 95},
    {"id": "cat-mae-suk", "name": "แม่สุข", "kind": "expense", "archived": False, "sort_order": 96},
]
CAT_NAME_TO_ID = {
    **{c["name"]: c["id"] for c in OCT_CATEGORIES},
    "ค่าใช้จ่ายรวม": "cat-oct-general",
    "ท่าทราย": "cat-oct-general",
}

EXCAVATOR_DRIVER_NAMES = {"โอเว่น", "นุ", "ลุงศักดิ์", "ลุงสมจิตร", "พี่นิก"}

TRUCK_NAME_TO_ID = {
    "รถลุงศักดิ์": ("fleet-truck-lungsak", "รถหกล้อ", 3000),
    "รถลุงศักดิ์1": ("fleet-truck-lungsak1", "รถหกล้อ", 3000),
    "รถโอเว่น": ("fleet-truck-owen", "รถหกล้อ", 3000),
    "รถพี่โก": ("fleet-truck-pgo", "รถหกล้อ", 3000),
    "รถโอ๊ต": ("fleet-truck-oat", "รถหกล้อ", 3000),
    "รถนายกพนม": ("fleet-truck-nayokphanom", "รถสิบล้อ", 6000),
}

TRIP_TRUCK_ALIAS = {
    "โอเว่น": "รถโอเว่น",
    "พี่โก": "รถพี่โก",
    "ลุงศักดิ์": "รถลุงศักดิ์",
    "ลุงศักดิ์1": "รถลุงศักดิ์1",
    "โอ๊ต": "รถโอ๊ต",
    "นายกพนม": "รถนายกพนม",
}

EXCAVATORS = [
    ("fleet-exc-golden", "SK200-8 (น้องโกลเด้น)", "ลุงสมจิตร", 3800, 700, "C", "D"),
    ("fleet-exc-yak", "SK200-10 (พี่ยักษ์ใหญ่)", "นุ", 3900, 600, "E", "F"),
    ("fleet-exc-hulk", "SK200-10 (พี่เดอะฮัก)", "ลุงศักดิ์", 3700, 800, "G", "H"),
    ("fleet-exc-titan", "SK200-10 (ไททัน)", "โอเว่น", 3700, 800, "I", "J"),
    ("fleet-exc-sdlg", "พ่อหลวงพูล SDLG (E6210H)", "พี่นิก", 4000, 700, "K", "L"),
]


def load_env(path: Path) -> dict[str, str]:
    env: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def col_row(ref: str) -> tuple[int, int]:
    m = re.match(r"([A-Z]+)(\d+)", ref)
    assert m is not None
    col = 0
    for ch in m.group(1):
        col = col * 26 + (ord(ch) - 64)
    return col - 1, int(m.group(2)) - 1


def col_letter(idx: int) -> str:
    s = ""
    idx += 1
    while idx > 0:
        idx, rem = divmod(idx - 1, 26)
        s = chr(65 + rem) + s
    return s


def excel_serial_to_date(val) -> str:
    n = float(val)
    dt = datetime(1899, 12, 30) + timedelta(days=int(n))
    if dt.year >= 2400:
        dt = dt.replace(year=dt.year - 543)
    return dt.strftime("%Y-%m-%d")


def normalize_name(name: str) -> str:
    return str(name or "").replace("พี่่นิก", "พี่นิก").strip()


def to_num(val) -> float:
    if val is None:
        return 0.0
    s = str(val).strip().replace(",", "")
    if not s or s in ("-", "ลา"):
        return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0


def parse_xlsx(path: Path) -> dict[str, dict[int, dict[str, object]]]:
    sheets: dict[str, dict[int, dict[str, object]]] = {}
    with zipfile.ZipFile(path) as z:
        ss: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall(f"{NS}si"):
                ss.append("".join(t.text or "" for t in si.iter(f"{NS}t")))

        wb_rels: dict[str, str] = {}
        rroot = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        for rel in rroot.findall(f"{PKG_REL_NS}Relationship"):
            wb_rels[rel.attrib["Id"]] = rel.attrib["Target"]

        wb = ET.fromstring(z.read("xl/workbook.xml"))
        for sh in wb.findall(f"{NS}sheets/{NS}sheet"):
            name = sh.attrib["name"]
            rid = sh.attrib[f"{REL_NS}id"]
            target = wb_rels[rid]
            if not target.startswith("xl/"):
                target = "xl/" + target.lstrip("/")
            sroot = ET.fromstring(z.read(target))
            rows: dict[int, dict[str, object]] = {}
            for c in sroot.findall(f".//{NS}c"):
                ref = c.attrib.get("r")
                if not ref:
                    continue
                ci, ri = col_row(ref)
                t = c.attrib.get("t")
                v = c.find(f"{NS}v")
                is_el = c.find(f"{NS}is")
                val: object = None
                if t == "s" and v is not None and v.text is not None:
                    val = ss[int(v.text)]
                elif t == "inlineStr" and is_el is not None:
                    val = "".join(x.text or "" for x in is_el.iter(f"{NS}t"))
                elif t == "b" and v is not None:
                    val = v.text == "1"
                elif v is not None:
                    val = v.text
                if val is not None and val != "":
                    rows.setdefault(ri + 1, {})[col_letter(ci)] = val
            sheets[name] = rows
    return sheets


def main() -> None:
    xlsx_path = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if xlsx_path is None:
        xlsx_path = ROOT / "tmp-october-2569.xlsx"
        print(f"Downloading Google Sheet to {xlsx_path}...")
        urllib.request.urlretrieve(DEFAULT_SHEET_URL, xlsx_path)

    sheets = parse_xlsx(xlsx_path)
    env = load_env(ENV_PATH)
    base_url = env["VITE_SUPABASE_URL"].rstrip("/")
    api_key = env["VITE_SUPABASE_ANON_KEY"]

    def req(method: str, path: str, body=None, prefer: str | None = None):
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers = {
            "apikey": api_key,
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        request = urllib.request.Request(base_url + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(request) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, raw, resp.headers
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", errors="replace")
            raise SystemExit(f"HTTP {e.code} {method} {path}: {detail}") from e

    # 1. Categories (upsert 7 October general categories; keep all existing categories)
    req("POST", "/rest/v1/fa_categories", OCT_CATEGORIES, "resolution=merge-duplicates,return=minimal")
    print(f"[1/7] Upserted {len(OCT_CATEGORIES)} October categories")

    # 2. Sheet 9 (รายรับรายจ่าย) -> 123 general ledger rows (cols B-H ONLY, no FILTER mirror)
    s9 = sheets["รายรับรายจ่าย"]
    ledger_rows = []
    idx = 0
    for rnum in range(9, 132):
        c = s9.get(rnum, {})
        desc = str(c.get("C", "")).strip()
        cat_name = str(c.get("D", "")).strip()
        amt = round(to_num(c.get("G")), 2)
        if not desc or not cat_name or amt <= 0:
            continue
        idx += 1
        dt = excel_serial_to_date(c["B"])
        qty = to_num(c.get("E"))
        if qty <= 0:
            qty = 1.0
        note = str(c.get("H", "")).strip()
        full_desc = f"{desc} ({note})" if note and note not in desc and note != cat_name else desc
        ledger_rows.append(
            {
                "id": f"led-oct26-{idx:04d}",
                "date": dt,
                "description": full_desc,
                "category_id": CAT_NAME_TO_ID[cat_name],
                "entry_type": "expense",
                "quantity": qty,
                "amount": amt,
                "paid_by": None,
                "source": "manual",
                "source_id": None,
                "created_by": "sheet-oct26",
            }
        )

    # 3. Sheet 10 (รายการซื้อน้ำมัน) -> 8 rows in fa_ledger_entries under cat-fuel (single source of truth!)
    s10 = sheets["รายการซื้อน้ำมัน"]
    fuel_rows = []
    fidx = 0
    for rnum in range(9, 17):
        c = s10.get(rnum, {})
        vendor = str(c.get("C", "")).strip()
        fuel_type = str(c.get("D", "")).strip()
        amt = round(to_num(c.get("G")), 2)
        if not vendor or amt <= 0:
            continue
        fidx += 1
        dt = excel_serial_to_date(c["B"])
        liters = to_num(c.get("E"))
        liters_val = liters if liters > 0 else None
        desc = vendor if fuel_type in vendor else f"{vendor} ({fuel_type})"
        source_id = "fuel:" + json.dumps(
            {"vendor": vendor, "fuelType": fuel_type, "liters": liters_val}, ensure_ascii=False
        )
        fuel_rows.append(
            {
                "id": f"led-oct26-fuel-{fidx:02d}",
                "date": dt,
                "description": desc,
                "category_id": "cat-fuel",
                "entry_type": "expense",
                "quantity": liters_val if liters_val is not None else 1,
                "amount": amt,
                "paid_by": None,
                "source": "manual",
                "source_id": source_id,
                "created_by": "sheet-oct26",
            }
        )

    req("DELETE", "/rest/v1/fa_ledger_entries?id=like.led-oct26-*", None, "return=minimal")
    all_ledger = ledger_rows + fuel_rows
    for i in range(0, len(all_ledger), 50):
        req("POST", "/rest/v1/fa_ledger_entries", all_ledger[i : i + 50], "return=minimal")
    print(
        f"[2/7] Imported ledger: {len(ledger_rows)} general ({sum(r['amount'] for r in ledger_rows):,.2f}) "
        f"+ {len(fuel_rows)} fuel ({sum(r['amount'] for r in fuel_rows):,.2f})"
    )

    # 4. Employees: Sheet 2 (20 daily workers/drivers) + Sheet 7 (6 monthly staff)
    s2 = sheets["คนงาน"]
    s7 = sheets["พนักงานรายเดือน"]
    employees = []
    name_to_emp_id: dict[str, str] = {}
    emp_base_pay: dict[str, float] = {}

    w_idx = 0
    d_idx = 0
    for rnum in range(8, 28):
        c = s2.get(rnum, {})
        name = normalize_name(c.get("C", ""))
        if not name:
            continue
        rate = to_num(c.get("D"))
        if name in EXCAVATOR_DRIVER_NAMES:
            d_idx += 1
            emp_id = f"emp-oct-d{d_idx:02d}"
            emp_type = "daily_driver"
        else:
            w_idx += 1
            emp_id = f"emp-oct-w{w_idx:02d}"
            emp_type = "daily"
        name_to_emp_id[name] = emp_id
        emp_base_pay[emp_id] = rate
        employees.append(
            {"id": emp_id, "name": name, "type": emp_type, "base_pay": rate, "inactive": False}
        )

    m_idx = 0
    monthly_meta_rows = []
    for rnum in range(8, 16):
        c = s7.get(rnum, {})
        name = normalize_name(c.get("B", ""))
        if not name:
            continue
        m_idx += 1
        emp_id = f"emp-oct-m{m_idx:02d}"
        base_pay = to_num(c.get("D"))
        pos_allowance = to_num(c.get("E"))
        ot_amt = to_num(c.get("F"))
        other_inc = to_num(c.get("G"))
        adv_amt = to_num(c.get("I"))
        position = str(c.get("C", "")).strip()
        note = str(c.get("K", "")).strip()
        if note == "-":
            note = ""
        name_to_emp_id[name] = emp_id
        emp_base_pay[emp_id] = base_pay
        employees.append(
            {"id": emp_id, "name": name, "type": "monthly", "base_pay": base_pay, "inactive": False}
        )
        monthly_meta_rows.append((emp_id, name, position, pos_allowance, ot_amt, other_inc, adv_amt, note))

    req("POST", "/rest/v1/fa_employees", employees, "resolution=merge-duplicates,return=minimal")
    # Deactivate initial mock seed employees so active headcount matches spreadsheet exactly (20 daily + 6 monthly)
    for mock_id in ("emp-monthly-1", "emp-daily-1", "emp-driver-1"):
        req("PATCH", f"/rest/v1/fa_employees?id=eq.{mock_id}", {"inactive": True}, "return=minimal")
    print(f"[3/7] Upserted {len(employees)} employees ({w_idx} daily, {d_idx} drivers, {m_idx} monthly)")

    # 5. Work logs + Period summaries + Salary advances (Sheet 2 P1/P2 + Sheet 7 Monthly)
    work_logs = []
    period_summaries = []
    advances = []
    adv_idx = 0

    for half_key, start_row, end_row, day_offset, day_count, adv_date in [
        ("1-15", 8, 27, 1, 15, f"{MONTH_KEY}-15"),
        ("16-end", 38, 57, 16, 16, f"{MONTH_KEY}-31"),
    ]:
        p_key = f"{MONTH_KEY}:{half_key}"
        for rnum in range(start_row, end_row + 1):
            c = s2.get(rnum, {})
            name = normalize_name(c.get("C", ""))
            if not name or name not in name_to_emp_id:
                continue
            emp_id = name_to_emp_id[name]
            rate = emp_base_pay[emp_id]

            for offset in range(day_count):
                col = col_letter(4 + offset)  # E..S (P1) or E..T (P2)
                raw_cell = c.get(col)
                day_num = day_offset + offset
                work_date = f"{MONTH_KEY}-{day_num:02d}"
                if raw_cell is None:
                    continue
                cell_str = str(raw_cell).strip()
                if cell_str == "ลา":
                    work_logs.append(
                        {
                            "id": f"wlog-oct26-{emp_id}-{day_num:02d}",
                            "work_date": work_date,
                            "employee_id": emp_id,
                            "work_days": 1,
                            "amount": 0,
                            "ot_amount": 0,
                            "notes": "ลา",
                        }
                    )
                    continue
                val = to_num(raw_cell)
                if val <= 0:
                    continue
                w_days = round(val / rate, 4) if rate > 0 else 1.0
                work_logs.append(
                    {
                        "id": f"wlog-oct26-{emp_id}-{day_num:02d}",
                        "work_date": work_date,
                        "employee_id": emp_id,
                        "work_days": w_days,
                        "amount": round(val, 2),
                        "ot_amount": 0,
                        "notes": "",
                    }
                )

            paid = bool(c.get("B"))
            ot_hours = to_num(c.get("W"))
            ot_amt = round(to_num(c.get("X")), 2)
            ot_rate = round(ot_amt / ot_hours, 2) if ot_hours > 0 else 100
            night_count = to_num(c.get("Y"))
            night_amt = round(to_num(c.get("Z")), 2)
            night_rate = round(night_amt / night_count, 2) if night_count > 0 else 200
            special_amt = round(to_num(c.get("AA")), 2)
            adv_amt = round(to_num(c.get("AB")), 2)
            note = str(c.get("AD", "")).strip()

            has_meta = ot_hours != 0 or ot_amt != 0 or night_count != 0 or night_amt != 0
            notes_col = (
                "__fa_meta__:"
                + json.dumps(
                    {
                        "otHours": ot_hours,
                        "otRate": ot_rate,
                        "otAmount": ot_amt,
                        "nightCount": night_count,
                        "nightRate": night_rate,
                        "nightAmount": night_amt,
                        "note": note,
                    },
                    ensure_ascii=False,
                )
                if has_meta
                else note
            )
            period_summaries.append(
                {
                    "id": f"wps-oct26-{half_key}-{emp_id}",
                    "period_key": p_key,
                    "employee_id": emp_id,
                    "paid": paid,
                    "special_amount": special_amt,
                    "advance_amount": 0,  # Live advances come from fa_salary_advances (zero duplication!)
                    "notes": notes_col,
                }
            )
            if adv_amt > 0:
                adv_idx += 1
                advances.append(
                    {
                        "id": f"adv-oct26-{adv_idx:02d}",
                        "advance_date": adv_date,
                        "employee_id": emp_id,
                        "employee_name": name,
                        "amount": adv_amt,
                        "notes": f"เบิกล่วงหน้า งวด {half_key}",
                    }
                )

    for emp_id, name, position, pos_allowance, ot_amt, other_inc, adv_amt, note in monthly_meta_rows:
        notes_col = "__fa_meta__:" + json.dumps(
            {
                "position": position,
                "positionAllowance": round(pos_allowance, 2),
                "otAmount": round(ot_amt, 2),
                "otherIncome": round(other_inc, 2),
                "note": note,
            },
            ensure_ascii=False,
        )
        period_summaries.append(
            {
                "id": f"wps-oct26-monthly-{emp_id}",
                "period_key": f"{MONTH_KEY}:monthly",
                "employee_id": emp_id,
                "paid": False,
                "special_amount": 0,
                "advance_amount": 0,
                "notes": notes_col,
            }
        )
        if adv_amt > 0:
            adv_idx += 1
            advances.append(
                {
                    "id": f"adv-oct26-{adv_idx:02d}",
                    "advance_date": f"{MONTH_KEY}-31",
                    "employee_id": emp_id,
                    "employee_name": name,
                    "amount": round(adv_amt, 2),
                    "notes": "หักเบิกล่วงหน้า (พนักงานรายเดือน)",
                }
            )

    # Clear previous oct26 work logs, summaries, advances cleanly
    req("DELETE", "/rest/v1/fa_work_logs?id=like.wlog-oct26-*", None, "return=minimal")
    for i in range(0, len(work_logs), 80):
        req("POST", "/rest/v1/fa_work_logs", work_logs[i : i + 80], "return=minimal")

    req("DELETE", "/rest/v1/fa_work_period_summaries?id=like.wps-oct26-*", None, "return=minimal")
    req("POST", "/rest/v1/fa_work_period_summaries", period_summaries, "return=minimal")

    req("DELETE", "/rest/v1/fa_salary_advances?id=like.adv-oct26-*", None, "return=minimal")
    if advances:
        req("POST", "/rest/v1/fa_salary_advances", advances, "return=minimal")

    print(
        f"[4/7] Imported payroll: {len(work_logs)} work_logs, "
        f"{len(period_summaries)} period_summaries, {len(advances)} advances ({sum(a['amount'] for a in advances):,.2f})"
    )

    # 6. Fleet Assets (6 trucks + 5 excavators)
    fleet_assets = []
    for name, (aid, _ttype, rate) in TRUCK_NAME_TO_ID.items():
        fleet_assets.append({"id": aid, "name": name, "daily_rate": rate, "inactive": False})
    for aid, name, _drv, rate, _drate, _rc, _dc in EXCAVATORS:
        fleet_assets.append({"id": aid, "name": name, "daily_rate": rate, "inactive": False})

    req("POST", "/rest/v1/fa_fleet_assets", fleet_assets, "resolution=merge-duplicates,return=minimal")
    print(f"[5/7] Upserted {len(fleet_assets)} fleet assets (6 trucks + 5 excavators)")

    # 7. Fleet Logs: Sheet 3 (Truck Daily + Truck Trips) + Sheet 4 (Excavator Daily)
    s3 = sheets["ค่าเช่ารถบรรทุก"]
    s4 = sheets["ค่าเช่ารถแม็คโคร (รายเดือน)"]
    fleet_logs = []

    # 7a. Truck Daily (P1: rows 8..13, days 1..15; P2: rows 36..40, days 16..31)
    for half_key, start_row, end_row, day_offset, day_count in [
        ("1-15", 8, 13, 1, 15),
        ("16-end", 36, 40, 16, 16),
    ]:
        for rnum in range(start_row, end_row + 1):
            c = s3.get(rnum, {})
            truck_name = str(c.get("C", "")).strip()
            if truck_name not in TRUCK_NAME_TO_ID:
                continue
            aid, ttype, rate = TRUCK_NAME_TO_ID[truck_name]
            note = str(c.get("Y", "")).strip()
            paid = "จ่ายแล้ว" in note
            meta_str = "__fa_fleet__:" + json.dumps(
                {"kind": "truck_daily", "truckType": ttype, "paid": paid, "note": note},
                ensure_ascii=False,
            )
            for offset in range(day_count):
                col = col_letter(4 + offset)
                val = to_num(c.get(col))
                if val <= 0:
                    continue
                day_num = day_offset + offset
                w_days = round(val / rate, 4) if rate > 0 else 1.0
                fleet_logs.append(
                    {
                        "id": f"flog-td-2026-10-{aid.replace('fleet-truck-', '')}-{day_num:02d}",
                        "work_date": f"{MONTH_KEY}-{day_num:02d}",
                        "asset_id": aid,
                        "driver_name": meta_str,
                        "work_days": w_days,
                        "ot_amount": 0,
                        "income_amount": 0,
                        "total_cost": round(val, 2),
                        "daily_rate_snapshot": rate,
                        "asset_name_snapshot": truck_name,
                        "ledger_entry_id": None,
                    }
                )

    # 7b. Truck Trips (P1: rows 22..25; P2: rows 49..55)
    trip_idx = 0
    for half_key, start_row, end_row in [("1-15", 22, 25), ("16-end", 49, 55)]:
        for rnum in range(start_row, end_row + 1):
            c = s3.get(rnum, {})
            raw_truck = str(c.get("C", "")).strip()
            trips = to_num(c.get("G"))
            rate = to_num(c.get("H"))
            if not raw_truck or trips <= 0 or rate <= 0:
                continue
            trip_idx += 1
            truck_name = TRIP_TRUCK_ALIAS.get(raw_truck, raw_truck)
            aid, ttype, _ = TRUCK_NAME_TO_ID[truck_name]
            work_date = excel_serial_to_date(c["B"]) if "B" in c else f"{MONTH_KEY}-01"
            if work_date.startswith("2026-11-"):
                work_date = f"{MONTH_KEY}-{work_date[8:]}"
            driver = str(c.get("E", "")).strip()
            route = str(c.get("F", "")).strip()
            adv = round(to_num(c.get("J")), 2)
            note = str(c.get("L", "")).strip()
            total_cost = round(trips * rate, 2)
            meta_str = "__fa_fleet__:" + json.dumps(
                {
                    "kind": "truck_trip",
                    "periodKey": f"{MONTH_KEY}:{half_key}",
                    "truckType": str(c.get("D", ttype)).strip() or ttype,
                    "driver": driver,
                    "route": route,
                    "advance": adv,
                    "note": note,
                },
                ensure_ascii=False,
            )
            fleet_logs.append(
                {
                    "id": f"flog-tt-2026-10-{trip_idx:02d}",
                    "work_date": work_date,
                    "asset_id": aid,
                    "driver_name": meta_str,
                    "work_days": trips,
                    "ot_amount": 0,
                    "income_amount": 0,
                    "total_cost": total_cost,
                    "daily_rate_snapshot": rate,
                    "asset_name_snapshot": truck_name,
                    "ledger_entry_id": None,
                }
            )

    # 7c. Excavator Daily (rows 8..38, days 1..31; total_cost = machine rental ONLY!)
    exc_rental_total = 0.0
    exc_driver_ref_total = 0.0
    for rnum in range(8, 39):
        c = s4.get(rnum, {})
        day_num = int(to_num(c.get("A")))
        if day_num < 1 or day_num > 31:
            continue
        day_note = str(c.get("P", "")).strip()
        for aid, name, driver, default_rate, _drate, rent_col, drv_col in EXCAVATORS:
            rent = round(to_num(c.get(rent_col)), 2)
            drv_wage = round(to_num(c.get(drv_col)), 2)
            if rent <= 0 and drv_wage <= 0:
                continue
            exc_rental_total += rent
            exc_driver_ref_total += drv_wage
            meta_str = "__fa_fleet__:" + json.dumps(
                {"kind": "excavator_daily", "driver": driver, "driverWage": drv_wage, "note": day_note},
                ensure_ascii=False,
            )
            short = aid.replace("fleet-exc-", "")
            fleet_logs.append(
                {
                    "id": f"flog-exc-2026-10-{short}-{day_num:02d}",
                    "work_date": f"{MONTH_KEY}-{day_num:02d}",
                    "asset_id": aid,
                    "driver_name": meta_str,
                    "work_days": 1,
                    "ot_amount": 0,
                    "income_amount": 0,
                    "total_cost": rent,  # Rental ONLY (driver paid in Payroll, zero double count!)
                    "daily_rate_snapshot": rent if rent > 0 else default_rate,
                    "asset_name_snapshot": name,
                    "ledger_entry_id": None,
                }
            )

    req("DELETE", "/rest/v1/fa_fleet_logs?id=like.flog-td-2026-10-*", None, "return=minimal")
    req("DELETE", "/rest/v1/fa_fleet_logs?id=like.flog-tt-2026-10-*", None, "return=minimal")
    req("DELETE", "/rest/v1/fa_fleet_logs?id=like.flog-exc-2026-10-*", None, "return=minimal")
    for i in range(0, len(fleet_logs), 60):
        req("POST", "/rest/v1/fa_fleet_logs", fleet_logs[i : i + 60], "return=minimal")
    print(f"[6/7] Imported {len(fleet_logs)} fleet_logs (trucks daily + trips + excavators daily)")

    # Reconciliation summary
    td_total = sum(r["total_cost"] for r in fleet_logs if r["id"].startswith("flog-td-"))
    tt_total = sum(r["total_cost"] for r in fleet_logs if r["id"].startswith("flog-tt-"))
    fleet_total = td_total + tt_total + exc_rental_total
    gen_total = sum(r["amount"] for r in ledger_rows)
    fuel_total = sum(r["amount"] for r in fuel_rows)

    # Compute payroll total earnings
    daily_wage_total = sum(r["amount"] for r in work_logs)
    daily_extra_total = 0.0
    for ps in period_summaries:
        if ps["period_key"].endswith(":monthly"):
            continue
        daily_extra_total += ps["special_amount"]
        if ps["notes"].startswith("__fa_meta__:"):
            m = json.loads(ps["notes"][len("__fa_meta__:") :])
            daily_extra_total += m.get("otAmount", 0) + m.get("nightAmount", 0)
    monthly_total = sum(
        emp_base_pay[eid] + pa + ot + oi
        for eid, _, _, pa, ot, oi, _, _ in monthly_meta_rows
    )
    payroll_total = daily_wage_total + daily_extra_total + monthly_total
    grand_total = payroll_total + fleet_total + fuel_total + gen_total

    print("\n=== [7/7] RECONCILIATION vs SHEET 1 (สรุปภาพรวม ตุลาคม 2569) ===")
    print(f"  Payroll (ค่าแรง & เงินเดือน):       {payroll_total:12,.2f}  (expected 440,625.00)")
    print(f"  Fleet (รถขุดเช่า + รถบรรทุก):       {fleet_total:12,.2f}  (expected 833,300.00) [exc_ref_driver={exc_driver_ref_total:,.0f} excluded]")
    print(f"    - Excavator rental only:          {exc_rental_total:12,.2f}  (expected 542,800.00)")
    print(f"    - Truck daily (P1+P2):            {td_total:12,.2f}  (expected 288,000.00)")
    print(f"    - Truck trips (P1+P2):            {tt_total:12,.2f}  (expected   2,500.00)")
    print(f"  Fuel (น้ำมันเชื้อเพลิง):            {fuel_total:12,.2f}  (expected 1,460,395.00)")
    print(f"  General Ledger (7 หมวดหมู่):        {gen_total:12,.2f}  (expected 173,148.58)")
    print(f"  ----------------------------------------------------------")
    print(f"  GRAND TOTAL:                        {grand_total:12,.2f}  (expected 2,907,468.58)")

    assert abs(payroll_total - 440625.0) < 0.01, f"Payroll mismatch: {payroll_total}"
    assert abs(fleet_total - 833300.0) < 0.01, f"Fleet mismatch: {fleet_total}"
    assert abs(fuel_total - 1460395.0) < 0.01, f"Fuel mismatch: {fuel_total}"
    assert abs(gen_total - 173148.58) < 0.01, f"General ledger mismatch: {gen_total}"
    assert abs(grand_total - 2907468.58) < 0.01, f"Grand total mismatch: {grand_total}"
    print("ALL TOTALS MATCH SHEET 1 TO THE EXACT SATANG WITH ZERO DUPLICATION!")


if __name__ == "__main__":
    main()
