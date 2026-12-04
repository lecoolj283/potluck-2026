"""Render the potluck thank-you email for one guest.

Usage: python3 -I render.py "<full name>" "<dish>" <out_dir>
Writes <out_dir>/email.html (images as cid:att0 logo, cid:att1 art),
<out_dir>/email.txt, copies email-logo.png / email-art.jpg into <out_dir>,
and prints a JSON line with subject, first name and whether the dish was undecided.
"""
import html, json, os, re, shutil, sys

KIT = os.path.dirname(os.path.abspath(__file__))
UNDECIDED = re.compile(r"^\s*(tbd|tba|n/?a|idk|\?+|none|unknown|undecided)\s*[.!]*\s*$|not\s+(too\s+)?sure|undecided|haven.?t decided|still deciding|don.?t know yet", re.I)

name, dish, out = sys.argv[1], sys.argv[2].strip(), sys.argv[3]
os.makedirs(out, exist_ok=True)
first = (name.strip().split() or ["neighbor"])[0]
undecided = (not dish) or bool(UNDECIDED.search(dish))

tpl = open(os.path.join(KIT, "template.html"), encoding="utf-8").read()
tpl = tpl.replace('src="email-logo.png"', 'src="cid:att0"').replace('src="email-art.jpg"', 'src="cid:att1"')
tpl = tpl.replace("<!-- Preview text shown in the inbox list -->\n", "")
if undecided:
    a = tpl.index('<tr><td style="padding:12px 30px;">\n<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#FDF1E4"')
    b = tpl.index('<tr><td style="padding:12px 30px;">\n<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#26401f"')
    alt = ('<tr><td style="padding:4px 30px 8px;font-family:-apple-system,\'Segoe UI\',Roboto,Arial,sans-serif;font-size:16px;'
           'line-height:1.55;color:#2e281f;">Still deciding on a dish? No rush, you can see what the table needs on the sign-up board.</td></tr>\n\n')
    tpl = tpl[:a] + alt + tpl[b:]
    tpl = tpl.replace("You're bringing {{dish}}. See you", "See you")
body = tpl.replace("{{first_name}}", html.escape(first)).replace("{{dish}}", html.escape(dish))
assert "{{" not in body
dish_line = ("Still deciding on a dish? No rush, you can see what the table needs on the sign-up board."
             if undecided else f"You're bringing: {dish}")
text = f"""You're on the list, {first}!

Thank you for signing up for the 2026 Edmund Potluck. I'm so glad you're coming!

{dish_line}

Saturday, December 12, dinner at 5:00 PM
4th Floor Kitchen Room, The Edmund

At the end of the night, everyone votes for Best Appetizer, Best Entree and Best Dessert, and the winners take home an award.

See the sign-up board: https://potluck-2026.netlify.app/?invite

If anything changes, just reply to this email. Know a neighbor who'd like to come? Forward them the link above.

See you there!
Leland"""
open(os.path.join(out, "email.html"), "w", encoding="utf-8").write(body)
open(os.path.join(out, "email.txt"), "w", encoding="utf-8").write(text)
for f in ("email-logo.png", "email-art.jpg"):
    shutil.copy(os.path.join(KIT, f), os.path.join(out, f))
print(json.dumps({"first": first, "undecided": undecided, "subject": f"Thanks for signing up, {first}! See you Dec 12"}))
