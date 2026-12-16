"""Writes grundriss.pdf: a small vector floor plan at 1:100 (A4 landscape) for the PDF import test."""
import os

M = 72 / 0.0254 / 100  # points per real meter at 1:100
ox, oy = 120, 120      # where the house sits on the page (pt)

def p(x, y):
    return f"{ox + x * M:.3f} {oy + y * M:.3f}"

ops = ["0.6 w 0 0 0 RG"]
def rect(x0, y0, x1, y1):
    ops.append(f"{ox + x0 * M:.3f} {oy + y0 * M:.3f} {(x1 - x0) * M:.3f} {(y1 - y0) * M:.3f} re S")
def line(x0, y0, x1, y1):
    ops.append(f"{p(x0, y0)} m {p(x1, y1)} l S")

# outer walls 30 cm: outer face 10 x 8 m, inner face
rect(0, 0, 10, 8)
rect(0.3, 0.3, 9.7, 7.7)
# inner wall 11.5 cm at x = 5 with a 1 m door gap (y 3..4)
line(4.9425, 0.3, 4.9425, 3); line(5.0575, 0.3, 5.0575, 3)
line(4.9425, 4, 4.9425, 7.7); line(5.0575, 4, 5.0575, 7.7)
line(4.9425, 3, 5.0575, 3); line(4.9425, 4, 5.0575, 4)
# door swing (curve) and a dimension line below the house
ops.append(f"{p(5, 3)} m {p(5.55, 3)} {p(6, 3.45)} {p(6, 4)} c S")
line(0, -1, 10, -1); line(0, -1.2, 0, -0.8); line(10, -1.2, 10, -0.8)
ops.append(f"BT /F1 10 Tf {ox + 4.5 * M:.3f} {oy - 1.6 * M:.3f} Td (10,00) Tj ET")
ops.append(f"BT /F1 12 Tf {ox:.3f} {oy + 8.8 * M:.3f} Td (Grundriss EG  M 1:100) Tj ET")
stream = "\n".join(ops).encode()

objs = [
    b"<< /Type /Catalog /Pages 2 0 R >>",
    b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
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
with open(os.path.join(os.path.dirname(__file__), "grundriss.pdf"), "wb") as f:
    f.write(out)
