#!/usr/bin/env python3
"""Gera o PDF do Guia da Central Noturna a partir do Markdown ao lado.
Requer reportlab e Pillow. Uso: python3 gerar-guia.py
PDF com capa, sumário clicável, marcadores (bookmarks) e numeração de páginas.
"""
import html, io, os, re, tempfile
from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (BaseDocTemplate, Frame, HRFlowable, Image,
    NextPageTemplate, PageBreak, PageTemplate, Paragraph, Spacer, Table,
    TableStyle)
from reportlab.platypus.tableofcontents import TableOfContents

HERE = os.path.dirname(os.path.abspath(__file__))

# Versão e data do guia: fonte única é o cabeçalho do Markdown
# ("**Versão X.Y · D de MÊS de AAAA**"). Rodapé e metadados derivam daqui.
MESES = {"janeiro": 1, "fevereiro": 2, "março": 3, "abril": 4, "maio": 5,
         "junho": 6, "julho": 7, "agosto": 8, "setembro": 9, "outubro": 10,
         "novembro": 11, "dezembro": 12}

def guia_versao_data():
    texto = io.open(MD, encoding="utf-8").read()
    m = re.search(r"\*\*Versão ([\d.]+) · (\d{1,2}) de (\w+) de (\d{4})\*\*", texto)
    if not m:
        raise ValueError("cabeçalho de versão não encontrado no Markdown")
    dia, mes, ano = int(m.group(2)), MESES[m.group(3).lower()], m.group(4)
    return m.group(1), "%02d/%02d/%s" % (dia, mes, ano)

MD = os.path.join(HERE, "central-noturna-guia-primeiros-passos.md")
OUT = os.path.join(HERE, "central-noturna-guia-primeiros-passos.pdf")
GUIA_VERSAO, GUIA_DATA = guia_versao_data()
ICON = os.path.join(HERE, "..", "branding", "logo-concept-icon.png")
MASCOT = os.path.join(HERE, "..", "packages", "web", "src", "modules",
                       "assets", "rma-mascot.webp")
NAVY = colors.HexColor("#0d2b3e"); ORANGE = colors.HexColor("#e86a10")
LIGHT = colors.HexColor("#eef3f6"); GREY = colors.HexColor("#44555f")
COVER_SUB = colors.HexColor("#cfe0ea"); NAVY_SOFT = colors.HexColor("#123950")
INDIGO = colors.HexColor("#5b5bd6")

S = {
 "title": ParagraphStyle("t", fontName="Helvetica-Bold", fontSize=26, leading=31, textColor=NAVY, spaceAfter=10),
 "h1": ParagraphStyle("h1", fontName="Helvetica-Bold", fontSize=17, leading=21, textColor=NAVY, spaceBefore=14, spaceAfter=8, keepWithNext=1),
 "h2": ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=13, leading=16, textColor=NAVY, spaceBefore=11, spaceAfter=5, keepWithNext=1),
 "body": ParagraphStyle("b", fontName="Helvetica", fontSize=10.5, leading=15, alignment=TA_JUSTIFY, spaceAfter=6),
 "quote": ParagraphStyle("q", fontName="Helvetica", fontSize=10.5, leading=15, leftIndent=10, borderPadding=(6,6,6), backColor=LIGHT, spaceAfter=8),
 "li": ParagraphStyle("li", fontName="Helvetica", fontSize=10.5, leading=15, leftIndent=14, bulletIndent=4, spaceAfter=3),
 "cell": ParagraphStyle("c", fontName="Helvetica", fontSize=9.5, leading=12.5),
 "cap": ParagraphStyle("cap", fontName="Helvetica-Oblique", fontSize=8.5, leading=11, textColor=GREY, spaceBefore=3, spaceAfter=9),
 "cover_title": ParagraphStyle("ct", fontName="Helvetica-Bold", fontSize=30, leading=35, textColor=colors.white, alignment=TA_CENTER),
 "cover_sub": ParagraphStyle("cs", fontName="Helvetica", fontSize=12.5, leading=17.5, textColor=COVER_SUB, alignment=TA_CENTER),
 "cover_brand": ParagraphStyle("cb", fontName="Helvetica-Bold", fontSize=13, leading=16, textColor=colors.white, alignment=TA_CENTER),
 "cover_ver": ParagraphStyle("cv", fontName="Helvetica", fontSize=11, leading=14, textColor=COVER_SUB, alignment=TA_CENTER),
}

