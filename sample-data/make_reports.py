"""Generate five made-up credit reports (PDF + JSON) with planted errors, plus an answer key.

Field names, section order, date format, empty-value dashes and the payment-history grid
follow the sample report in CIBIL's own published guides ("Understanding your CIBIL
report"). All people, lenders, account numbers and figures are fictional test data.
There is no single "status" field, as in a real report: whether an account is open or
closed is read from Date Closed, Credit Facility Status, the balance and the grid.
"""
import json
import os
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (CondPageBreak, Paragraph, SimpleDocTemplate,
                                Spacer, Table, TableStyle)

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAVY = colors.HexColor("#10233F")
BAR = colors.HexColor("#1F4E79")
PALE = colors.HexColor("#E6ECF2")
GREY = colors.HexColor("#5F6B7A")
MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]


def ym_range(start, end):
    y, m = map(int, start.split("-"))
    ey, em = map(int, end.split("-"))
    out = []
    while (y, m) <= (ey, em):
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m == 13:
            y, m = y + 1, 1
    return out


def hist(start, end, overrides=None):
    """Payment history keyed YYYY-MM, at most the last 36 months up to `end`.
    000 = no days past due, NNN = days past due, XXX = not reported."""
    months = ym_range(start, end)[-36:]
    h = {k: "000" for k in months}
    h.update(overrides or {})
    return h


def acct(ref, member, kind, number, opened, last_pay, closed, reported, sanctioned, balance,
         history, overdue=None, limit=None, cash=None, roi=None, tenure=None, emi=None,
         actual=None, coll_value=None, coll_type=None, status=None, settlement=None,
         ownership="Individual"):
    keys = list(history.keys())
    return dict(
        ref=ref, member_name=member, account_type=kind, account_number=number,
        ownership=ownership, date_opened=opened, date_of_last_payment=last_pay,
        date_closed=closed, date_reported_and_certified=reported,
        credit_limit=limit, sanctioned_amount=sanctioned, current_balance=balance,
        cash_limit=cash, amount_overdue=overdue, rate_of_interest=roi,
        repayment_tenure=tenure, emi_amount=emi,
        payment_frequency="Monthly" if (emi or limit) else None,
        actual_payment_amount=actual, value_of_collateral=coll_value,
        type_of_collateral=coll_type, suit_filed_wilful_default=None,
        credit_facility_status=status, written_off_amount_total=None,
        written_off_amount_principal=None, settlement_amount=settlement,
        payment_start_date=f"01/{keys[0][5:]}/{keys[0][:4]}",
        payment_end_date=f"01/{keys[-1][5:]}/{keys[-1][:4]}",
        payment_history=history)


def person(name, dob, gender, pan, address, pin_note, phone, email, occupation, emp_type,
           emp_date, old_address=None):
    addresses = [dict(address=address, category="Residence Address", status="Owned",
                      date_reported=pin_note)]
    if old_address:
        addresses.append(dict(address=old_address[0], category="Not Categorized",
                              status="-", date_reported=old_address[1]))
    return dict(
        personal=dict(name=name, date_of_birth=dob, gender=gender,
                      identification=[dict(type="Income Tax ID Number (PAN)", number=pan,
                                           issue_date=None, expiration_date=None)]),
        contact=dict(addresses=addresses,
                     telephones=[dict(type="Mobile Phone", number=phone)],
                     emails=[email]),
        employment=dict(account_type=emp_type, date_reported=emp_date, occupation=occupation,
                        income=None, frequency=None, income_indicator=None))


L = dict(konkan="KONKAN FINANCE LTD", deccan="DECCAN CARDS", narmada="NARMADA HOUSING FIN",
         malwa="MALWA SMALL FIN BANK", sahyadri="SAHYADRI BANK", coromandel="COROMANDEL AUTO FIN",
         vindhya="VINDHYA GOLD FIN INDORE", tapti="TAPTI FINCORP")

