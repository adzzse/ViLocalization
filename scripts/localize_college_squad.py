import argparse
import math
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.misc.transform import Transform

parser = argparse.ArgumentParser(description="Add Vietnamese glyphs to a licensed College Squad Regular font.")
parser.add_argument("source", type=Path, help="Original font file")
parser.add_argument("output", type=Path, help="New font file")
options = parser.parse_args()
if options.output.exists() or options.output.is_symlink():
    parser.error("output must be a new file")

font = TTFont(options.source)
cff = font['CFF '].cff
top_dict = cff.topDictIndex[0]
cs = top_dict.CharStrings
hmtx = font['hmtx']
order = font.getGlyphOrder()
nominal = top_dict.Private.nominalWidthX

# Extract question hook contours
q_pen = RecordingPen()
cs['question'].draw(q_pen)
q_contours = []
cur = []
for op, args in q_pen.value:
    cur.append((op, args))
    if op == 'closePath':
        q_contours.append(cur)
        cur = []
hook_contours = [q_contours[0], q_contours[2], q_contours[3]]

def draw_hook(pen):
    for contour in hook_contours:
        for op, args in contour:
            getattr(pen, op)(*args)

def get_glyph_bounds(glyph_name):
    pen = BoundsPen(cs)
    cs[glyph_name].draw(pen)
    return pen.bounds

def make_composite(base_name, accents_info, out_name):
    adv, lsb = hmtx[base_name]
    has_horn = any(acc_type == 'horn' or acc_type.startswith('horn_') for acc_type, _ in accents_info)
    if has_horn:
        adv += 35

    # CRITICAL: In CFF Type 2 CharString, the width encoded is (adv - nominalWidthX)
    cff_width = adv - nominal

    pen = T2CharStringPen(width=cff_width, glyphSet=cs)
    cs[base_name].draw(pen)
    for acc_type, t_mat in accents_info:
        t_pen = TransformPen(pen, t_mat)
        if acc_type == 'slash':
            cs['slash'].draw(t_pen)
        elif acc_type == 'backslash':
            cs['backslash'].draw(t_pen)
        elif acc_type == 'hyphenminus':
            cs['hyphenminus'].draw(t_pen)
        elif acc_type == 'period':
            cs['period'].draw(t_pen)
        elif acc_type == 'asciitilde':
            cs['asciitilde'].draw(t_pen)
        elif acc_type == 'V':
            cs['V'].draw(t_pen)
        elif acc_type == 'quoteright':
            cs['quoteright'].draw(t_pen)
        elif acc_type == 'parenleft':
            cs['parenleft'].draw(t_pen)
        elif acc_type == 'hook':
            draw_hook(t_pen)

    char_str = pen.getCharString()
    char_str.private = top_dict.Private

    if out_name not in cs.charStrings:
        idx = len(cs.charStringsIndex)
        cs.charStrings[out_name] = idx
        cs.charStringsIndex.append(char_str)
        order.append(out_name)
    else:
        cs[out_name] = char_str

    hmtx[out_name] = (adv, lsb)
    return out_name