def inline(t):
    t = html.escape(t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"(?<!\*)\*([^*]+?)\*(?!\*)", r"<i>\1</i>", t)
    t = re.sub(r"`([^`]+?)`", r'<font face="Courier" size="10">\1</font>', t)
    t = re.sub(r"(https?://[^\s)]+)", r'<link href="\1">\1</link>', t)
    return t

def plain(t):
    return t.replace("**", "").replace("*", "")

class Doc(BaseDocTemplate):
    def afterFlowable(self, f):
        if isinstance(f, Paragraph) and f.style.name in ("h1", "h2"):
            txt = f.getPlainText(); lvl = 0 if f.style.name == "h1" else 1
            key = "h-%d" % abs(hash((txt, self.page)))
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(txt, key, level=lvl, closed=False)
            self.notify("TOCEntry", (lvl, txt, self.page, key))

def footer(c, d):
    c.saveState(); c.setFont("Helvetica", 8); c.setFillColor(GREY)
    c.drawString(18*mm, 12*mm, "Guia da Central Noturna · Versão %s · %s" % (GUIA_VERSAO, GUIA_DATA))
    c.drawRightString(A4[0]-18*mm, 12*mm, str(d.page))
    c.setStrokeColor(ORANGE); c.setLineWidth(1.2)
    c.line(18*mm, A4[1]-14*mm, A4[0]-18*mm, A4[1]-14*mm); c.restoreState()

def cover_bg(c, d):
    c.saveState()
    c.setFillColor(NAVY); c.rect(0, 0, A4[0], A4[1], stroke=0, fill=1)
    c.setFillColor(NAVY_SOFT)
    c.circle(A4[0]-6*mm, A4[1]-16*mm, 62*mm, stroke=0, fill=1)
    c.circle(4*mm, 34*mm, 40*mm, stroke=0, fill=1)
    c.setFillColor(INDIGO); c.rect(0, 10*mm, A4[0], 2.2*mm, stroke=0, fill=1)
    c.setFillColor(ORANGE); c.rect(0, 0, A4[0], 10*mm, stroke=0, fill=1)
    c.restoreState()

def cover_story(title, subtitle, version):
    mascot_png = os.path.join(tempfile.gettempdir(), "rma-mascote-capa.png")
    # A arte da mascote é uma folha de poses 3×3: a capa usa só a primeira
    # pose (a que acena), recortada da folha.
    sheet = PILImage.open(MASCOT)
    cell = sheet.width // 3
    sheet.crop((2, 2, cell - 2, cell - 2)).save(mascot_png)
    icon = Image(ICON, width=36*mm, height=36*mm); icon.hAlign = "CENTER"
    masc = Image(mascot_png, width=46*mm, height=46*mm); masc.hAlign = "CENTER"
    return [
        Spacer(1, 24*mm), icon, Spacer(1, 9*mm),
        Paragraph(inline(plain(title)), S["cover_title"]),
        Spacer(1, 5*mm),
        HRFlowable(width=34*mm, thickness=2.2, color=ORANGE, hAlign="CENTER"),
        Spacer(1, 5*mm),
        Paragraph(inline(plain(subtitle)), S["cover_sub"]),
        Spacer(1, 11*mm), masc, Spacer(1, 13*mm),
        Paragraph("RMA Soluções", S["cover_brand"]),
        Spacer(1, 2*mm),
        Paragraph(inline(plain(version)), S["cover_ver"]),
        NextPageTemplate("main"), PageBreak(),
    ]