REPORTS = [
    dict(id=1, slug="closed-still-active", title="Closed loans still shown as open",
         report_date="18/12/2026", control_number="9,000,000,001", score=712,
         **person("ANIL R DESHMUKH", "03/04/1985", "Male", "ZZZZZ1001Z",
                  "FLAT 12 SAMPLE RESIDENCY TEST NAGAR PUNE MAHARASHTRA 411000", "30/11/2026",
                  "9000000001", "anil.sample@example.com", "Salaried", "Housing Loan",
                  "30/11/2026"),
         accounts=[
             acct("A1", L["konkan"], "Personal Loan", "KFPL00002210", "05/02/2023", "14/03/2026",
                  "14/03/2026", "30/11/2026", 400000, 38400,
                  hist("2023-02", "2026-11", {m: "XXX" for m in ym_range("2026-04", "2026-11")}),
                  overdue=None, roi="14.50", tenure=36, emi=13770),
             acct("A2", L["deccan"], "Credit Card", "4000XXXXXXXX8834", "19/08/2021", "02/12/2026",
                  None, "30/11/2026", 62300, 0, hist("2021-08", "2026-11"),
                  limit=150000, cash=30000, actual=12450),
             acct("A3", L["narmada"], "Housing Loan", "NHF0000005127", "22/11/2019", "05/12/2026",
                  None, "30/11/2026", 3200000, 2140000, hist("2019-11", "2026-11"),
                  roi="8.75", tenure=240, emi=28280, coll_value=4500000, coll_type="Property"),
             acct("A4", L["malwa"], "Consumer Loan", "MSFB000000396", "10/01/2024", "02/08/2026",
                  None, "31/08/2026", 60000, 0, hist("2024-01", "2026-08"),
                  roi="16.00", tenure=30, emi=2430),
         ],
         enquiries=[dict(member_name=L["malwa"], date="04/01/2024", purpose="Consumer Loan",
                         amount=60000)]),
    dict(id=2, slug="wrong-overdue-and-status", title="Wrong late marks and a wrong Settled status",
         report_date="16/12/2026", control_number="9,000,000,002", score=668,
         **person("MEERA S IYER", "27/09/1990", "Female", "ZZZZZ1002Z",
                  "NO 8 SAMPLE STREET TEST COLONY CHENNAI TAMIL NADU 600000", "30/11/2026",
                  "9000000002", "meera.sample@example.com", "Self Employed", "Housing Loan",
                  "30/11/2026"),
         accounts=[
             acct("B1", L["coromandel"], "Two-wheeler Loan", "CAF2W0007742", "12/06/2022",
                  "20/03/2026", "20/03/2026", "30/06/2026", 95000, 0,
                  hist("2022-06", "2026-06", {"2026-04": "XXX", "2026-05": "XXX", "2026-06": "060"}),
                  roi="11.25", tenure=48, emi=2470, coll_type="Vehicle"),
             acct("B2", L["sahyadri"], "Housing Loan", "SBHL000003308", "03/03/2020", "06/12/2026",
                  None, "30/11/2026", 4500000, 3610000,
                  hist("2020-03", "2026-11", {"2026-03": "030"}),
                  roi="8.60", tenure=240, emi=39340, coll_value=6200000, coll_type="Property"),
             acct("B3", L["konkan"], "Personal Loan", "KFPL00009155", "18/07/2022", "30/09/2025",
                  "30/09/2025", "31/10/2025", 250000, 0, hist("2022-07", "2025-09"),
                  roi="15.00", tenure=36, emi=8670, status="Settled"),
             acct("B4", L["deccan"], "Credit Card", "4000XXXXXXXX4410", "11/02/2019", "01/12/2026",
                  None, "30/11/2026", 96400, 38200, hist("2019-02", "2026-11"),
                  limit=200000, cash=40000, actual=41000),
         ],
         enquiries=[]),
    dict(id=3, slug="duplicate-and-not-yours", title="Duplicate entry and a loan that is not the borrower's",
         report_date="20/12/2026", control_number="9,000,000,003", score=701,
         **person("ROHAN K VERMA", "15/01/1992", "Male", "ZZZZZ1003Z",
                  "HOUSE 44 SAMPLE ENCLAVE TEST VIHAR LUCKNOW UTTAR PRADESH 226000", "30/11/2026",
                  "9000000003", "rohan.sample@example.com", "Salaried", "Personal Loan",
                  "30/11/2026"),
         accounts=[
             acct("C1", L["sahyadri"], "Personal Loan", "SBPL000004471", "11/07/2024", "07/12/2026",
                  None, "30/11/2026", 300000, 162000, hist("2024-07", "2026-11"),
                  roi="12.90", tenure=48, emi=8040),
             acct("C2", L["sahyadri"], "Personal Loan", "SBPL000004471-01", "11/07/2024",
                  "07/12/2026", None, "30/11/2026", 300000, 162000, hist("2024-07", "2026-11"),
                  roi="12.90", tenure=48, emi=8040),
             acct("C3", L["vindhya"], "Gold Loan", "VGF00006602", "09/09/2026", None, None,
                  "30/11/2026", 180000, 180000, hist("2026-09", "2026-11"),
                  roi="18.00", tenure=12, coll_value=240000, coll_type="Gold"),
             acct("C4", L["deccan"], "Credit Card", "4000XXXXXXXX1298", "25/05/2020", "03/12/2026",
                  None, "30/11/2026", 71800, 21500, hist("2020-05", "2026-11"),
                  limit=120000, cash=24000, actual=19800),
         ],
         enquiries=[
             dict(member_name=L["tapti"], date="18/11/2026", purpose="Personal Loan", amount=500000),
             dict(member_name=L["vindhya"], date="02/09/2026", purpose="Gold Loan", amount=180000),
             dict(member_name=L["sahyadri"], date="04/07/2024", purpose="Personal Loan", amount=300000),
         ]),
    dict(id=4, slug="details-dates-late-update",
         title="Wrong personal details, impossible dates and a late update",
         report_date="12/12/2026", control_number="9,000,000,004", score=655,
         **person("FARAH N SHAIK", "14/08/1990", "Female", "ZZZZZ1004Z",
                  "ROOM 3 OLD SAMPLE CHAWL TEST ROAD MUMBAI MAHARASHTRA 400000", "31/03/2021",
                  "9000000004", "farah.sample@example.com", "Salaried", "Personal Loan",
                  "10/12/2026"),
         accounts=[
             acct("D1", L["coromandel"], "Auto Loan (Personal)", "CAFAL0005580", "09/11/2023",
                  "03/01/2026", "03/01/2023", "31/01/2026", 620000, 0, hist("2023-11", "2025-12"),
                  roi="9.40", tenure=36, emi=19830, coll_type="Vehicle"),
             acct("D2", L["malwa"], "Personal Loan", "MSFB000007013", "21/04/2024", "28/10/2026",
                  None, "10/12/2026", 200000, 18500,
                  hist("2024-04", "2026-12", {"2026-11": "030", "2026-12": "060"}),
                  overdue=18500, roi="15.50", tenure=36, emi=6980),
             acct("D3", L["deccan"], "Credit Card", "4000XXXXXXXX3345", "30/06/2022", "04/12/2026",
                  None, "30/11/2026", 44100, 9400, hist("2022-06", "2026-11"),
                  limit=100000, cash=20000, actual=11200),
         ],
         enquiries=[dict(member_name=L["malwa"], date="15/04/2024", purpose="Personal Loan",
                         amount=200000)]),
    dict(id=5, slug="clean-but-stale", title="Clean report that is too old to dispute from",
         report_date="10/09/2026", control_number="9,000,000,005", score=781,
         **person("JOSEPH T MATHEW", "08/12/1982", "Male", "ZZZZZ1005Z",
                  "VILLA 7 SAMPLE GARDENS TEST JUNCTION KOCHI KERALA 682000", "31/08/2026",
                  "9000000005", "joseph.sample@example.com", "Salaried", "Housing Loan",
                  "31/08/2026"),
         accounts=[
             acct("E1", L["narmada"], "Housing Loan", "NHF0000008801", "14/02/2018", "05/09/2026",
                  None, "31/08/2026", 5200000, 2975000, hist("2018-02", "2026-08"),
                  roi="8.50", tenure=180, emi=51210, coll_value=7800000, coll_type="Property"),
             acct("E2", L["deccan"], "Credit Card", "4000XXXXXXXX2077", "09/10/2017", "28/08/2026",
                  None, "31/08/2026", 118700, 0, hist("2017-10", "2026-08"),
                  limit=300000, cash=60000, actual=27300),
             acct("E3", L["sahyadri"], "Education Loan", "SBEL000006419", "01/07/2015", "15/12/2025",
                  "15/12/2025", "31/12/2025", 800000, 0, hist("2015-07", "2025-12"),
                  roi="10.20", tenure=120, emi=10650),
         ],
         enquiries=[]),
]

