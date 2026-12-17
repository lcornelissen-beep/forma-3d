"""Writes plan-sheet.pdf: an A3 sheet at 1:100 with a floor plan, a section and a title block, like an
architect's plan with several views, for the plan reading test."""
import os

M = 72 / 0.0254 / 100  # points per real meter at 1:100
ops = ["0.6 w 0 0 0 RG"]

def at(ox, oy):
    def p(x, y):
        return f"{ox + x * M:.3f} {oy + y * M:.3f}"
    def rect(x0, y0, x1, y1):
        ops.append(f"{ox + x0 * M:.3f} {oy + y0 * M:.3f} {(x1 - x0) * M:.3f} {(y1 - y0) * M:.3f} re S")
    def line(x0, y0, x1, y1):
        ops.append(f"{p(x0, y0)} m {p(x1, y1)} l S")
    def text(x, y, size, s):
        ops.append(f"BT /F1 {size} Tf {ox + x * M:.3f} {oy + y * M:.3f} Td ({s}) Tj ET")
    return p, rect, line, text

# floor plan on the right: outer walls 30 cm (10 x 8 m), inner wall 11.5 cm with a door gap
p, rect, line, text = at(700, 330)
rect(0, 0, 10, 8)
rect(0.3, 0.3, 9.7, 7.7)
line(4.9425, 0.3, 4.9425, 3); line(5.0575, 0.3, 5.0575, 3)
line(4.9425, 4, 4.9425, 7.7); line(5.0575, 4, 5.0575, 7.7)
line(4.9425, 3, 5.0575, 3); line(4.9425, 4, 5.0575, 4)
line(0, -1, 10, -1); line(0, -1.2, 0, -0.8); line(10, -1.2, 10, -0.8)
text(4.5, -1.6, 7, "10,00")
text(2, 7.85, 6, "1,01")
text(2, 7.4, 6, "1,385")
text(2, 4, 7, "Wohnen")
text(3.2, -3.2, 24, "Erdgeschoss")

# section on the left: two walls 30 cm, 2.75 m high, a 20 cm slab and a 45 degree roof
p, rect, line, text = at(80, 330)
rect(0, 0, 0.3, 2.75)
rect(9.7, 0, 10, 2.75)
rect(0, 2.75, 10, 2.95)
line(0, 2.95, 5, 7.95); line(5, 7.95, 10, 2.95)
text(4.5, 5, 7, "45")
text(3.4, -3.2, 24, "Schnitt A-A")

# title block, small text
ops.append("BT /F1 8 Tf 900 60 Td (Grundrisse Erdgeschoss  M 1:100) Tj ET")
ops.append("BT /F1 8 Tf 900 48 Td (Dachaufbau: Ziegel, Lattung, Konterlattung, Sparren 8/24) Tj ET")
stream = "\n".join(ops).encode()

objs = [
    b"<< /Type /Catalog /Pages 2 0 R >>",
    b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1191 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
    b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
]
out = bytearray(b"%PDF-1.4\n")
offsets = []
for i, o in enumerate(objs, 1):
    offsets.append(len(out))
    out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
xref = len(out)
out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
for off in offsets:
    out += b"%010d 00000 n \n" % off
out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
with open(os.path.join(os.path.dirname(__file__), "plan-sheet.pdf"), "wb") as f:
    f.write(out)