def build():
    lines = open(MD, encoding="utf-8").read().splitlines()
    story, i, first_title = [], 0, True
    cover = {"title": "", "sub": "", "ver": ""}; expect = 0
    while i < len(lines):
        ln = lines[i].rstrip()
        if not ln.strip(): i += 1; continue
        m = re.match(r"!\[(.*?)\]\((.*?)\)", ln)
        if m:
            p = os.path.join(HERE, m.group(2)); im = PILImage.open(p)
            if im.height > im.width:
                # retrato (telas do celular): largura moderada, centrada
                w = 64*mm; h = w * im.height / im.width
                img = Image(p, width=w, height=h); img.hAlign = "CENTER"
            else:
                w = 174*mm; h = w * im.height / im.width
                if h > 150*mm: h = 150*mm; w = h * im.width / im.height
                img = Image(p, width=w, height=h)
            story += [img, Paragraph(inline(m.group(1)), S["cap"])]; i += 1; continue
        if ln.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r"-+", c) for c in cells): rows.append(cells)
                i += 1
            n = max(len(r) for r in rows)
            data = [[Paragraph(inline(c), S["cell"]) for c in r + [""]*(n-len(r))] for r in rows]
            t = Table(data, colWidths=[174*mm/n]*n, repeatRows=1)
            t.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),LIGHT),("GRID",(0,0),(-1,-1),.4,colors.HexColor("#c3ced4")),
                ("VALIGN",(0,0),(-1,-1),"TOP"),("TOPPADDING",(0,0),(-1,-1),4),("BOTTOMPADDING",(0,0),(-1,-1),4)]))
            story += [t, Spacer(1, 6)]; continue
        if ln.startswith("# "):
            txt = ln[2:].strip()
            if first_title:
                cover["title"] = txt; first_title = False; expect = 2
            else:
                story.append(Paragraph(inline(txt), S["h1"]))
            i += 1; continue
        if ln.startswith("## "):
            story.append(Paragraph(inline(ln[3:].strip()), S["h2"])); i += 1; continue
        if ln.startswith("> "):
            story.append(Paragraph(inline(ln[2:]), S["quote"])); i += 1; continue
        m = re.match(r"(\d+)\. (.*)", ln)
        if m:
            story.append(Paragraph(inline(m.group(2)), S["li"], bulletText=m.group(1)+".")); i += 1; continue
        if ln.startswith("- "):
            story.append(Paragraph(inline(ln[2:]), S["li"], bulletText="•")); i += 1; continue
        # parágrafo (junta linhas seguintes simples)
        buf = [ln]; i += 1
        while i < len(lines) and lines[i].strip() and not re.match(r"(#|##|> |- |\||\d+\. |!\[)", lines[i]):
            buf.append(lines[i].strip()); i += 1
        if expect:
            key = "sub" if expect == 2 else "ver"
            cover[key] = " ".join(buf); expect -= 1; continue
        story.append(Paragraph(inline(" ".join(buf)), S["body"]))
    # O sumário abre o miolo; a nota «Sobre as imagens» vem logo depois dele,
    # antes de «Como usar este guia» (primeiro elemento do miolo no Markdown).
    toc = TableOfContents()
    toc.levelStyles = [ParagraphStyle("toc1", fontName="Helvetica-Bold", fontSize=10.5, leading=15, textColor=NAVY),
                       ParagraphStyle("toc2", fontName="Helvetica", fontSize=9.5, leading=13, leftIndent=12)]
    story[0:0] = [Paragraph("Sumário", S["h1"]), toc, PageBreak()]
    story = cover_story(cover["title"], cover["sub"], cover["ver"]) + story
    doc = Doc(OUT, pagesize=A4, leftMargin=18*mm, rightMargin=18*mm, topMargin=19*mm, bottomMargin=16*mm,
              title="Guia da Central Noturna — Versão %s (%s)" % (GUIA_VERSAO, GUIA_DATA), author="RMA Soluções")
    doc.addPageTemplates([
        PageTemplate(id="cover", frames=[Frame(18*mm, 16*mm, 174*mm, 262*mm)], onPage=cover_bg),
        PageTemplate(id="main", frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height)], onPage=footer),
    ])
    doc.multiBuild(story)
    print(OUT)

if __name__ == "__main__":
    build()