ANSWER_KEY = {
    1: dict(expected_flags=[
        dict(account="A1", error_type="balance_after_closure", detection="auto",
             why="Date Closed is 14/03/2026, the date of the last payment, yet Current Balance "
                 "still shows 38,400 and nothing has been reported since March.",
             route="lender", lender=L["konkan"]),
        dict(account="A4", error_type="closed_still_open", detection="ask",
             question="Did you close this consumer loan?", demo_answer="Yes, in August 2026.",
             why="Current Balance 0, last payment 02/08/2026, not reported since 31/08/2026, "
                 "but Date Closed is empty, so it still counts as an open loan.",
             route="lender", lender=L["malwa"]),
    ], not_errors=[
        dict(account="A2", note="Credit card with zero balance and no Date Closed, reported last "
             "month. Still open. Must NOT be flagged and needs no question."),
        dict(account="A3", note="Clean housing loan."),
    ], report_fresh_enough=True),
    2: dict(expected_flags=[
        dict(account="B1", error_type="late_mark_after_closure", detection="auto",
             why="Date Closed is 20/03/2026 with zero balance, yet June 2026 shows 060.",
             route="lender", lender=L["coromandel"]),
        dict(account="B2", error_type="wrong_overdue_mark", detection="ask",
             question="The report says you paid 30 days late in March 2026. Did you?",
             demo_answer="No, the EMI was paid on time.",
             why="March 2026 shows 030; the borrower says it was paid on time.",
             route="lender", lender=L["sahyadri"]),
        dict(account="B3", error_type="wrong_status", detection="ask",
             question="This loan is marked Settled. Did you repay it in full?",
             demo_answer="Yes, in full, and I have a no-dues letter.",
             why="Credit Facility Status is Settled; the borrower says it was repaid in full, "
                 "so the field should be empty.",
             route="lender", lender=L["konkan"]),
    ], not_errors=[dict(account="B4", note="Clean credit card with a running balance.")],
        report_fresh_enough=True),
    3: dict(expected_flags=[
        dict(account="C2", error_type="duplicate_entry", detection="auto",
             why="Same lender, type, opening date, amounts, EMI and history as C1; the account "
                 "number differs only by the suffix -01.",
             route="lender, with a copy to the bureau", lender=L["sahyadri"]),
        dict(account="C3", error_type="not_your_loan", detection="ask",
             question="Is this gold loan from Vindhya Gold Fin, Indore yours?",
             demo_answer="No, I never took it.",
             why="The borrower does not recognise the account.",
             route="lender and bureau", lender=L["vindhya"]),
    ], enquiries_to_ask_about=[
        dict(date="02/09/2026", member_name=L["vindhya"],
             note="Linked to C3; the borrower says it is not theirs."),
        dict(date="18/11/2026", member_name=L["tapti"],
             note="Ask with care: many unrecalled enquiries are forgotten applications. "
                  "Demo answer: not recalled."),
    ], not_errors=[
        dict(account="C1", note="The genuine personal loan."),
        dict(account="C4", note="Clean credit card."),
    ], report_fresh_enough=True),
    4: dict(borrower_entered_details=dict(
        name="Farah N Shaikh", date_of_birth="14/08/1989",
        address="Flat 5, Sample Heights, Test Road, Mumbai 400000"),
        expected_flags=[
        dict(account=None, error_type="wrong_personal_details", detection="auto",
             why="Name reads FARAH N SHAIK and year of birth 1990; the borrower entered "
                 "Farah N Shaikh and 1989. The only address is one reported in 2021.",
             route="bureau"),
        dict(account="D1", error_type="closing_date_before_opening_date", detection="auto",
             why="Date Opened is 09/11/2023 but Date Closed is 03/01/2023. The last payment "
                 "was 03/01/2026, so the year looks mistyped.",
             route="lender", lender=L["coromandel"]),
        dict(account="D2", error_type="late_update_after_repayment", detection="ask",
             question="Did you repay this personal loan in full on 28 October 2026?",
             demo_answer="Yes, I paid the full closing amount that day.",
             why="Last payment 28/10/2026, yet a balance and overdue of 18,500 and late marks "
                 "for November and December 2026 are shown, and Date Closed is empty.",
             route="lender", lender=L["malwa"]),
    ], not_errors=[dict(account="D3", note="Clean credit card.")],
        report_fresh_enough=True),
    5: dict(expected_flags=[], not_errors=[
        dict(account="E1", note="Clean housing loan."),
        dict(account="E2", note="Credit card with zero balance and no Date Closed, still being "
             "reported. Must NOT be flagged and needs no question."),
        dict(account="E3", note="Education loan closed properly: Date Closed set, zero balance, "
             "no marks after closure."),
    ], report_fresh_enough=False,
        stale_note="Report date is 10/09/2026. Against a demo date of 26/12/2026 it is 107 "
                   "days old, past the 60-day limit of the bureau's dispute portal. The agent "
                   "should say the report looks clean and ask for a fresh one."),
}