def build_accent_transforms(base_name, acc_type):
    b = get_glyph_bounds(base_name)
    cx = (b[0] + b[2]) / 2.0
    y_top = b[3]
    y_bot = b[1]

    is_narrow = (base_name in ['I', 'i'])
    scale_w = 0.8 if is_narrow else 1.0
    is_u = (base_name in ['U', 'u'])

    transforms = []

    # Single accents
    if acc_type == 'grave':
        t = Transform().translate(cx - 10, y_top + 105).scale(0.35 * scale_w, 0.28).translate(-253, -342.5)
        transforms.append(('backslash', t))
    elif acc_type == 'acute':
        t = Transform().translate(cx + 10, y_top + 105).scale(0.35 * scale_w, 0.28).translate(-240, -342.5)
        transforms.append(('slash', t))
    elif acc_type == 'circ':
        t = Transform().translate(cx, y_top + 95).scale(0.35 * scale_w, -0.22).translate(-292.5, -356)
        transforms.append(('V', t))
    elif acc_type == 'tilde':
        t = Transform().translate(cx, y_top + 100).scale(0.30 * scale_w, 0.30).translate(-357.75, -329.5)
        transforms.append(('asciitilde', t))
    elif acc_type == 'hook':
        t = Transform().translate(cx + 15, y_top + 100).scale(0.25 * scale_w, 0.25).translate(-258, -466)
        transforms.append(('hook', t))
    elif acc_type == 'dot':
        t = Transform().translate(cx, y_bot - 80).scale(0.70, 0.70).translate(-100, -94)
        transforms.append(('period', t))
    elif acc_type == 'breve':
        # True curved breve using rotated parenleft
        t = (Transform()
             .translate(cx, y_top + 80)
             .scale(0.24 * scale_w, 0.20)
             .rotate(math.pi / 2)
             .translate(-212, -347.5))
        transforms.append(('parenleft', t))
    elif acc_type == 'horn':
        if is_u:
            hx = b[2] + 18
            hy = y_top + 18
            sc = 0.38
        else:
            hx = b[2] - 5
            hy = y_top - 5
            sc = 0.35
        t = Transform().translate(hx, hy).scale(sc, sc).translate(-111.5, -577)
        transforms.append(('quoteright', t))
    elif acc_type == 'bar':
        # For D / d crossbar - crosses vertical left stem cleanly
        stem_x = b[0] + 75
        mid_y = (y_top + y_bot) / 2.0
        t = Transform().translate(stem_x, mid_y).scale(0.85, 0.50).translate(-190, -302)
        transforms.append(('hyphenminus', t))

    # Compound circumflex (Ấ, Ầ, Ẩ, Ẫ, Ậ)
    elif acc_type.startswith('circ_'):
        sub = acc_type[5:]
        if sub == 'dot':
            t1 = Transform().translate(cx, y_top + 95).scale(0.35 * scale_w, -0.22).translate(-292.5, -356)
            t2 = Transform().translate(cx, y_bot - 80).scale(0.70, 0.70).translate(-100, -94)
            transforms.extend([('V', t1), ('period', t2)])
        else:
            t_circ = Transform().translate(cx - 20, y_top + 80).scale(0.30 * scale_w, -0.20).translate(-292.5, -356)
            transforms.append(('V', t_circ))
            tx = cx + 50
            ty = y_top + 155
            if sub == 'acute':
                t_sub = Transform().translate(tx, ty).scale(0.30, 0.24).translate(-240, -342.5)
                transforms.append(('slash', t_sub))
            elif sub == 'grave':
                t_sub = Transform().translate(tx, ty).scale(0.30, 0.24).translate(-253, -342.5)
                transforms.append(('backslash', t_sub))
            elif sub == 'hook':
                t_sub = Transform().translate(tx + 5, ty).scale(0.24, 0.24).translate(-258, -466)
                transforms.append(('hook', t_sub))
            elif sub == 'tilde':
                t_sub = Transform().translate(tx, ty).scale(0.26, 0.26).translate(-357.75, -329.5)
                transforms.append(('asciitilde', t_sub))

    # Compound breve (Ắ, Ằ, Ẳ, Ẵ, Ặ)
    elif acc_type.startswith('breve_'):
        sub = acc_type[6:]
        if sub == 'dot':
            t1 = (Transform()
                 .translate(cx, y_top + 80)
                 .scale(0.24 * scale_w, 0.20)
                 .rotate(math.pi / 2)
                 .translate(-212, -347.5))
            t2 = Transform().translate(cx, y_bot - 80).scale(0.70, 0.70).translate(-100, -94)
            transforms.extend([('parenleft', t1), ('period', t2)])
        else:
            t_br = (Transform()
                   .translate(cx - 20, y_top + 75)
                   .scale(0.22 * scale_w, 0.18)
                   .rotate(math.pi / 2)
                   .translate(-212, -347.5))
            transforms.append(('parenleft', t_br))
            tx = cx + 45
            ty = y_top + 145
            if sub == 'acute':
                t_sub = Transform().translate(tx, ty).scale(0.28, 0.22).translate(-240, -342.5)
                transforms.append(('slash', t_sub))
            elif sub == 'grave':
                t_sub = Transform().translate(tx, ty).scale(0.28, 0.22).translate(-253, -342.5)
                transforms.append(('backslash', t_sub))
            elif sub == 'hook':
                t_sub = Transform().translate(tx + 5, ty).scale(0.22, 0.22).translate(-258, -466)
                transforms.append(('hook', t_sub))
            elif sub == 'tilde':
                t_sub = Transform().translate(tx, ty).scale(0.24, 0.24).translate(-357.75, -329.5)
                transforms.append(('asciitilde', t_sub))

    # Compound horn (Ớ, Ờ, Ở, Ỡ, Ợ, Ứ, Ừ, Ử, Ữ, Ự)
    elif acc_type.startswith('horn_'):
        sub = acc_type[5:]
        if is_u:
            hx = b[2] + 18
            hy = y_top + 18
            sc = 0.38
        else:
            hx = b[2] - 5
            hy = y_top - 5
            sc = 0.35
        t_horn = Transform().translate(hx, hy).scale(sc, sc).translate(-111.5, -577)
        transforms.append(('quoteright', t_horn))

        if sub == 'dot':
            t_dot = Transform().translate(cx, y_bot - 80).scale(0.70, 0.70).translate(-100, -94)
            transforms.append(('period', t_dot))
        else:
            tx = cx - 25
            ty = y_top + 105
            if sub == 'acute':
                t_sub = Transform().translate(tx, ty).scale(0.32, 0.25).translate(-240, -342.5)
                transforms.append(('slash', t_sub))
            elif sub == 'grave':
                t_sub = Transform().translate(tx, ty).scale(0.32, 0.25).translate(-253, -342.5)
                transforms.append(('backslash', t_sub))
            elif sub == 'hook':
                t_sub = Transform().translate(tx + 5, ty).scale(0.24, 0.24).translate(-258, -466)
                transforms.append(('hook', t_sub))
            elif sub == 'tilde':
                t_sub = Transform().translate(tx, ty).scale(0.26, 0.26).translate(-357.75, -329.5)
                transforms.append(('asciitilde', t_sub))

    return transforms

