# Builds textures/ and textures.js. Needs: pip install resvg-py pillow
# Faces: public-domain "Vector Playing Cards" by Byron Knoll (cards-svg/, SVG copy by notpeter).
import base64, io, json, os, re, resvg_py
from PIL import Image, ImageDraw
out = {}
def save(name, im):
    im.save(f"textures/{name}.png", optimize=True)
    b = io.BytesIO(); im.save(b, "PNG", optimize=True)
    out[name] = "data:image/png;base64," + base64.b64encode(b.getvalue()).decode()
for s in "SHDC":
    for r in "A 2 3 4 5 6 7 8 9 10 J Q K".split():
        svg = open(f"cards-svg/{r}{s}.svg", encoding="utf-8").read()
        svg = re.sub(r'((?:width|height)="[\d.]+)pt"', r'\1"', svg)   # resvg rejects pt
        card = Image.open(io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=svg, width=360)))).convert("RGBA")
        face = Image.new("RGBA", card.size, "white"); face.alpha_composite(card)
        save(r + s, face.convert("P", palette=Image.ADAPTIVE))
# Back: your own card_back.png (portrait, about 512x743) if present, else a plain placeholder.
if os.path.exists("card_back.png"):
    back = Image.open("card_back.png")
else:
    back = Image.new("RGB", (360, 523), "white")
    d = ImageDraw.Draw(back)
    d.rounded_rectangle((16, 16, 343, 506), 18, fill="#17427c", outline="#2c66b0", width=6)
save("back", back)
open("textures.js", "w").write("const TEXTURES=" + json.dumps(out) + ";")