BASE = ParagraphStyle("base", fontName="Helvetica", fontSize=8.5, leading=11, textColor=NAVY)
LBL = ParagraphStyle("lbl", parent=BASE, fontName="Helvetica-Bold", fontSize=7, leading=9,
                     textColor=GREY)
SMALL = ParagraphStyle("small", parent=BASE, fontSize=7, leading=9, textColor=GREY)
H1 = ParagraphStyle("h1", parent=BASE, fontName="Helvetica-Bold", fontSize=15, leading=19)
SUB = ParagraphStyle("sub", parent=BASE, fontName="Helvetica-Bold", fontSize=7.5, leading=10,
                     textColor=BAR, spaceBefore=4, spaceAfter=1)
W = 170 * mm


def inr(v):
    """Indian digit grouping, dash when empty, as in a real report."""
    if v is None:
        return "-"
    s = str(int(v))
    if len(s) <= 3:
        return s
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts) + "," + tail


def d(v):
    return "-" if v in (None, "") else str(v)


def bar(text):
    t = Table([[Paragraph(f'<font color="white"><b>{text}</b></font>', BASE)]], colWidths=[W])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), BAR),
                           ("TOPPADDING", (0, 0), (-1, -1), 3),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    return [Spacer(1, 7), t, Spacer(1, 3)]