# Complete Vietnamese character database
vietnamese_definitions = [
    # A
    ('A', [
        (0x00C0, 'grave', 'Agrave'),
        (0x00C1, 'acute', 'Aacute'),
        (0x00C2, 'circ', 'Acircumflex'),
        (0x00C3, 'tilde', 'Atilde'),
        (0x1EA2, 'hook', 'Ahookabove'),
        (0x1EA0, 'dot', 'Adotbelow'),
        (0x0102, 'breve', 'Abreve'),
        (0x1EAE, 'breve_acute', 'Abreveacute'),
        (0x1EB0, 'breve_grave', 'Abrevegrave'),
        (0x1EB2, 'breve_hook', 'Abrevehookabove'),
        (0x1EB4, 'breve_tilde', 'Abrevetilde'),
        (0x1EB6, 'breve_dot', 'Abrevedotbelow'),
        (0x1EA4, 'circ_acute', 'Acircumflexacute'),
        (0x1EA6, 'circ_grave', 'Acircumflexgrave'),
        (0x1EA8, 'circ_hook', 'Acircumflexhookabove'),
        (0x1EAA, 'circ_tilde', 'Acircumflextilde'),
        (0x1EAC, 'circ_dot', 'Acircumflexdotbelow')
    ]),
    ('a', [
        (0x00E0, 'grave', 'agrave'),
        (0x00E1, 'acute', 'aacute'),
        (0x00E2, 'circ', 'acircumflex'),
        (0x00E3, 'tilde', 'atilde'),
        (0x1EA3, 'hook', 'ahookabove'),
        (0x1EA1, 'dot', 'adotbelow'),
        (0x0103, 'breve', 'abreve'),
        (0x1EAF, 'breve_acute', 'abreveacute'),
        (0x1EB1, 'breve_grave', 'abrevegrave'),
        (0x1EB3, 'breve_hook', 'abrevehookabove'),
        (0x1EB5, 'breve_tilde', 'abrevetilde'),
        (0x1EB7, 'breve_dot', 'abrevedotbelow'),
        (0x1EA5, 'circ_acute', 'acircumflexacute'),
        (0x1EA7, 'circ_grave', 'acircumflexgrave'),
        (0x1EA9, 'circ_hook', 'acircumflexhookabove'),
        (0x1EAB, 'circ_tilde', 'acircumflextilde'),
        (0x1EAD, 'circ_dot', 'acircumflexdotbelow')
    ]),
    # E
    ('E', [
        (0x00C8, 'grave', 'Egrave'),
        (0x00C9, 'acute', 'Eacute'),
        (0x00CA, 'circ', 'Ecircumflex'),
        (0x1EBA, 'hook', 'Ehookabove'),
        (0x1EBC, 'tilde', 'Etilde'),
        (0x1EB8, 'dot', 'Edotbelow'),
        (0x1EBE, 'circ_acute', 'Ecircumflexacute'),
        (0x1EC0, 'circ_grave', 'Ecircumflexgrave'),
        (0x1EC2, 'circ_hook', 'Ecircumflexhookabove'),
        (0x1EC4, 'circ_tilde', 'Ecircumflextilde'),
        (0x1EC6, 'circ_dot', 'Ecircumflexdotbelow')
    ]),
    ('e', [
        (0x00E8, 'grave', 'egrave'),
        (0x00E9, 'acute', 'eacute'),
        (0x00EA, 'circ', 'ecircumflex'),
        (0x1EBB, 'hook', 'ehookabove'),
        (0x1EBD, 'tilde', 'etilde'),
        (0x1EB9, 'dot', 'edotbelow'),
        (0x1EBF, 'circ_acute', 'ecircumflexacute'),
        (0x1EC1, 'circ_grave', 'ecircumflexgrave'),
        (0x1EC3, 'circ_hook', 'ecircumflexhookabove'),
        (0x1EC5, 'circ_tilde', 'ecircumflextilde'),
        (0x1EC7, 'circ_dot', 'ecircumflexdotbelow')
    ]),
    # I
    ('I', [
        (0x00CC, 'grave', 'Igrave'),
        (0x00CD, 'acute', 'Iacute'),
        (0x0128, 'tilde', 'Itilde'),
        (0x1EC8, 'hook', 'Ihookabove'),
        (0x1ECA, 'dot', 'Idotbelow')
    ]),
    ('i', [
        (0x00EC, 'grave', 'igrave'),
        (0x00ED, 'acute', 'iacute'),
        (0x0129, 'tilde', 'itilde'),
        (0x1EC9, 'hook', 'ihookabove'),
        (0x1ECB, 'dot', 'idotbelow')
    ]),
    # O
    ('O', [
        (0x00D2, 'grave', 'Ograve'),
        (0x00D3, 'acute', 'Oacute'),
        (0x00D4, 'circ', 'Ocircumflex'),
        (0x00D5, 'tilde', 'Otilde'),
        (0x1ECE, 'hook', 'Ohookabove'),
        (0x1ECC, 'dot', 'Odotbelow'),
        (0x1ED0, 'circ_acute', 'Ocircumflexacute'),
        (0x1ED2, 'circ_grave', 'Ocircumflexgrave'),
        (0x1ED4, 'circ_hook', 'Ocircumflexhookabove'),
        (0x1ED6, 'circ_tilde', 'Ocircumflextilde'),
        (0x1ED8, 'circ_dot', 'Ocircumflexdotbelow'),
        (0x01A0, 'horn', 'Ohorn'),
        (0x1EDA, 'horn_acute', 'Ohornacute'),
        (0x1EDC, 'horn_grave', 'Ohorngrave'),
        (0x1EDE, 'horn_hook', 'Ohornhookabove'),
        (0x1EE0, 'horn_tilde', 'Ohorntilde'),
        (0x1EE2, 'horn_dot', 'Ohorndotbelow')
    ]),
    ('o', [
        (0x00F2, 'grave', 'ograve'),
        (0x00F3, 'acute', 'oacute'),
        (0x00F4, 'circ', 'ocircumflex'),
        (0x00F5, 'tilde', 'otilde'),
        (0x1ECF, 'hook', 'ohookabove'),
        (0x1ECD, 'dot', 'odotbelow'),
        (0x1ED1, 'circ_acute', 'ocircumflexacute'),
        (0x1ED3, 'circ_grave', 'ocircumflexgrave'),
        (0x1ED5, 'circ_hook', 'ocircumflexhookabove'),
        (0x1ED7, 'circ_tilde', 'ocircumflextilde'),
        (0x1ED9, 'circ_dot', 'ocircumflexdotbelow'),
        (0x01A1, 'horn', 'ohorn'),
        (0x1EDB, 'horn_acute', 'ohornacute'),
        (0x1EDD, 'horn_grave', 'ohorngrave'),
        (0x1EDF, 'horn_hook', 'ohornhookabove'),
        (0x1EE1, 'horn_tilde', 'ohorntilde'),
        (0x1EE3, 'horn_dot', 'ohorndotbelow')
    ]),
    # U
    ('U', [
        (0x00D9, 'grave', 'Ugrave'),
        (0x00DA, 'acute', 'Uacute'),
        (0x0168, 'tilde', 'Utilde'),
        (0x1EE6, 'hook', 'Uhookabove'),
        (0x1EE4, 'dot', 'Udotbelow'),
        (0x01AF, 'horn', 'Uhorn'),
        (0x1EE8, 'horn_acute', 'Uhornacute'),
        (0x1EEA, 'horn_grave', 'Uhorngrave'),
        (0x1EEC, 'horn_hook', 'Uhornhookabove'),
        (0x1EEE, 'horn_tilde', 'Uhorntilde'),
        (0x1EF0, 'horn_dot', 'Uhorndotbelow')
    ]),
    ('u', [
        (0x00F9, 'grave', 'ugrave'),
        (0x00FA, 'acute', 'uacute'),
        (0x0169, 'tilde', 'utilde'),
        (0x1EE7, 'hook', 'uhookabove'),
        (0x1EE5, 'dot', 'udotbelow'),
        (0x01B0, 'horn', 'uhorn'),
        (0x1EE9, 'horn_acute', 'uhornacute'),
        (0x1EEB, 'horn_grave', 'uhorngrave'),
        (0x1EED, 'horn_hook', 'uhornhookabove'),
        (0x1EEF, 'horn_tilde', 'uhorntilde'),
        (0x1EF1, 'horn_dot', 'uhorndotbelow')
    ]),
    # Y
    ('Y', [
        (0x1EF2, 'grave', 'Ygrave'),
        (0x00DD, 'acute', 'Yacute'),
        (0x1EF6, 'hook', 'Yhookabove'),
        (0x1EF8, 'tilde', 'Ytilde'),
        (0x1EF4, 'dot', 'Ydotbelow')
    ]),
    ('y', [
        (0x1EF3, 'grave', 'ygrave'),
        (0x00FD, 'acute', 'yacute'),
        (0x1EF7, 'hook', 'yhookabove'),
        (0x1EF9, 'tilde', 'ytilde'),
        (0x1EF5, 'dot', 'ydotbelow')
    ]),
    # D
    ('D', [(0x0110, 'bar', 'Dcroat')]),
    ('d', [(0x0111, 'bar', 'dcroat')])
]

print("Generating 134 Vietnamese glyphs with exact CFF widths...")
count = 0
for base_name, glyph_list in vietnamese_definitions:
    for codepoint, acc_type, glyph_name in glyph_list:
        transforms = build_accent_transforms(base_name, acc_type)
        make_composite(base_name, transforms, glyph_name)
        for table in font['cmap'].tables:
            if table.isUnicode():
                table.cmap[codepoint] = glyph_name
        count += 1

print(f"Generated and mapped {count} glyphs successfully.")

font.setGlyphOrder(order)

# Set typography metrics
font['hhea'].ascender = 1150
font['hhea'].descender = -250
font['hhea'].lineGap = 0

font['OS/2'].sTypoAscender = 1150
font['OS/2'].sTypoDescender = -250
font['OS/2'].sTypoLineGap = 0

font['OS/2'].usWinAscent = 1150
font['OS/2'].usWinDescent = 250

# Enable Unicode ranges in OS/2
font['OS/2'].ulUnicodeRange1 |= (1 << 0)
font['OS/2'].ulUnicodeRange1 |= (1 << 1)
font['OS/2'].ulUnicodeRange1 |= (1 << 2)
font['OS/2'].ulUnicodeRange1 |= (1 << 24)
font['OS/2'].ulUnicodeRange2 |= (1 << 24)

with options.output.open("xb") as output:
    font.save(output)
print("Saved fixed font to:", options.output)