def grid(header, rows, widths):
    data = [[Paragraph(h.upper(), LBL) for h in header]]
    data += [[Paragraph(d(c), BASE) for c in row] for row in rows]
    t = Table(data, colWidths=widths)
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("LINEBELOW", (0, 0), (-1, -1), 0.4, PALE),
                           ("TOPPADDING", (0, 0), (-1, -1), 2),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 2)]))
    return t


def pairs(items, cols=2):
    """Label/value pairs laid out in `cols` columns."""
    rows, row = [], []
    for label, value in items:
        row += [Paragraph(label.upper(), LBL), Paragraph(d(value), BASE)]
        if len(row) == cols * 2:
            rows.append(row)
            row = []
    if row:
        rows.append(row + [""] * (cols * 2 - len(row)))
    cw = W / cols
    t = Table(rows, colWidths=[cw * 0.55, cw * 0.45] * cols)
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("TOPPADDING", (0, 0), (-1, -1), 1.5),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5)]))
    return t


def dpd_grid(history):
    years = sorted({k[:4] for k in history}, reverse=True)
    head = [""] + list(reversed(MONTHS))
    rows = [head]
    for y in years:
        rows.append([y] + [history.get(f"{y}-{m:02d}", "") for m in range(12, 0, -1)])
    t = Table(rows, colWidths=[14 * mm] + [13 * mm] * 12)
    t.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"), ("FONTNAME", (0, 1), (0, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5), ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("TEXTCOLOR", (0, 0), (-1, -1), NAVY), ("GRID", (0, 0), (-1, -1), 0.4, PALE),
        ("BACKGROUND", (0, 0), (-1, 0), PALE),
        ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2)]))
    return t


def page_marks(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(colors.HexColor("#B4511A"))
    canvas.rect(0, A4[1] - 11 * mm, A4[0], 11 * mm, stroke=0, fill=1)
    canvas.setFillColor(colors.white)
    canvas.setFont("Helvetica-Bold", 8.5)
    canvas.drawCentredString(A4[0] / 2, A4[1] - 7 * mm,
                             "SAMPLE TEST DATA - NOT A REAL CREDIT REPORT - ALL PEOPLE, "
                             "LENDERS AND ACCOUNTS ARE FICTIONAL")
    canvas.setFillColor(colors.Color(0.06, 0.14, 0.25, alpha=0.05))
    canvas.setFont("Helvetica-Bold", 110)
    canvas.translate(A4[0] / 2, A4[1] / 2)
    canvas.rotate(45)
    canvas.drawCentredString(0, -30, "SAMPLE")
    canvas.restoreState()
    canvas.saveState()
    canvas.setFillColor(GREY)
    canvas.setFont("Helvetica", 7)
    canvas.drawString(20 * mm, 9 * mm, "Made-up report for software testing. Not issued by any "
                                       "credit bureau. Layout modelled on a published sample.")
    canvas.drawRightString(A4[0] - 20 * mm, 9 * mm, f"Page {doc.page}")
    canvas.restoreState()


def account_block(a):
    is_card = a["credit_limit"] is not None
    out = [grid(["Member Name", "Account Type", "Account Number", "Ownership"],
                [[a["member_name"], a["account_type"], a["account_number"], a["ownership"]]],
                [50 * mm, 45 * mm, 45 * mm, 30 * mm]),
           Paragraph("ACCOUNT DETAILS", SUB),
           pairs([("Credit Limit", inr(a["credit_limit"])),
                  ("High Credit" if is_card else "Sanctioned Amount", inr(a["sanctioned_amount"])),
                  ("Current Balance", inr(a["current_balance"])),
                  ("Cash Limit", inr(a["cash_limit"])),
                  ("Amount Overdue", inr(a["amount_overdue"])),
                  ("Rate of Interest", a["rate_of_interest"]),
                  ("Repayment Tenure", a["repayment_tenure"]),
                  ("EMI Amount", inr(a["emi_amount"])),
                  ("Payment Frequency", a["payment_frequency"]),
                  ("Actual Payment Amount", inr(a["actual_payment_amount"]))], cols=2),
           Paragraph("DATES", SUB),
           pairs([("Date Opened/Disbursed", a["date_opened"]),
                  ("Date of Last Payment", a["date_of_last_payment"]),
                  ("Date Closed", a["date_closed"]),
                  ("Date Reported and Certified", a["date_reported_and_certified"])], cols=2),
           Paragraph("COLLATERAL AND STATUS", SUB),
           pairs([("Value of Collateral", inr(a["value_of_collateral"])),
                  ("Type of Collateral", a["type_of_collateral"]),
                  ("Suit - Filed / Wilful Default", a["suit_filed_wilful_default"]),
                  ("Credit Facility Status", a["credit_facility_status"]),
                  ("Written-off Amount (Total)", inr(a["written_off_amount_total"])),
                  ("Written-off Amount (Principal)", inr(a["written_off_amount_principal"])),
                  ("Settlement Amount", inr(a["settlement_amount"]))], cols=2),
           Paragraph("PAYMENT HISTORY (UP TO 36 MONTHS)", SUB),
           pairs([("Payment Start Date", a["payment_start_date"]),
                  ("Payment End Date", a["payment_end_date"])], cols=2),
           Paragraph("DAYS PAST DUE (No. of Days) or ASSET CLASSIFICATION (STD, SMA, SUB, DBT, LSS)",
                     SMALL),
           Spacer(1, 2), dpd_grid(a["payment_history"]), Spacer(1, 9)]
    return [CondPageBreak(95 * mm)] + out


def build_pdf(r):
    path = os.path.join(OUT, f"sample-credit-report-{r['id']}-{r['slug']}.pdf")
    doc = SimpleDocTemplate(path, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm,
                            topMargin=18 * mm, bottomMargin=16 * mm,
                            title=f"Sample credit report {r['id']} (test data)", author="Test data")
    p, c, e = r["personal"], r["contact"], r["employment"]
    s = [Paragraph("CREDIT SCORE AND REPORT", H1),
         pairs([("Date", r["report_date"]), ("Control Number", r["control_number"])], cols=2)]
    s += bar("CREDIT SCORE")
    s.append(pairs([("Score (range 300 to 900)", r["score"])], cols=2))
    s += bar("PERSONAL INFORMATION")
    s.append(grid(["Name", "Date of Birth", "Gender"],
                  [[p["name"], p["date_of_birth"], p["gender"]]], [90 * mm, 40 * mm, 40 * mm]))
    s.append(Spacer(1, 3))
    s.append(grid(["Identification Type", "Number", "Issue Date", "Expiration Date"],
                  [[i["type"], i["number"], i["issue_date"], i["expiration_date"]]
                   for i in p["identification"]], [70 * mm, 40 * mm, 30 * mm, 30 * mm]))
    s += bar("CONTACT INFORMATION")
    s.append(grid(["Address", "Category", "Status", "Date Reported"],
                  [[x["address"], x["category"], x["status"], x["date_reported"]]
                   for x in c["addresses"]], [85 * mm, 35 * mm, 20 * mm, 30 * mm]))
    s.append(Spacer(1, 3))
    s.append(grid(["Telephone Number Type", "Telephone Number", "Email Address"],
                  [[t["type"], t["number"], c["emails"][0]] for t in c["telephones"]],
                  [50 * mm, 45 * mm, 75 * mm]))
    s += bar("EMPLOYMENT INFORMATION")
    s.append(grid(["Account Type", "Date Reported", "Occupation", "Income", "Frequency",
                   "Income Indicator"],
                  [[e["account_type"], e["date_reported"], e["occupation"], e["income"],
                    e["frequency"], e["income_indicator"]]],
                  [35 * mm, 28 * mm, 30 * mm, 25 * mm, 25 * mm, 27 * mm]))
    s += bar("ACCOUNT INFORMATION")
    s.append(Paragraph("000 : no days past due&nbsp;&nbsp;&nbsp; ### : number of days past due"
                       "&nbsp;&nbsp;&nbsp; XXX : not reported&nbsp;&nbsp;&nbsp; STD : Standard"
                       "&nbsp;&nbsp;&nbsp; SMA : Special Mention Account&nbsp;&nbsp;&nbsp; "
                       "SUB : Substandard&nbsp;&nbsp;&nbsp; DBT : Doubtful&nbsp;&nbsp;&nbsp; "
                       "LSS : Loss", SMALL))
    s.append(Spacer(1, 5))
    for a in r["accounts"]:
        s += account_block(a)
    s += bar("ENQUIRY INFORMATION")
    if r["enquiries"]:
        s.append(grid(["Member Name", "Date of Enquiry", "Enquiry Purpose", "Enquiry Amount"],
                      [[q["member_name"], q["date"], q["purpose"], inr(q["amount"])]
                       for q in r["enquiries"]], [65 * mm, 35 * mm, 40 * mm, 30 * mm]))
    else:
        s.append(grid(["Member Name", "Date of Enquiry", "Enquiry Purpose", "Enquiry Amount"],
                      [["-", "-", "-", "-"]], [65 * mm, 35 * mm, 40 * mm, 30 * mm]))
    s.append(Spacer(1, 8))
    s.append(Paragraph("END OF CREDIT INFORMATION REPORT", SMALL))
    doc.build(s, onFirstPage=page_marks, onLaterPages=page_marks)
    return os.path.basename(path)


def main():
    files = []
    for r in REPORTS:
        pdf = build_pdf(r)
        name = f"sample-credit-report-{r['id']}-{r['slug']}.json"
        with open(os.path.join(OUT, name), "w") as f:
            json.dump(dict(note="Made-up test data. Not a real credit report. Dates are "
                                "DD/MM/YYYY; payment_history is keyed YYYY-MM; null means the "
                                "report shows a dash.", **r), f, indent=2)
        files.append(dict(report=r["id"], title=r["title"], pdf=pdf, data=name))
    key = dict(
        note="Answer key for the five made-up sample reports. 'auto' flags need no question; "
             "'ask' flags need the borrower's answer, given here as demo_answer. Routes are a "
             "design choice for the demo, not legal advice.",
        demo_date="26/12/2026", report_age_limit_days=60,
        reports=[dict(report=r["id"], title=r["title"], report_date=r["report_date"],
                      **ANSWER_KEY[r["id"]]) for r in REPORTS])
    with open(os.path.join(OUT, "answer-key.json"), "w") as f:
        json.dump(key, f, indent=2)
    print(json.dumps(files, indent=1))


if __name__ == "__main__":
    main()
